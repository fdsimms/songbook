import { takeClicks } from './countIn';
import { drumsRunOn, untilNextStep } from './drums';
import { clickGridOf } from './grid';
import { fadeInAt, loopClicks, loopLength, loopSegments, loopTime, nextPassStart, sameLoop, songSegments, type Loop, type Segment } from './loop';
import { punchRun, punchSegments, type PunchRange } from './punch';
import { isRoomFile } from './realRoom';
import { layerSegments, loopLayerSegments } from './recordOver';
import { clicksFor, scheduleOf, songLength, type Click, type ScheduledClip } from './timeline';
import type { Song } from './types';

/**
 * One run of the transport: what plays from Play or Record until Stop, and how it carries on when the song is
 * changed meanwhile. The engine is handed everything up front (every clip's segments, every click), so an edit
 * made while the song plays is worked out here as the difference: which clips go on as they are, which start
 * afresh and from when (`rearranged`), and when the metronome changes over (`clickChange`). The engine only
 * starts and stops the players it is told to, at the moment it is told.
 *
 * Times here are run time (src/core/loop.ts): song time playing straight through, unrolled going round a loop.
 */

/** What a run plays. `countInBars` are the bars clicked before it. */
export type Run =
  /** The song from `from`, or round and round `loop`. */
  | { kind: 'song'; from: number; loop: Loop | null; countInBars: number }
  /** The song under a recording onto `trackId` (null for a new track, or a beatbox), from `from` or pass after pass over `loop`. */
  | { kind: 'layer'; trackId: string | null; from: number; loop: Loop | null; countInBars: number }
  /** The song under a punch into `range` of a track, to `stopAt`. */
  | { kind: 'punch'; trackId: string; range: PunchRange; stopAt: number; countInBars: number }
  /** Nothing of the song: only the clicks of a take recorded on its own (src/core/countIn.ts `takeClicks`). */
  | { kind: 'take'; countInBars: number };

/** Clicks for up to this long past the end of the song while a layer records; one longer goes on without them. */
const LAYER_CLICKS = 600;

/**
 * A run that plays the song. With `open` (the keyboard recording along) and nothing to go round, it goes on past
 * the song's end as under any layer, with the click and the drums, and no track left out.
 */
export function songRun(from: number, loop: Loop | null, countInBars: number, open: boolean): Run {
  return open && !looping(loop) ? { kind: 'layer', trackId: null, from, loop: null, countInBars } : { kind: 'song', from, loop, countInBars };
}

const looping = (loop: Loop | null): loop is Loop => !!loop && loopLength(loop) > 0;

/** The section a run goes round, or null when it plays straight through. */
export function runLoop(run: Run): Loop | null {
  return (run.kind === 'song' || run.kind === 'layer') && looping(run.loop) ? run.loop : null;
}

/** The clips a run plays: the song's, with the drums going on past its end under a layer, so one that runs on still has a beat under it. */
export function runSchedule(run: Run, song: Song): ScheduledClip[] {
  if (run.kind === 'take') return [];
  return scheduleOf(run.kind === 'layer' && !runLoop(run) ? drumsRunOn(song) : song);
}

/** What a run plays of its clips (`runSchedule`), before their fades and their plugins' delay. */
export function runSegments(run: Run, schedule: readonly ScheduledClip[]): Segment[] {
  if (run.kind === 'take') return [];
  if (run.kind === 'punch') return punchSegments(schedule, run.trackId, run.range);
  const loop = runLoop(run);
  if (run.kind === 'layer') return loop ? loopLayerSegments(schedule, run.trackId, loop) : layerSegments(schedule, run.trackId, run.from);
  return loop ? loopSegments(schedule, loop) : songSegments(schedule);
}

/** The clicks a run plays, its count-in and (when it's on) the metronome, and where it starts, before the music by the count-in. */
export function runClicks(run: Run, song: Song, metronome: boolean): { startAt: number; clicks: Click[] } {
  const grid = clickGridOf(song);
  const { countInBars } = run;
  if (run.kind === 'take') return takeClicks(song, countInBars, metronome);
  if (run.kind === 'punch') return punchRun(run.range, grid, countInBars, metronome, run.stopAt + 1);
  const loop = runLoop(run);
  if (loop) return loopClicks({ grid, loop, countInBars, metronome });
  const until = run.kind === 'layer' ? Math.max(songLength(song), run.from) + LAYER_CLICKS : songLength(song);
  return clicksFor({ grid, from: run.from, until, countInBars, metronome });
}

