import { newId } from './id';
import { snapGridOf, snapPoint, type ClickGrid, type SnapGrid } from './grid';
import { clicksFor, countIn, MIN_CLIP, setFade, snapBy, songLength, type Click, type ScheduledClip } from './timeline';
import type { Clip, Section, Song, Take } from './types';

/**
 * Sections (a verse, a chorus) and looping one: playing it round and round, and recording pass after
 * pass over it, each pass kept as its own take.
 *
 * The engine never loops anything itself. A loop is unrolled here into a straight run of time: pass 1
 * of the section plays from `loop.start`, pass 2 from `loop.start + length`, and so on, and the engine
 * is handed every segment and click of every pass up front (`loopSegments`, `loopClicks`). "Run time"
 * below is time on that unrolled run, which is what the engine's position reports; `loopTime` turns it
 * back into a place on the song's timeline.
 */

// ==== Sections ====

/** The names offered for a section, in the order a song usually meets them. */
export const SECTION_NAMES = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Outro'] as const;

/** One beat at the song's tempo, or half a second without one: the step a section's edges move by. */
export function sectionStep(bpm: number | null): number {
  return bpm && bpm > 0 ? 60 / bpm : 0.5;
}

/** `t` moved to the nearest beat of the song's grid, lined up with bar 1 (to the nearest half second without a tempo), never below 0. */
export function snapToBeat(t: number, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>): number {
  return snapPoint(t, snapGridOf(song, 'beat') ?? { step: sectionStep(song.bpm), origin: 0 });
}

/** The name a new section gets: Verse, then Chorus, then Bridge, then "Section 4" and so on. */
export function nextSectionName(song: Song): string {
  const used = new Set(song.sections.map((s) => s.name));
  for (const name of ['Verse', 'Chorus', 'Bridge']) if (!used.has(name)) return name;
  let n = song.sections.length + 1;
  while (used.has(`Section ${n}`)) n++;
  return `Section ${n}`;
}

/** A section starting at `at` (on the beat): four bars long with a tempo, eight seconds without. */
export function newSection(song: Song, at: number, now: Date): Section {
  const start = snapToBeat(at, song);
  const length = song.bpm && song.bpm > 0 ? (4 * song.beatsPerBar * 60) / song.bpm : 8;
  return { id: newId(now), name: nextSectionName(song), start, end: start + length };
}

function touched(song: Song, now: Date): Song {
  return { ...song, updatedAt: now.toISOString() };
}

export function addSection(song: Song, section: Section, now: Date): Song {
  const sections = [...song.sections, section].sort((a, b) => a.start - b.start);
  return touched({ ...song, sections }, now);
}

export function editSection(song: Song, id: string, changes: Partial<Omit<Section, 'id'>>, now: Date): Song {
  const sections = song.sections.map((s) => (s.id === id ? { ...s, ...changes } : s)).sort((a, b) => a.start - b.start);
  return touched({ ...song, sections }, now);
}

export function removeSection(song: Song, id: string, now: Date): Song {
  return touched({ ...song, sections: song.sections.filter((s) => s.id !== id) }, now);
}

/**
 * Moves one edge of a section by `by` seconds. The start can't go below 0, and the section can't get
 * shorter than one step (`sectionStep`), from either side.
 */
export function moveSectionEdge(section: Section, edge: 'start' | 'end', by: number, bpm: number | null): Section {
  const least = sectionStep(bpm);
  if (edge === 'start') return { ...section, start: Math.min(section.end - least, Math.max(0, section.start + by)) };
  return { ...section, end: Math.max(section.start + least, section.end + by) };
}

/**
 * One edge of a section dragged by `by` seconds: moved on to the nearest point of `snap` when there is one
 * (Snap is on, `snapGridFor`), then kept inside `moveSectionEdge`'s limits. `bpm` is the song's tempo, for the shortest length.
 */
export function dragSectionEdge(section: Section, edge: 'start' | 'end', by: number, bpm: number | null, snap: SnapGrid | null): Section {
  return moveSectionEdge(section, edge, snapBy(edge === 'start' ? section.start : section.end, by, snap), bpm);
}

/** Moves the whole section, keeping its length; it can't start before the song does. */
export function moveSection(section: Section, by: number): Section {
  const d = Math.max(-section.start, by);
  return { ...section, start: section.start + d, end: section.end + d };
}

/** The id of the loop `mixLoop` makes, which is no section of the song's. */
export const MIX_LOOP_ID = 'mix';

/**
 * The whole mix as a loop: from the start to where the last clip ends, so Loop on the Tracks tab
 * goes round the song the way a section goes round. Null while there is nothing to play.
 */
