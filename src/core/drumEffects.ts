/**
 * Effects on one row of a Drums track, as a drum machine puts them on a pad. A row with some is rendered on
 * its own, run through them offline by the engine (src/state/drumEffects.ts), and added back to the rest, so
 * the track still plays one file and nothing about playback changes. Everything about that but the engine's
 * render is here. Plugins aren't offered on a row.
 */

import { soundLabel } from './drumRows';
import { effectOrderOf, type EffectStep } from './effectOrder';
import { effectsTail, nativeEffectLines, nativeEffects } from './effects';
import { barOneOf } from './grid';
import { DEFAULT_SONG_ECHO } from './songEcho';
import { DEFAULT_SONG_REVERB } from './songReverb';
import type { MixEntry } from './timeline';
import { effectSummary, type SummaryTimes } from './trackPanel';
import type { DrumRow, DrumSound, Drums, Song, Track, TrackEffects } from './types';

/** Whether any effect on the row is switched on. */
export function rowHasEffects(row: DrumRow | undefined): boolean {
  return Object.values(row?.effects ?? {}).some((e) => e.on);
}

/** The row as a track of its own, for the effect cards to show and the engine to mix. Its place left to right is already in its audio. */
export function rowTrack(track: Pick<Track, 'id'>, drums: Pick<Drums, 'rows'>, sound: DrumSound): Track {
  return { id: `${track.id}.${sound}`, name: soundLabel(drums, sound), volume: 1, pan: 0, muted: false, solo: false, clips: [], effects: drums.rows?.[sound]?.effects };
}

/** What a row's render is told of the song. */
export type RowSong = Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'wholeMix'>;

/** How the engine plays the row's effects: alone, at full level, with nothing sent to the song reverb or echo. */
export function rowMix(song: RowSong, row: Track): MixEntry {
  return {
    trackId: row.id,
    gain: 1,
    pan: 0,
    volumeLine: [],
    send: 0,
    panLine: [],
    sendLine: [],
    echoSend: 0,
    echoSendLine: [],
    plugins: [],
    order: effectOrderOf(row),
    into: '',
    ...nativeEffects(row.effects, song.bpm, song.beatsPerBar, barOneOf(song)),
    ...nativeEffectLines(row),
  };
}

/** One of the row's effects in a few words, as a track's is but for the reverb, which is always the row's own. */
export function rowEffectSummary(row: Track, effect: EffectStep, times: SummaryTimes): string {
  return effectSummary(row, effect, times).replace(' on this track only', '');
}

/** How long the row's effects ring on after its last hit. */
export function rowTail(song: Pick<Song, 'bpm'>, row: DrumRow | undefined): number {
  if (!rowHasEffects(row)) return 0;
  const alone: Track = { id: '', name: '', volume: 1, pan: 0, muted: false, solo: false, clips: [], effects: row!.effects };
  return effectsTail(alone, 1, song.bpm, DEFAULT_SONG_REVERB, DEFAULT_SONG_ECHO);
}

/** What the drums' key holds for a row's effects: their settings, and the tempo an echo or tremolo is timed by. */
export function rowEffectsKey(effects: TrackEffects, bpm: number | null): string {
  return `${JSON.stringify(effects)}@${bpm ?? 0}`;
}

/** Past this the sum is rounded off rather than clipped. */
export function softClip(channel: Float32Array): void {
  for (let i = 0; i < channel.length; i++) {
    const v = channel[i];
    const a = Math.abs(v);
    if (a > 0.9) channel[i] = Math.sign(v) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1));
  }
}

/** The drums with each effected row's render added: in two channels once any of them has two, `into`'s length kept. */
export function addStems(into: readonly Float32Array[], stems: readonly (readonly Float32Array[])[]): Float32Array[] {
  const channels = Math.max(into.length, ...stems.map((s) => s.length));
  return Array.from({ length: channels }, (_, c) => {
    const out = Float32Array.from(into[Math.min(c, into.length - 1)]);
    for (const stem of stems) {
      const from = stem[Math.min(c, stem.length - 1)];
      for (let i = 0; i < out.length && i < from.length; i++) out[i] += from[i];
    }
    softClip(out);
    return out;
  });
}