// ==== Changing the arrangement while it plays ====

/** A clip as the engine has it: `path` is its file. */
export interface PlayingClip {
  trackId: string;
  path: string;
  gain?: number;
}

/** What the engine has queued: its clips, the segments they were given, and the run time each clip's player starts at. */
export interface Queued {
  clips: readonly PlayingClip[];
  segments: readonly Segment[];
  since: readonly number[];
}

export interface Rearranged {
  /** For each new clip, the clip already playing that goes on as it is, or -1 for one that starts afresh. */
  kept: number[];
  /** What the clips that start afresh play, from the change on. */
  segments: Segment[];
  /** Nothing the engine has queued has to change, not even the order or a clip's volume. */
  same: boolean;
}

const SAME_TIME = 1e-6;
const SAME_GAIN = 1e-4;

/** Each clip's segments, in the order they were given. */
function byClip(segments: readonly Segment[], count: number): Segment[][] {
  const out: Segment[][] = Array.from({ length: count }, () => []);
  for (const s of segments) out[s.clip]?.push(s);
  return out;
}

/** What is left of a clip's segments from `at` on. */
function from(segments: readonly Segment[], at: number): Segment[] {
  const out: Segment[] = [];
  for (const s of segments) {
    if (s.at + s.length <= at + SAME_TIME) continue;
    if (s.at >= at) {
      out.push(s);
      continue;
    }
    const into = at - s.at;
    const a = s.gainFrom ?? 1;
    const b = s.gainTo ?? 1;
    out.push({ ...s, at, offset: s.offset + into, length: s.length - into, ...(a !== 1 || b !== 1 ? { gainFrom: a + ((b - a) * into) / s.length, gainTo: b } : {}) });
  }
  return out;
}

const near = (a: number, b: number, by: number) => Math.abs(a - b) < by;

function sameSound(a: readonly Segment[], b: readonly Segment[]): boolean {
  return (
    a.length === b.length &&
    a.every((s, i) => {
      const o = b[i];
      return near(s.at, o.at, SAME_TIME) && near(s.offset, o.offset, SAME_TIME) && near(s.length, o.length, SAME_TIME) && near(s.gainFrom ?? 1, o.gainFrom ?? 1, SAME_GAIN) && near(s.gainTo ?? 1, o.gainTo ?? 1, SAME_GAIN);
    })
  );
}

/**
 * How the arrangement playing (`was`) turns into `now` at run time `at`. A clip whose track, file and sound from
 * `at` on are what a player already has queued keeps that player, so an edit to one clip isn't heard on the
 * others. Every other clip gets a player of its own starting at `at`, rising over a few milliseconds when `fade`
 * is on (`fadeInAt`) as the old ones fall, so an edit under the playhead crossfades instead of clicking. A clip whose
 * player hasn't started by `at` (`since`, a tuned take waiting for the loop's next pass) isn't kept: what it
 * takes over from would have gone at `at` with nothing in its place.
 */
export function rearranged(was: Queued, now: { clips: readonly PlayingClip[]; segments: readonly Segment[] }, at: number, fade: boolean): Rearranged {
  const old = byClip(was.segments, was.clips.length).map((s) => from(s, at));
  const next = byClip(now.segments, now.clips.length);
  const key = (c: PlayingClip) => `${c.trackId}|${c.path}`;
  const free = new Map<string, number[]>();
  was.clips.forEach((c, j) => {
    if ((was.since[j] ?? 0) > at + SAME_TIME) return;
    const list = free.get(key(c));
    if (list) list.push(j);
    else free.set(key(c), [j]);
  });
  const kept: number[] = [];
  const segments: Segment[] = [];
  now.clips.forEach((c, i) => {
    const list = free.get(key(c)) ?? [];
    const wanted = from(next[i], at);
    const k = list.findIndex((j) => sameSound(old[j], wanted));
    if (k >= 0) {
      kept.push(list.splice(k, 1)[0]);
      return;
    }
    kept.push(-1);
    segments.push(...(fade ? fadeInAt(next[i], at) : wanted));
  });
  const same = was.clips.length === now.clips.length && kept.every((j, i) => j === i && near(was.clips[j].gain ?? 1, now.clips[i].gain ?? 1, SAME_GAIN));
  return { kept, segments, same };
}