export function mixLoop(song: Song): Section | null {
  const end = songLength(song);
  return end > 0 ? { id: MIX_LOOP_ID, name: 'the mix', start: 0, end } : null;
}

// ==== The unrolled loop ====

export interface Loop {
  start: number;
  end: number;
}

/** How long a loop may run before it stops by itself: ten minutes of passes, and never fewer than 2. */
export const LOOP_RUN_LIMIT = 600;

export function loopLength(loop: Loop): number {
  return Math.max(0, loop.end - loop.start);
}

/** How many passes to hand the engine: enough for `LOOP_RUN_LIMIT` seconds, at most 200. */
export function loopPasses(loop: Loop): number {
  const length = loopLength(loop);
  if (length <= 0) return 0;
  return Math.max(2, Math.min(200, Math.ceil(LOOP_RUN_LIMIT / length)));
}

/** The run time of the first pass to start at or after run time `t`: the loop's start before it begins. */
export function nextPassStart(t: number, loop: Loop): number {
  const length = loopLength(loop);
  if (t <= loop.start || length <= 0) return loop.start;
  return loop.start + Math.ceil((t - loop.start) / length - 1e-9) * length;
}

/** Where run time `t` is on the song's timeline, and which pass it's in (from 1; 0 before the loop). */
export function loopTime(t: number, loop: Loop): { time: number; pass: number } {
  const length = loopLength(loop);
  if (t < loop.start || length <= 0) return { time: t, pass: 0 };
  const into = t - loop.start;
  const pass = Math.floor(into / length + 1e-9);
  return { time: loop.start + (into - pass * length), pass: pass + 1 };
}

/**
 * One stretch of a loaded clip to play: `clip` is the clip's index in the list the engine loaded
 * (`scheduleOf`), `at` the run time it starts, `offset` how far into the file, `length` how much.
 * `gainFrom` and `gainTo` ramp its level in a straight line from its start to its end (a piece of a
 * fade, `withFades`); absent, it plays as recorded.
 */
export interface Segment {
  clip: number;
  at: number;
  offset: number;
  length: number;
  gainFrom?: number;
  gainTo?: number;
  /**
   * Set by `loopSegments` where the loop's wrap cuts the clip: it starts mid-sound at the loop's start
   * (`cutIn`) or stops mid-sound at its end (`cutOut`). `withFades` ramps it over `LOOP_EDGE` there and
   * leaves the flags off what it returns, which is what the engine is handed.
   */
  cutIn?: true;
  cutOut?: true;
}

/** How long a clip cut by a loop's wrap ramps out before it and in after it: short enough not to be heard as a fade, long enough not to click. */
export const LOOP_EDGE = 0.005;

/** Straight ramps a fade is drawn with; more follow its curve more closely. */
export const FADE_STEPS = 8;

/**
 * The level a clip plays at, `x` seconds into its file: rising over the fade in and falling over the
 * fade out on an equal-power curve (sin from 0 to 90°), which sounds even rather than sudden at the
 * quiet end.
 */
export function fadeGain(c: Pick<ScheduledClip, 'offset' | 'length' | 'fadeIn' | 'fadeOut'>, x: number): number {
  const curve = (f: number) => Math.sin((Math.min(1, Math.max(0, f)) * Math.PI) / 2);
  const rise = c.fadeIn > 0 ? curve((x - c.offset) / c.fadeIn) : 1;
  const fall = c.fadeOut > 0 ? curve((c.offset + c.length - x) / c.fadeOut) : 1;
  return rise * fall;
}

/**
 * The segments with their clips' fades put in: a segment that crosses a fade is cut where the fade's
 * straight ramps meet (`FADE_STEPS` each), and each piece in a fade carries the level at its two ends.
 * The engine plays a ramped piece by scaling it, and everything else straight from the file. A loop
 * pass that only covers part of a clip fades where the clip itself does, and ramps over `LOOP_EDGE` where
 * the wrap cuts it (`cutIn`, `cutOut`), so a sound running across the loop's end doesn't click each time round.
 */
