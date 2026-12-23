import { barOneOf } from './grid';
import { beatUnitOf } from './timeSignature';
import type { Song } from './types';

/**
 * The song's tempo and beat as a plugin from another app asks for them, so an arpeggiator or an echo set to
 * note lengths keeps to the song. A plugin counts in quarter notes whatever the time signature, with 0 at bar 1:
 * a song in 6/8 at 180 eighth notes a minute is 90 to it, in bars 3 long.
 *
 * modules/song-audio/ios/PluginClock.swift answers a plugin with `beatPosition`, as it's written here
 * (modules/song-audio/check compares the two).
 */
export interface NativeBeat {
  /** Quarter notes a minute. */
  tempo: number;
  /** The time signature: `beats` over `unit`. */
  beats: number;
  unit: number;
  /** Where bar 1 starts, in seconds (src/core/grid.ts). */
  barOne: number;
}

/** What plugins are told about `song`, or null without a tempo: a plugin then keeps to its own. */
export function nativeBeat(song: Partial<Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>>): NativeBeat | null {
  if (!song.bpm || !(song.bpm > 0)) return null;
  const beats = Math.max(1, song.beatsPerBar ?? 4);
  const unit = beatUnitOf({ beatsPerBar: beats, beatUnit: song.beatUnit });
  return { tempo: (song.bpm * 4) / unit, beats, unit, barOne: barOneOf(song) };
}

/** Where `t` seconds into the song is, in quarter notes from bar 1 (negative before it), and where its bar began. */
export function beatPosition(beat: NativeBeat, t: number): { at: number; bar: number } {
  const at = ((t - beat.barOne) * beat.tempo) / 60;
  const bar = (beat.beats * 4) / beat.unit;
  // A bar's first moment is in it even when the sum lands a hair under.
  return { at, bar: Math.floor(at / bar + 1e-6) * bar };
}

/** What a sound made with `beat` depends on it by, for a key. */
export function beatKey(beat: NativeBeat | null): string {
  return beat ? `${beat.tempo}|${beat.beats}|${beat.unit}|${beat.barOne}` : '';
}
