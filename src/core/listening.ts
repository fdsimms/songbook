import { chosenPass, loopLength, splitPasses, type Loop } from './loop';
import type { OutputKind } from './output';
import { formatTime, placeRecording } from './timeline';
import type { Clip } from './types';

/**
 * Keeping what was just played without having pressed Record (Settings, Recording, Listen while the song plays).
 * While the song plays the microphone is recorded to a temporary file, and once it stops, what was played along
 * can be kept as a take, lined up as if Record had been on (src/state/useListening.ts holds it, Listening.swift
 * records it). Nothing is offered unless something was played, which is worked out here from how loud the
 * recording is, a step at a time.
 */

/** Seconds of the recording to one level. */
export const LISTEN_STEP = 0.05;

/** The most of what was just played that's kept, in seconds: the end of it. */
export const LISTEN_LONGEST = 600;

/** What the engine heard in one go, in the run's time (src/core/loop.ts `loopTime`): what of a recording says where it goes. */
export interface Listened {
  duration: number;
  firstSampleAt: number;
}

/** What plays, as far as listening to someone playing along with it goes. */
export interface PlayedAlongTo {
  /** The setting. */
  on: boolean;
  /** The song on screen as it is: not a take, the click, one track on its own, a beat being tried, or a reference. */
  asItIs: boolean;
  /** How fast and how far up or down it plays (src/core/speed.ts `playbackSpeed`): a recording made at another speed or key wouldn't fit the song. */
  speed: { rate: number; cents: number };
}

export function listensTo({ on, asItIs, speed }: PlayedAlongTo): boolean {
  return on && asItIs && speed.rate === 1 && speed.cents === 0;
}

/** Whether what's heard can be told apart from the song: not over AirPlay, whose speakers fill the room seconds late, so it's never known whether anyone played. */
export function listensOver(output: OutputKind): boolean {
  return output !== 'airplay';
}

/** Whether what plays is recorded beside the microphone: on the speaker it hears the song too, so what was played can only be told from the song with it taken out. */
export function listensUnder(output: OutputKind, inputs: number): boolean {
  return output === 'speaker' && inputs === 0;
}

// ==== Whether anything was played ====

/** The quietest a step can be and count as playing, and the loudest that is ever asked for however noisy the room is (-48 and -36 dB). */
const QUIETEST = 0.004;
const LOUD_ENOUGH = 0.016;
/** How far over the room's own noise playing is (12 dB). */
const OVER_ROOM = 4;
/** With the song taken out, how much of what the microphone heard has to be left to be playing, and not what couldn't be taken out (14 dB under it). */
const LEFT_OVER = 0.2;
/** Playing is this many steps of it within a stretch this long: a cough or a chair is less. */
const PLAYED_STEPS = 20;
const PLAYED_WITHIN = 100;

/** How loud a step is once it's more than the room: over the quietest tenth of the recording. */
function overTheRoom(levels: readonly number[]): number {
  const quiet = [...levels].sort((a, b) => a - b)[Math.floor(levels.length / 10)] ?? 0;
  return Math.min(LOUD_ENOUGH, Math.max(QUIETEST, quiet * OVER_ROOM));
}

/**
 * Whether someone played along, from the loudest sample of each step of the recording: `left` with the song taken
 * out of it, and `heard` as the microphone heard it (the same when it heard no song). Errs toward yes: a take
 * offered for nothing is one tap to put away, and one not offered is gone.
 */
export function playedAlong(left: readonly number[], heard: readonly number[] = left): boolean {
  const least = overTheRoom(left);
  const on = left.map((v, i) => v > least && v >= LEFT_OVER * (heard[i] ?? 0));
  let count = 0;
  for (let i = 0; i < on.length; i++) {
    if (on[i]) count++;
    if (i >= PLAYED_WITHIN && on[i - PLAYED_WITHIN]) count--;
    if (count >= PLAYED_STEPS) return true;
  }
  return false;
}

/** The longest stretch the song is taken out of to see whether anything was played, in seconds: a few seconds' work on a phone. */
export const CHECK_SECONDS = 30;

/** How long the room rings on after what was played, in steps. */
const RINGING = 6;

/**
 * The stretch of a recording made over the speaker to take the song out of and look at: where the microphone heard
 * the most that what was playing doesn't explain. All of it when it's short. `heard` and `played` are the levels of
 * the two, and `from` is how many seconds into what was played the recording starts.
 */
