import { useEffect, useSyncExternalStore } from 'react';
import { SongAudio, type MetersEvent } from '../../modules/song-audio';
import { tooLoud } from '../core/levels';
import { nextHeldPeak, nextMeter, SILENT_METER, squeezeOf, type MeterState } from '../core/meters';
import { loudestOver, tallyOver, type OverTally } from '../core/overMix';

/**
 * The Layers tab's meters, fed by the engine's `onMeters` while the transport runs. Held outside React
 * state so each meter re-renders on its own, 20 times a second, rather than the whole pane.
 */
interface Meters {
  tracks: Map<string, MeterState>;
  mix: MeterState;
  /** The mix hit full volume since playback started (latched until it stops). */
  mixWentOver: boolean;
  /** How loud each track was in the reports where the mix was at the top, since playback started (src/core/overMix.ts). */
  over: OverTally;
  /** dB each track's compressor is turning down, by track id, for tracks with compression on. */
  squeeze: Map<string, number>;
  running: boolean;
}

const BLANK: Meters = { tracks: new Map(), mix: SILENT_METER, mixWentOver: false, over: {}, squeeze: new Map(), running: false };
let meters: Meters = BLANK;
const listeners = new Set<() => void>();
let subscription: { remove(): void } | null = null;
// The mix's peak since its number was tapped. Outside `meters`, so it's still there after playback stops.
let held: number | null = null;
let heldSong: string | null = null;

function receive(e: MetersEvent) {
  if (e.done) {
    meters = BLANK;
  } else {
    const now = Date.now() / 1000;
    const tracks = new Map(meters.tracks);
    for (const [id, level] of Object.entries(e.levels)) tracks.set(id, nextMeter(tracks.get(id) ?? SILENT_METER, level, now));
    const mix = nextMeter(meters.mix, e.mix, now);
    const squeeze = new Map(Object.entries(e.squeeze ?? {}).map(([id, db]) => [id, squeezeOf(db)] as const));
    const over = tooLoud(e.mix) ? tallyOver(meters.over, e.levels) : meters.over;
    held = nextHeldPeak(held, e.mix);
    meters = { tracks, mix, mixWentOver: meters.mixWentOver || tooLoud(e.mix), over, squeeze, running: true };
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!subscription && SongAudio) subscription = SongAudio.addListener('onMeters', receive);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && subscription) {
      subscription.remove();
      subscription = null;
      meters = BLANK;
    }
  };
}

/** A track's meter, or null while nothing plays. */
export function useTrackMeter(trackId: string): MeterState | null {
  return useSyncExternalStore(subscribe, () => (meters.running ? (meters.tracks.get(trackId) ?? SILENT_METER) : null));
}

/** dB the track's compressor is turning down now, or null while nothing plays. */
export function useCompressionMeter(trackId: string): number | null {
  return useSyncExternalStore(subscribe, () => (meters.running ? (meters.squeeze.get(trackId) ?? 0) : null));
}

/** The mix's meter, whether it went over full volume and which track was loudest when it did, or null while nothing plays. */
export function useMixMeter(): MixMeterState | null {
  return useSyncExternalStore(subscribe, () => (meters.running ? mixSnapshot() : null));
}

// One object per state of `meters`, so useSyncExternalStore sees it unchanged between reports.
export interface MixMeterState {
  meter: MeterState;
  wentOver: boolean;
  loudestId: string | null;
}
let lastMix: { source: Meters; value: MixMeterState } | null = null;
function mixSnapshot() {
  if (lastMix?.source !== meters) lastMix = { source: meters, value: { meter: meters.mix, wentOver: meters.mixWentOver, loudestId: loudestOver(meters.over) } };
  return lastMix.value;
}

/** The mix's loudest sample since `clearHeldPeak`, playing or stopped, or null when nothing has played since. */
export function useHeldPeak(): number | null {
  return useSyncExternalStore(subscribe, () => held);
}

export function clearHeldPeak() {
  held = null;
  for (const l of listeners) l();
}

/**
 * For the song screen: listens as long as it's open, so the peak counts whichever pane is up, and clears it
 * when another song opens, so one song's number never shows on another.
 */
export function useHeldPeakFor(songId: string) {
  useEffect(() => subscribe(() => {}), []);
  useEffect(() => {
    if (heldSong === songId) return;
    heldSong = songId;
    clearHeldPeak();
  }, [songId]);
}
