import { useSyncExternalStore } from 'react';
import { SongAudio, type MetersEvent } from '../../modules/song-audio';
import { tooLoud } from '../core/levels';
import { nextMeter, SILENT_METER, turnedDown, type MeterState } from '../core/meters';

/**
 * The Layers tab's meters, fed by the engine's `onMeters` while the transport runs. Held outside React
 * state so each meter re-renders on its own, 20 times a second, rather than the whole pane.
 */
interface Meters {
  tracks: Map<string, MeterState>;
  /** How far each track's compression is turning it down, in dB (src/core/meters.ts `turnedDown`). */
  reduction: Map<string, number>;
  mix: MeterState;
  /** The mix hit full volume since playback started (latched until it stops). */
  mixWentOver: boolean;
  running: boolean;
}

const BLANK: Meters = { tracks: new Map(), reduction: new Map(), mix: SILENT_METER, mixWentOver: false, running: false };
let meters: Meters = BLANK;
const listeners = new Set<() => void>();
let subscription: { remove(): void } | null = null;

function receive(e: MetersEvent) {
  if (e.done) {
    meters = BLANK;
  } else {
    const now = Date.now() / 1000;
    const tracks = new Map(meters.tracks);
    for (const [id, level] of Object.entries(e.levels)) tracks.set(id, nextMeter(tracks.get(id) ?? SILENT_METER, level, now));
    const mix = nextMeter(meters.mix, e.mix, now);
    const reduction = new Map(Object.entries(e.reduction ?? {}).map(([id, raw]) => [id, turnedDown(raw)] as const));
    meters = { tracks, reduction, mix, mixWentOver: meters.mixWentOver || tooLoud(e.mix), running: true };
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

/** How far a track's compression is turning it down, in dB, or null while nothing plays. */
export function useTrackReduction(trackId: string): number | null {
  return useSyncExternalStore(subscribe, () => (meters.running ? (meters.reduction.get(trackId) ?? 0) : null));
}

/** The mix's meter and whether it went over full volume, or null while nothing plays. */
export function useMixMeter(): { meter: MeterState; wentOver: boolean } | null {
  return useSyncExternalStore(subscribe, () => (meters.running ? mixSnapshot() : null));
}

// One object per state of `meters`, so useSyncExternalStore sees it unchanged between reports.
let lastMix: { source: Meters; value: { meter: MeterState; wentOver: boolean } } | null = null;
function mixSnapshot() {
  if (lastMix?.source !== meters) lastMix = { source: meters, value: { meter: meters.mix, wentOver: meters.mixWentOver } };
  return lastMix.value;
}