export function withFades(segments: readonly Segment[], schedule: readonly ScheduledClip[]): Segment[] {
  const out: Segment[] = [];
  for (const cut of segments) {
    const { cutIn, cutOut, ...s } = cut;
    const c = schedule[s.clip];
    if (!c || (c.fadeIn <= 0 && c.fadeOut <= 0 && !cutIn && !cutOut)) {
      out.push(s);
      continue;
    }
    // Where, in the file, the ramps meet.
    const marks: number[] = [];
    for (let k = 0; k <= FADE_STEPS; k++) {
      if (c.fadeIn > 0) marks.push(c.offset + (k * c.fadeIn) / FADE_STEPS);
      if (c.fadeOut > 0) marks.push(c.offset + c.length - c.fadeOut + (k * c.fadeOut) / FADE_STEPS);
    }
    const from = s.offset;
    const to = s.offset + s.length;
    // A cut by the loop's wrap ramps in a straight line over `LOOP_EDGE` (or the whole segment, when shorter).
    const edge = Math.min(LOOP_EDGE, s.length / 2);
    if (cutIn) marks.push(from + edge);
    if (cutOut) marks.push(to - edge);
    const ramp = (v: number) => (v > 1 - 1e-9 ? 1 : Math.max(0, v));
    const edgeGain = (x: number) => (cutIn ? ramp((x - from) / edge) : 1) * (cutOut ? ramp((to - x) / edge) : 1);
    const levelAt = (x: number) => fadeGain(c, x) * (edge > 0 ? edgeGain(x) : 1);
    const cuts = [from, ...marks.filter((m) => m > from + 1e-6 && m < to - 1e-6).sort((a, b) => a - b), to];
    let pending: Segment | null = null;
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i];
      const b = cuts[i + 1];
      if (b - a < 1e-6) continue;
      const gainFrom = levelAt(a);
      const gainTo = levelAt(b);
      const piece: Segment = { clip: s.clip, at: s.at + (a - from), offset: a, length: b - a };
      const flat = Math.abs(gainFrom - 1) < 1e-9 && Math.abs(gainTo - 1) < 1e-9;
      if (!flat) {
        piece.gainFrom = gainFrom;
        piece.gainTo = gainTo;
      }
      // Pieces at full level next to each other play as one.
      if (flat && pending && pending.gainFrom === undefined) {
        pending.length += piece.length;
        continue;
      }
      if (pending) out.push(pending);
      pending = piece;
    }
    if (pending) out.push(pending);
  }
  return out;
}

/** How long the sound rises from silence where a seek lands (`fadeInAt`): short enough not to be heard as a fade. */
export const SEEK_FADE = 0.012;

/**
 * The segments as a seek to `at` plays them, while the song goes on playing: those already over are left
 * out, and one that `at` falls inside starts at `at` and rises from silence over `ramp` seconds to its own
 * level there, so landing mid-note doesn't click. A segment starting at or after `at` is as it was.
 */
export function fadeInAt(segments: readonly Segment[], at: number, ramp = SEEK_FADE): Segment[] {
  const out: Segment[] = [];
  for (const s of segments) {
    const end = s.at + s.length;
    if (end <= at + 1e-9) continue;
    if (s.at >= at) {
      out.push(s);
      continue;
    }
    const from = s.gainFrom ?? 1;
    const to = s.gainTo ?? 1;
    const levelAt = (t: number) => from + ((to - from) * (t - s.at)) / s.length;
    const into = at - s.at;
    const r = Math.min(ramp, end - at);
    const risen = levelAt(at + r);
    out.push({ clip: s.clip, at, offset: s.offset + into, length: r, gainFrom: 0, gainTo: risen });
    if (end - (at + r) < 1e-6) continue;
    const rest: Segment = { clip: s.clip, at: at + r, offset: s.offset + into + r, length: end - at - r };
    if (Math.abs(risen - 1) > 1e-9 || Math.abs(to - 1) > 1e-9) {
      rest.gainFrom = risen;
      rest.gainTo = to;
    }
    out.push(rest);
  }
  return out;
}

/** The segments for playing the song straight through: each clip once, where it sits. */
export function songSegments(schedule: readonly ScheduledClip[]): Segment[] {
  return schedule.map((c, i) => ({ clip: i, at: c.start, offset: c.offset, length: c.length }));
}

/** The part of a clip that falls inside [from, to) on the timeline, or null when none (or too little) does. */
export function within(c: ScheduledClip, from: number, to: number): { start: number; offset: number; length: number } | null {
  const start = Math.max(c.start, from);
  const end = Math.min(c.start + c.length, to);
  if (end - start < MIN_CLIP / 5) return null;
  return { start, offset: c.offset + (start - c.start), length: end - start };
}

/**
 * Where a run over `loop` starts in the song: the loop's start, or with `resume` (Loop switched on while the song
 * plays) the playhead `from`, when it is inside the loop. Run time inside the first pass is song time, so the
 * unrolled run (`loopSegments`) can be entered anywhere in it.
 */
export function loopEntry(loop: Loop, from: number, resume: boolean): number {
  return resume && from >= loop.start && from < loop.end ? from : loop.start;
}

