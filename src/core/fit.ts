import { isMinorKey, keyTonic, prettyAccidentals } from './chords';
import type { KeyGuess, TempoGuess } from './detect';
import { sameStretch } from './reverse';
import { replaceClip } from './song';
import { shiftLabel, SHIFT_MAX } from './speed';
import { FASTEST_BPM, SLOWEST_BPM, type Clip, type Song, type Take } from './types';

/**
 * A fitted version of a clip: the stretch of the take the clip plays (its trim), sped up or slowed down
 * from its own tempo to the song's, and moved up or down in half steps, as a take of its own. A loop
 * recorded at 96 BPM goes into a song at 92, or a part moves up a step.
 *
 * Unlike Speed and key (src/core/speed.ts), which only changes how the song plays while practicing, this
 * changes a recording. The engine renders it through Apple's time-pitch offline (modules/song-audio,
 * Stretch.swift) and writes the file; the rate, the pitch, how long it comes out and the clip that plays
 * it are decided here.
 */

export interface FitSettings {
  /** The clip's own tempo, which it's sped up or slowed down from to the song's. Null leaves the speed as recorded. */
  fromBpm: number | null;
  /** Half steps up (or down, negative). */
  shift: number;
}

/** The slowest and fastest a fitted version plays, against as recorded. Past these it smears too much to use. */
export const FIT_SPEED_MIN = 0.5;
export const FIT_SPEED_MAX = 2;
/** The longest clip a fitted version is made from: rendering takes a while, and blocks nothing but the phone's battery. */
export const MAX_FIT_SECONDS = 600;

/** What the form starts with: the tempo heard in the clip when one was, else the song's own (no change), and no shift. */
export function fitStart(songBpm: number | null, heard: TempoGuess | null): FitSettings {
  return { fromBpm: songBpm === null ? null : heard ? fromBpmWithin(heard.bpm, songBpm) : songBpm, shift: 0 };
}

/** How fast the fitted version plays against as recorded: 0.96 for a 96 BPM clip in a 92 BPM song, 1 with no tempo to fit to. */
export function fitSpeed(s: Pick<FitSettings, 'fromBpm'>, songBpm: number | null): number {
  return s.fromBpm && songBpm ? songBpm / s.fromBpm : 1;
}

/** `bpm` kept between the slowest and fastest tempos, and to where it fits the song within the speeds allowed. */
function fromBpmWithin(bpm: number, songBpm: number): number {
  const low = Math.max(SLOWEST_BPM, Math.ceil(songBpm / FIT_SPEED_MAX));
  const high = Math.min(FASTEST_BPM, Math.floor(songBpm / FIT_SPEED_MIN));
  return Math.min(high, Math.max(low, Math.round(bpm)));
}

/** From tempo moved by `by` BPM, kept to where it can still be fitted to the song. */
export function nudgeFromBpm(s: FitSettings, by: number, songBpm: number): FitSettings {
  return { ...s, fromBpm: fromBpmWithin((s.fromBpm ?? songBpm) + by, songBpm) };
}

/** Shift by moved by `by` half steps, as far either way as Speed and key goes. */
export function nudgeFitShift(s: FitSettings, by: number): FitSettings {
  return { ...s, shift: Math.min(SHIFT_MAX, Math.max(-SHIFT_MAX, Math.round(s.shift + by))) };
}

/** What the engine renders with: a rate for its time-pitch (2 is twice as fast), a pitch change in cents, and how long the result is, in seconds. */
export interface NativeFit {
  rate: number;
  cents: number;
  length: number;
}

export function fitPlan(clip: Pick<Clip, 'length'>, s: FitSettings, songBpm: number | null): NativeFit {
  const rate = fitSpeed(s, songBpm);
  return { rate, cents: s.shift * 100, length: clip.length / rate };
}

/** Whether the settings change anything: a fitted version as recorded would be a copy. */
export function fitChanges(s: FitSettings, songBpm: number | null): boolean {
  return fitSpeed(s, songBpm) !== 1 || s.shift !== 0;
}

/** Why a fitted version can't be made of this clip with these settings, or null when it can. */
export function fitRefusal(clip: Pick<Clip, 'length'>, take: Pick<Take, 'name'>, s: FitSettings, songBpm: number | null): string | null {
  if (clip.length > MAX_FIT_SECONDS) return `This clip of ${take.name} is longer than ${MAX_FIT_SECONDS / 60} minutes, the longest a fitted version can be made from.`;
  const speed = fitSpeed(s, songBpm);
  if (speed < FIT_SPEED_MIN || speed > FIT_SPEED_MAX) return `From tempo can be at most twice the song's tempo or half of it.`;
  if (!fitChanges(s, songBpm)) return songBpm === null ? 'Choose how far to shift it first.' : 'Change From tempo or Shift by first.';
  return null;
}

/** "96%". */
function percent(speed: number): string {
  return `${Math.round(speed * 100)}%`;
}