/** When each clip's player started, after `rearranged`: the kept ones as before, the rest at `at`. */
export function sinceAfter(was: readonly number[], kept: readonly number[], at: number): number[] {
  return kept.map((j) => (j >= 0 ? (was[j] ?? 0) : at));
}

/**
 * Where a run goes on when the section it goes round changes (Loop turned on or off, or its range moved) at run
 * time `t`: the same place in the song, `shift` seconds on in run time, or a `jump` to the loop's start when
 * the playhead is outside it. A loop that hasn't changed goes on through its passes, or with `recount` (a
 * recording begun part way) has the one playing count as its first.
 */
export function onward(was: Loop | null, next: Loop | null, t: number, recount: boolean): { at: number; shift: number } | { jump: number } {
  const a = looping(was) ? was : null;
  const b = looping(next) ? next : null;
  if (a && b && sameLoop(a, b) && !recount) return { at: t, shift: 0 };
  const place = a ? loopTime(t, a).time : t;
  if (!b) return { at: place, shift: place - t };
  return place >= b.start - SAME_TIME && place < b.end ? { at: place, shift: place - t } : { jump: b.start };
}

/** `segments` with their run times moved by `shift`. */
export function shifted<S extends { at: number }>(segments: readonly S[], shift: number): S[] {
  return shift === 0 ? [...segments] : segments.map((s) => ({ ...s, at: s.at + shift }));
}

/**
 * When a change is heard, from `ahead` (the soonest the engine can make it) on. New sound for the same clips waits
 * for a moment where it isn't noticed: new drums or notes for the next step of the grid, starting on it with no
 * fade so the hit keeps its attack, and a take tuned again for the loop's next pass, or the next step when there
 * is none. Anything else, a clip moved or trimmed or put in, is heard at once.
 */
export function changeAt(song: Song, was: readonly ScheduledClip[], now: readonly ScheduledClip[], ahead: number, loop: Loop | null): { at: number; fade: boolean } {
  const atOnce = { at: ahead, fade: true };
  if (was.length !== now.length) return atOnce;
  let made = false;
  let retuned = false;
  for (let i = 0; i < now.length; i++) {
    if (sameClip(was[i], now[i])) continue;
    // Another room picked, or another time through it (src/core/realRoom.ts): compared by switching between them.
    if (isRoomFile(was[i].file) || isRoomFile(now[i].file)) return atOnce;
    const track = song.tracks.find((t) => t.id === now[i].trackId);
    if (track?.drums || track?.notes) made = true;
    // A tuned take is the same clip playing another file.
    else if (track?.tune?.on && sameClip({ ...was[i], file: '' }, { ...now[i], file: '' })) retuned = true;
    else return atOnce;
  }
  if (!made && !retuned) return atOnce;
  if (retuned && loop) return { at: nextPassStart(ahead, loop), fade: true };
  return { at: ahead + untilNextStep(song, loop ? loopTime(ahead, loop).time : ahead), fade: !made };
}

/** Whether two clips are the same but for their volume, which changes on the one playing. */
function sameClip(a: ScheduledClip, b: ScheduledClip): boolean {
  return JSON.stringify({ ...a, gain: 0 }) === JSON.stringify({ ...b, gain: 0 });
}

// ==== The metronome while it plays ====

/** How long a click rings, in seconds (`makeClick` in modules/song-audio/ios/Clicks.swift makes them 40 ms long). */
export const CLICK_RING = 0.045;

/**
 * When the clicks change over from `was` to `now` (the metronome turned on or off, the tempo changed): the first
 * moment from `ahead` on that cuts no click short. Null when they are the same from there on.
 */
export function clickChange(was: readonly Click[], now: readonly Click[], ahead: number): number | null {
  const old = was.filter((c) => c.time >= ahead);
  const next = now.filter((c) => c.time >= ahead);
  if (old.length === next.length && old.every((c, i) => near(c.time, next[i].time, SAME_TIME) && c.accent === next[i].accent && !c.medium === !next[i].medium)) return null;
  let at = ahead;
  for (const c of [...was].sort((a, b) => a.time - b.time)) if (c.time <= at && at < c.time + CLICK_RING) at = c.time + CLICK_RING;
  return at;
}