/** Whether two loops go round the same stretch, whatever they're called. */
export function sameLoop(a: Loop | null, b: Loop | null): boolean {
  if (!a || !b) return a === b;
  return Math.abs(a.start - b.start) < 1e-6 && Math.abs(a.end - b.end) < 1e-6;
}

/** What the song goes round once the playhead is put at `to`: the same loop inside it, and nothing outside it, where it plays straight on. */
export function loopAfterMove<L extends Loop>(loop: L | null, to: number): L | null {
  return loop && to >= loop.start && to < loop.end ? loop : null;
}

/**
 * The segments for looping: whatever plays before the loop (heard during the count-in), then the
 * part of every clip inside the loop, once per pass. Each clip's segments come in time order and never
 * overlap, which is what a player can queue.
 */
export function loopSegments(schedule: readonly ScheduledClip[], loop: Loop, passes = loopPasses(loop)): Segment[] {
  const length = loopLength(loop);
  const out: Segment[] = [];
  schedule.forEach((c, i) => {
    const before = within(c, -Infinity, loop.start);
    if (before) out.push({ clip: i, at: before.start, offset: before.offset, length: before.length });
    const inside = within(c, loop.start, loop.end);
    if (!inside || length <= 0) return;
    // Where the wrap cuts the clip mid-sound. The first pass carries on from what played before the loop.
    const cutIn = c.start < loop.start - 1e-6;
    const cutOut = c.start + c.length > loop.end + 1e-6;
    for (let p = 0; p < passes; p++) {
      out.push({ clip: i, at: inside.start + p * length, offset: inside.offset, length: inside.length, ...(cutIn && p > 0 ? { cutIn: true as const } : {}), ...(cutOut ? { cutOut: true as const } : {}) });
    }
  });
  return out;
}

/**
 * The clicks for looping: the count-in before the loop, then (with the metronome on) the song's own
 * beats inside the loop, repeated for every pass. `startAt` is where the run starts, before the
 * count-in. No tempo, no clicks.
 */
export function loopClicks(args: {
  grid: ClickGrid;
  loop: Loop;
  countInBars: number;
  metronome: boolean;
  passes?: number;
}): { startAt: number; clicks: Click[] } {
  const { grid, loop } = args;
  // On the song's beat grid, like the clicks inside the loop, even when the section's start isn't.
  const { startAt, clicks } = countIn(grid, loop.start, args.countInBars);
  if (!grid.bpm || grid.bpm <= 0 || !args.metronome) return { startAt, clicks };
  // The metronome's clicks inside one pass: the song's own, from the loop's start to just before its end.
  const inLoop = clicksFor({ grid, from: loop.start, until: loop.end - 1e-6, countInBars: 0, metronome: true }).clicks.filter((c) => c.time < loop.end - 1e-6);
  const length = loopLength(loop);
  const passes = args.passes ?? loopPasses(loop);
  for (let p = 0; p < passes; p++) for (const c of inLoop) clicks.push({ ...c, time: c.time + p * length });
  return { startAt, clicks };
}

// ==== Recording over a loop ====

/**
 * One pass cut out of a loop recording, to become a take of its own. `from` and `length` are the part
 * of the recorded file it keeps. `at` is where in that part the pass itself begins (the first piece
 * also keeps the count-in before it, so `at` can be above 0), and `clip` is the clip that plays the
 * pass on the loop, or null when the piece holds no part of a pass (stopped during the count-in).
 * `complete` says the whole pass was sung.
 */
export interface PassPiece {
  pass: number;
  from: number;
  length: number;
  at: number;
  clip: Omit<Clip, 'id' | 'takeId'> | null;
  complete: boolean;
}

/** A last piece shorter than this (stopped just after a pass ended) stays with the pass before it. */
const TAIL = 0.25;

/**
 * Cuts a loop recording into one piece per pass, so each pass becomes a take. Every recorded sample
 * ends up in exactly one piece: the first keeps the count-in, and the last keeps whatever was sung
 * after the final complete pass. `firstSampleAt` is in run time; taking `delay` off it gives when the
 * first sample was performed, as `placeRecording` does for a plain layer.
 */