export function stretchToCheck(heard: readonly number[], played: readonly number[], from: number): { from: number; length: number } {
  const most = Math.round(CHECK_SECONDS / LISTEN_STEP);
  if (heard.length <= most) return { from: 0, length: heard.length * LISTEN_STEP };
  const lead = Math.round(from / LISTEN_STEP);
  const under = heard.map((_, i) => {
    let loudest = 0;
    for (let j = i + lead - RINGING; j <= i + lead; j++) loudest = Math.max(loudest, played[j] ?? 0);
    return loudest;
  });
  // How much louder or quieter the microphone hears the song than it's played, by the middle of them all.
  const ratios = heard.flatMap((v, i) => (under[i] > 1e-4 ? [v / under[i]] : [])).sort((a, b) => a - b);
  const usual = ratios[Math.floor(ratios.length / 2)] ?? 0;
  const least = overTheRoom(heard);
  const beyond = heard.map((v, i) => (v > least ? Math.max(0, v - 1.4 * usual * under[i]) / v : 0));
  let sum = 0;
  let best = -1;
  let at = 0;
  for (let i = 0; i < beyond.length; i++) {
    sum += beyond[i] - (i >= most ? beyond[i - most] : 0);
    if (i >= most - 1 && sum > best + 1e-9) {
      best = sum;
      at = i - most + 1;
    }
  }
  return { from: at * LISTEN_STEP, length: CHECK_SECONDS };
}

// ==== What is kept ====

/** Seconds from the start of the recording, and how many. */
export interface Part {
  from: number;
  length: number;
}

/**
 * How much of the recording is kept: the last `LISTEN_LONGEST` seconds, from the start of a time round when the song
 * went round `loop`. The times round before the first with something in it, and after the last, are left out when
 * that can be told (`levels`, for a recording that heard no song), since each becomes a take of its own.
 */
export function partToKeep(run: Listened, delay: number, loop: Loop | null, levels: readonly number[] | null): Part {
  const from = Math.max(0, run.duration - LISTEN_LONGEST);
  const whole = { from, length: run.duration - from };
  if (!loop || loopLength(loop) <= 0) return whole;
  const pieces = splitPasses({ ...run, delay, loop }).filter((p, i, all) => p.from >= from || i === all.length - 1);
  const step = (t: number) => Math.round(t / LISTEN_STEP);
  const least = levels ? overTheRoom(levels) : 0;
  const played = pieces.filter((p) => {
    if (!levels) return true;
    const steps = levels.slice(step(p.from), step(p.from + p.length));
    return steps.filter((v) => v > least).length >= Math.min(PLAYED_STEPS, steps.length / 5);
  });
  if (played.length === 0) return whole;
  const last = played[played.length - 1];
  return { from: played[0].from, length: last.from + last.length - played[0].from };
}

/** `part` of a recording as a recording of its own. */
export function partOf<R extends Listened>(run: R, part: Part): R {
  return { ...run, duration: part.length, firstSampleAt: run.firstSampleAt + part.from };
}

/** Where on the timeline what was played would go, drawn before it's kept: the clip the same recording lands as (`placeRecording`, or the time round that plays). Null when nothing would. */
export function whereItLands(run: Listened, delay: number, from: number, loop: Loop | null): Pick<Clip, 'start' | 'offset' | 'length'> | null {
  if (!loop || loopLength(loop) <= 0) return placeRecording({ ...run, from, delay });
  const pass = chosenPass(splitPasses({ ...run, delay, loop }));
  return pass?.clip ? { ...pass.clip, offset: pass.from + pass.clip.offset } : null;
}

/** Where what's being played now is drawn, before it's known what of it would be kept: from where listening began (`from`, in the time round numbered `pass`) to the playhead, and never more than has been heard. */
export function growingClip(
  heard: { from: number; pass: number; seconds: number },
  at: { position: number; playing: boolean; loop: Loop | null; pass: number },
): { start: number; length: number } {
  const start = at.loop && at.pass > heard.pass ? at.loop.start : heard.from;
  // Stopped, the playhead may be back at the start: what was heard is as long as it was.
  if (!at.playing && !at.loop) return { start, length: heard.seconds };
  return { start, length: Math.max(0, Math.min(heard.seconds, at.position - start)) };
}

// ==== What it says ====

export function playedAlongText(seconds: number): string {
  return `You played along for ${formatTime(Math.max(1, seconds))}.`;
}

/** What it says once it's kept: the takes by name, and the track they're on (null for a new one), or `undefined` when nothing went on the timeline. */
export function keptText(names: readonly string[], track: string | null | undefined): string {
  const what = names.length === 1 ? names[0] : `${names.length} takes`;
  return `Kept as ${what}${track === undefined ? '' : ` on ${track ?? 'a new track'}`}.`;
}