function seconds(s: number): string {
  return `${s.toFixed(1)} s`;
}

/** "Plays at 96% speed to fit the song's 92 BPM, and 2 half steps higher. 8.0 s becomes 8.3 s." Empty when nothing changes. */
export function fitSummary(clip: Pick<Clip, 'length'>, s: FitSettings, songBpm: number | null): string {
  const speed = fitSpeed(s, songBpm);
  const n = Math.abs(s.shift);
  const pitch = s.shift === 0 ? '' : `${n} half ${n === 1 ? 'step' : 'steps'} ${s.shift > 0 ? 'higher' : 'lower'}`;
  if (speed === 1) return pitch ? `Plays ${pitch}, at the same speed.` : '';
  const length = `${seconds(clip.length)} becomes ${seconds(fitPlan(clip, s, songBpm).length)}.`;
  return `Plays at ${percent(speed)} speed to fit the song's ${songBpm} BPM${pitch ? `, and ${pitch}` : ''}. ${length}`;
}

/** What was heard of the clip's tempo, for under From tempo. */
export function heardTempoLine(heard: TempoGuess | { reason: string }): string {
  if ('reason' in heard) return heard.reason;
  return heard.sure === 'sure' ? `Heard ${heard.bpm} BPM in this clip.` : `Heard about ${heard.bpm} BPM in this clip. Change it if that's wrong.`;
}

/**
 * How many half steps move `heard` to the song's key, the nearer way round (-5 to +6), or null when
 * either key is unknown. A minor key is compared by the major key that shares its notes, so a clip in
 * Em fits a song in G as it is.
 */
export function keyShift(heard: string, songKey: string): number | null {
  const from = sharedMajor(heard);
  const to = sharedMajor(songKey);
  if (from === null || to === null) return null;
  const up = (((to - from) % 12) + 12) % 12;
  return up > 6 ? up - 12 : up;
}

function sharedMajor(key: string): number | null {
  const tonic = keyTonic(key);
  if (tonic === null) return null;
  return isMinorKey(key) ? (tonic + 3) % 12 : tonic;
}

/** What was heard of the clip's key, for under Shift by, and the shift that would put it in the song's key (null for none to offer). */
export function heardKeyLine(heard: KeyGuess | { reason: string }, songKey: string): { text: string; shift: number | null } {
  if ('reason' in heard) return { text: heard.reason, shift: null };
  const key = prettyAccidentals(heard.key);
  const about = heard.sure === 'sure' ? '' : 'about ';
  const shift = keyShift(heard.key, songKey);
  if (shift === null) return { text: `Heard ${about}${key} in this clip.`, shift: null };
  if (shift === 0) return { text: `Heard ${about}${key} in this clip, the song's key.`, shift: null };
  return { text: `Heard ${about}${key} in this clip. The song is in ${prettyAccidentals(songKey.trim())}: ${shiftLabel(shift).toLowerCase()}.`, shift };
}

export function fittedTakeName(source: Pick<Take, 'name'>): string {
  return `${source.name} (fitted)`;
}

/** "Made from Melody idea, 96 BPM to 92 BPM and up 2 half steps." */
export function fittedTakeNote(source: Pick<Take, 'name'>, s: FitSettings, songBpm: number | null): string {
  const parts: string[] = [];
  if (fitSpeed(s, songBpm) !== 1) parts.push(`${s.fromBpm} BPM to ${songBpm} BPM`);
  if (s.shift !== 0) parts.push(shiftLabel(s.shift).toLowerCase());
  return `Made from ${source.name}, ${parts.join(' and ')}.`;
}

/**
 * The clip playing `fitted`, a take made from the clip's own stretch at `speed`: it starts where the
 * clip did and plays all of the new take. Its fades are as long as they now sound (a fade over 2 s of a
 * clip slowed to half speed lasts 4 s). Volume and the rest of the clip are kept.
 */
export function fittedClip(clip: Clip, fitted: Pick<Take, 'id' | 'duration'>, speed: number): Clip {
  const { fadeIn, fadeOut, ...rest } = clip;
  return { ...rest, takeId: fitted.id, offset: 0, length: fitted.duration, ...(fadeIn ? { fadeIn: fadeIn / speed } : {}), ...(fadeOut ? { fadeOut: fadeOut / speed } : {}) };
}

/**
 * The clip `source.id` now playing `fitted`, in the song as it is now. Unchanged when the clip is gone or
 * has been trimmed or swapped since the version was made, since the fitted take no longer matches what
 * it plays.
 */
export function playFitted(song: Song, source: Clip, fitted: Pick<Take, 'id' | 'duration'>, speed: number, now: Date): Song {
  const current = song.tracks.flatMap((t) => t.clips).find((c) => c.id === source.id);
  return current && sameStretch(current, source) ? replaceClip(song, fittedClip(current, fitted, speed), now) : song;
}