export function splitPasses(args: { firstSampleAt: number; duration: number; delay: number; loop: Loop }): PassPiece[] {
  const { duration, loop } = args;
  const length = loopLength(args.loop);
  const performedAt = args.firstSampleAt - args.delay;
  // File time where pass k (from 0) begins.
  const boundary = (k: number) => loop.start + k * length - performedAt;
  if (duration <= 0) return [];
  if (length <= 0) return [{ pass: 1, from: 0, length: duration, at: 0, clip: null, complete: false }];

  // Cuts in the file: at the start of pass 2, 3, ... while they fall inside the recording.
  const cuts: number[] = [];
  for (let k = 1; boundary(k) < duration; k++) if (boundary(k) > 0) cuts.push(boundary(k));
  // A last piece too short to be worth a take of its own joins the one before it.
  while (cuts.length > 0 && duration - cuts[cuts.length - 1] < TAIL) cuts.pop();
  const edges = [0, ...cuts, duration];

  const pieces: PassPiece[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const from = edges[i];
    const to = edges[i + 1];
    // The pass this piece belongs to: the one it starts in (the first piece starts in the count-in, so pass 1).
    // Not the one its end falls in: a first piece that keeps a short tail past pass 1 (`TAIL`) is still pass 1.
    const k = Math.max(0, i === 0 ? Math.floor(-boundary(0) / length + 1e-9) : Math.round((from - boundary(0)) / length));
    const passStart = boundary(k);
    const passEnd = boundary(k + 1);
    const sungFrom = Math.max(passStart, from);
    const sungTo = Math.min(passEnd, to);
    const clip =
      sungTo - sungFrom >= MIN_CLIP
        ? { start: loop.start + (sungFrom - passStart), offset: sungFrom - from, length: sungTo - sungFrom }
        : null;
    pieces.push({
      pass: k + 1,
      from,
      length: to - from,
      at: passStart - from,
      clip,
      complete: from <= passStart + 0.02 && to >= passEnd - 0.02,
    });
  }
  return pieces;
}

/** The fade at each end of a pass put on the track: a pass starts and stops where the loop wraps, often mid-sound. */
export const PASS_FADE = 0.01;

/**
 * The clip a pass (`PassPiece.clip`) goes on the track as: faded in and out over `PASS_FADE`, so its edges
 * don't click. Where the track plays on across an edge, landing it crossfades there instead (src/core/punch.ts `fitInto`).
 */
export function passClip(clip: Omit<Clip, 'id' | 'takeId'>): Omit<Clip, 'id' | 'takeId'> {
  const { id: _id, takeId: _takeId, ...rest } = setFade(setFade({ id: '', takeId: '', ...clip }, 'in', PASS_FADE), 'out', PASS_FADE);
  return rest;
}

/** The pass a loop recording leaves on the track: the last complete one, else the longest sung. */
export function chosenPass(pieces: readonly PassPiece[]): PassPiece | null {
  for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i].complete && pieces[i].clip) return pieces[i];
  let best: PassPiece | null = null;
  for (const p of pieces) if (p.clip && (!best || p.clip.length > best.clip!.length)) best = p;
  return best;
}

/** The name of a pass's take, e.g. "Chorus, pass 3". */
export function passName(sectionName: string, pass: number): string {
  return `${sectionName}, pass ${pass}`;
}

/** The other passes of the loop recording a take came from, in order (the take itself included). */
export function passesOf(song: Song, takeId: string): Take[] {
  const take = song.takes.find((t) => t.id === takeId);
  if (!take?.loop) return [];
  const id = take.loop.id;
  return song.takes.filter((t) => t.loop?.id === id).sort((a, b) => a.loop!.pass - b.loop!.pass);
}

/**
 * How long one whole pass of a loop recording is: the longest stretch any pass's file holds after
 * where its pass begins (the last pass may have been stopped short).
 */
export function passLengthOf(passes: readonly Take[]): number {
  return Math.max(0, ...passes.map((t) => (t.loop ? t.duration - t.loop.at : 0)));
}

/**
 * The clip switched over to another pass of the same loop recording, keeping where it sits and how it
 * was trimmed relative to the pass: the same moment of the pass plays at the same place. Where the
 * other pass's file is shorter, the clip is cut to fit; null when nothing of it would be left. A clip
 * that runs to the end of its pass's file (cut short by a short pass, or never trimmed) runs to the
 * end of the other pass too, up to `passLength` (`passLengthOf`), so picking a short pass and going
 * back gives the whole pass again.
 */
export function switchPass(clip: Clip, from: Take, to: Take, passLength: number): Clip | null {
  if (!from.loop || !to.loop) return null;
  let offset = to.loop.at + (clip.offset - from.loop.at);
  let start = clip.start;
  const toFileEnd = clip.offset + clip.length >= from.duration - 1e-6;
  let length = toFileEnd ? Math.max(clip.length, passLength - (clip.offset - from.loop.at)) : clip.length;
  if (offset < 0) {
    start -= offset;
    length += offset;
    offset = 0;
  }
  length = Math.min(length, to.duration - offset);
  if (length < MIN_CLIP) return null;
  return { ...clip, takeId: to.id, start, offset, length };
}
