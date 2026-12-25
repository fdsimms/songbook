import { lanesOf, laneOf } from './comp';
import { barOneOf, beatSeconds, nearestPoint, parseBarOne } from './grid';
import { membersOf } from './groups';
import { simplified, versionsMoved, withLinesMoved, type PointsMove } from './lineMoves';
import { holdsRecordings, isMadeTrack, playedOf, windowAt } from './madeClips';
import { MIN_NOTE_LENGTH } from './noteTrack';
import { cutHole, PUNCH_FADE } from './punch';
import { beatUnitOf } from './timeSignature';
import { meterTempo, MIN_CLIP, setFade, trimStart } from './timeline';
import type { Clip, Song, Track } from './types';

/**
 * Changing the tempo, or where bar 1 starts, of a song that already has a tempo. What's written on the beats
 * goes with the bars: a Keys track's notes, a track's tab, the sections, the clips and lines of Keys and Drums
 * tracks (a Drums track's beats are counted in steps, so they go by themselves), and the loop on the Tracks tab
 * (`rangeOnGrid`). Setting a first tempo, or clearing one, moves nothing, since nothing was written on a
 * tempo's beats.
 *
 * Recordings are sound: they play at the speed they were played at whatever the tempo, so only where they start
 * can go with the bars, and whether it should depends on why the tempo is changing. Put right to match a
 * recording, they have to stay; sped up before more is recorded, they'd better start on the bars they did.
 * So the person is asked (`RecordingsOnGrid`), except where the answer is known: moving bar 1 and Work out tempo
 * both fit the bars to a recording, which stays.
 */
export type RecordingsOnGrid = 'stay' | 'move';

type Meter = Pick<Song, 'beatsPerBar' | 'beatUnit'>;
type Grid = Pick<Song, 'bpm' | 'barOne'> & Meter;

/** A time this far before the song's start is rounding, not a note moved off the start. */
const EPS = 1e-6;

/** Where a time on the beats goes when bar 1 moves from `from` to `at` and each beat lasts `k` times as long. */
function gridMove(from: number, at: number, k: number): (t: number) => number {
  return (t) => at + (t - from) * k;
}

/**
 * The song counted in `meter`, at the same speed: 4/4 at 120 is 6/8 at 360, since a compound meter's tempo counts
 * its eighths (`meterTempo`). Its bars don't move, so a time signature on its own moves nothing.
 */
export function countedIn<S extends Grid>(song: S, meter: Meter): S {
  const same = song.beatsPerBar === meter.beatsPerBar && beatUnitOf(song) === beatUnitOf(meter);
  return same ? song : { ...song, beatsPerBar: meter.beatsPerBar, beatUnit: meter.beatUnit, bpm: meterTempo(song, meter) };
}

/** Where a time on `was`'s beats goes on `after`'s, or null when nothing moves: no tempo on one side, or the same bars, whatever they're counted in. */
export function gridMoveOf(was: Grid, after: Grid): ((t: number) => number) | null {
  const before = countedIn(was, after);
  const from = barOneOf(before);
  const at = barOneOf(after);
  if (!before.bpm || !after.bpm || (before.bpm === after.bpm && from === at)) return null;
  return gridMove(from, at, before.bpm / after.bpm);
}

/** A stretch of the song (a section, the loop) on the new bars. One from the song's start that comes in before bar 1 (`barOne`, where it was) still starts there. */
function stretchOnGrid<S extends { start: number; end: number }>(s: S, move: (t: number) => number, barOne: number): S {
  const start = s.start < EPS && barOne > 0 ? 0 : Math.max(0, move(s.start));
  return { ...s, start, end: Math.max(start + 0.05, move(s.end)) };
}

/** The loop on the Tracks tab as the song's bars go from `before`'s to `after`'s: over the same bars. */
export function rangeOnGrid<R extends { start: number; end: number }>(range: R, before: Grid, after: Grid): R {
  const move = gridMoveOf(before, after);
  return move ? stretchOnGrid(range, move, barOneOf(before)) : range;
}

/**
 * The song at `bpm` beats a minute (null for none) with bar 1 at `barOne` seconds (src/core/grid.ts), and
 * everything that goes with the bars moved to them (see the top of this file). `editSong` calls this for every
 * change of tempo or bar 1, so Song details, Tap tempo, Work out tempo, "tempo 92" and the MCP all move the
 * same things. `newId` names a clip cut in two where recordings moved closer together overlap.
 */
export function withGrid(song: Song, bpm: number | null, barOne: number, recordings: RecordingsOnGrid, newId: () => string): Song {
  const from = barOneOf(song);
  const at = parseBarOne(barOne) ?? 0;
  const out: Song = { ...song, bpm };
  if (at > 0) out.barOne = at;
  else delete out.barOne;
  const move = gridMoveOf(song, out);
  if (!move) return song.bpm === bpm && at === from ? song : out;
  const k = song.bpm! / bpm!;
  // `editSong` refuses a change that would put a note before the song's start (`gridRefusal`), so this only
  // keeps a direct caller from writing a negative time.
  const moved = (t: number) => Math.max(0, move(t));
  const reach = new Map<string, number>();
  const lineMoves = new Map<string, PointsMove>();
  out.tracks = song.tracks.map((t) => {
    const changed = { ...t };
    if (t.notes) changed.notes = { ...t.notes, notes: t.notes.notes.map((n) => ({ ...n, start: moved(n.start), length: Math.max(MIN_NOTE_LENGTH, n.length * k) })) };
    if (t.tab) changed.tab = { ...t.tab, notes: t.tab.notes.map((n) => ({ ...n, start: moved(n.start) })) };
    if (isMadeTrack(t)) {
      const played = playedOf(song, t);
      if (played !== null) {
        for (const c of t.clips) reach.set(c.takeId, moved(played));
        // A window from the song's start still starts there, and one to the end of the sound still ends there (`rebindMade`).
        changed.clips = t.clips.map((c) => windowAt(c, c.start < EPS ? 0 : moved(c.start), Math.max(MIN_CLIP, moved(c.start + c.length))));
      }
      lineMoves.set(t.id, (points) => simplified(points.map((p) => ({ ...p, at: moved(p.at) }))));
    } else if (recordings === 'move' && holdsRecordings(t)) {
      const runs = runsOf(song, t);
      const shifts = runs.map((r) => shiftOf(r, song, move));
      Object.assign(changed, movedRuns(t, runs, shifts, newId));
      const where = warp(runs, shifts, move);
      lineMoves.set(t.id, (points) => simplified(points.map((p) => ({ ...p, at: Math.max(0, where(p.at)) }))));
    }
    return changed;
  });
  // A group's lines go with the bars when everything in it does.
  for (const g of song.tracks.filter((t) => t.isGroup)) {
    const members = membersOf(song.tracks, g.id);
    if (members.length > 0 && (recordings === 'move' ? members.some((m) => !m.reference) : members.every(isMadeTrack))) lineMoves.set(g.id, (points) => simplified(points.map((p) => ({ ...p, at: moved(p.at) }))));
  }
  out.tracks = out.tracks.map((t) => {
    const lines = lineMoves.get(t.id);
    return lines ? withLinesMoved(t, lines) : t;
  });
  if (song.mixVersions) out.mixVersions = versionsMoved(song.mixVersions, (id) => lineMoves.get(id) ?? null);
  out.sections = song.sections.map((s) => stretchOnGrid(s, move, from));
  if (reach.size > 0) out.takes = song.takes.map((t) => (reach.has(t.id) ? { ...t, played: reach.get(t.id)! } : t));
  if (recordings === 'move' && song.deletedTakes) {
    // A deleted take brought back lands on the bar it was on.
    out.deletedTakes = song.deletedTakes.map((d) => ({ ...d, clips: d.clips.map((c) => ({ ...c, clip: { ...c.clip, start: Math.max(0, c.clip.start + anchoredShift(c.clip.start, c.clip.start + c.clip.length, song, move)) } })) }));
  }
  return out;
}

/**
 * Why the song can't go to the tempo and bar 1 in `changes` (either, or both), or null when it can: moving the
 * Keys notes and tab with the beats (`withGrid`) would put some before the song's start, where they couldn't
 * be played or seen, and putting them all at the start would stack them. A pickup written before bar 1 is what
 * gets there, when bar 1 moves earlier or the tempo slows. `editSong` leaves the song as it is for such a
 * change, and every place a tempo or bar 1 is set says this instead.
 */
export function gridRefusal(song: Grid & Pick<Song, 'tracks'>, changes: Partial<Grid>): string | null {
  const moved = gridMoveOf(song, { ...song, ...changes });
  if (!moved) return null;
  const early = (ts: readonly number[]) => ts.filter((t) => moved(t) < -EPS).length;
  const keys = early(song.tracks.flatMap((t) => (t.notes?.notes ?? []).map((n) => n.start)));
  const tab = early(song.tracks.flatMap((t) => (t.tab?.notes ?? []).map((n) => n.start)));
  if (keys === 0 && tab === 0) return null;
  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
  const what = [keys ? count(keys, 'Keys note') : '', tab ? count(tab, 'tab note') : ''].filter(Boolean).join(' and ');
  return 'barOne' in changes && barOneOf({ barOne: changes.barOne }) !== barOneOf(song)
    ? `Moving bar 1 there would put ${what} before the song starts. Move them first, or pick a later spot.`
    : `That tempo would put ${what} before the song starts. Move them first, or pick a faster tempo.`;
}

/** Whether going to the tempo in `changes` (and its time signature, when that changes too) is worth asking about the recordings: the song has bars before and after, and a recording that would start somewhere else on the new ones. */
export function asksAboutRecordings(was: Song, changes: Pick<Song, 'bpm'> & Partial<Meter>): boolean {
  const after = { ...was, ...changes };
  const song = countedIn(was, after);
  const move = gridMoveOf(song, after);
  if (!move) return false;
  return song.tracks.some((t) => holdsRecordings(t) && runsOf(song, t).some((r) => r.clips.length > 0 && Math.abs(shiftOf(r, song, move)) > 1e-3));
}

/** What the question about the recordings says, the same everywhere the tempo is changed; `to` and `now` are the tempos as the person counts them (`tempoLabel`). */
export function recordingsQuestion(to: string, now: string): { title: string; body: string; move: string; stay: string; cancel: string } {
  return {
    title: 'Move the recordings too?',
    body: `Sections, drums, Keys notes and tab move to ${to}. Recordings keep their own speed, but they can start on the same bars as before.`,
    move: 'Move them with the bars',
    stay: 'Leave them where they are',
    cancel: `Keep ${now}`,
  };
}

// ==== Recordings that go with the bars ====

/**
 * Clips (and the lanes they're comped from) that move together, keeping their places against each other: one
 * performance cut into pieces, a line punched into it, or a part comped from several takes sounds wrong pulled
 * apart, while a clip copied after itself has a bar of its own to start on.
 */
interface Run {
  clips: Clip[];
  lanes: Clip[];
  start: number;
  end: number;
}

function runsOf(song: Pick<Song, 'takes'>, track: Track): Run[] {
  const lanes = track.lanes ?? [];
  const nodes = [...track.clips, ...lanes];
  const parent = nodes.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const join = (a: number, b: number) => void (parent[root(a)] = root(b));
  const order = track.clips.map((c, i) => ({ c, i })).sort((a, b) => a.c.start - b.c.start);
  const sameSound = (a: Clip, b: Clip) => a.takeId === b.takeId && Math.abs(a.start - a.offset - (b.start - b.offset)) < 1e-3;
  // A recording cut in pieces, with whatever fills the gaps between them.
  let chain = 0;
  let end = -Infinity;
  order.forEach(({ c, i }, n) => {
    if (c.start > end + 1e-3) chain = n;
    end = Math.max(end, c.start + c.length);
    for (let m = n - 1; m >= chain; m--) {
      if (!sameSound(order[m].c, c)) continue;
      for (let j = m; j < n; j++) join(order[j].i, i);
      break;
    }
  });
  // A comp: the clips taken from lanes recorded over each other, and those lanes.
  const all = lanesOf(song, track);
  const owner = new Map<string, number>();
  const area = (a: (typeof all)[number]) => all.filter((b) => a.start < b.start + b.length && b.start < a.start + a.length);
  nodes.forEach((c, i) => {
    const lane = laneOf(c, all);
    if (!lane) return;
    for (const l of area(lane)) {
      const other = owner.get(l.key);
      if (other === undefined) owner.set(l.key, i);
      else join(other, i);
    }
  });
  const runs = new Map<number, Run>();
  nodes.forEach((c, i) => {
    const key = root(i);
    const run = runs.get(key) ?? { clips: [], lanes: [], start: Infinity, end: -Infinity };
    if (i < track.clips.length) run.clips.push(c);
    else run.lanes.push(c);
    run.start = Math.min(run.start, c.start);
    run.end = Math.max(run.end, c.start + c.length);
    runs.set(key, run);
  });
  return [...runs.values()].sort((a, b) => a.start - b.start);
}

/**
 * How far a recording from `start` to `end` moves for its music to stay on the same bar. It starts on the beat
 * nearest its start and keeps as far off it as it was, so one that comes in just before the bar still does; one
 * that bar 1 falls inside goes with bar 1.
 */
function anchoredShift(start: number, end: number, song: Pick<Song, 'bpm' | 'barOne'>, move: (t: number) => number): number {
  const one = barOneOf(song);
  const anchor = start < one && one < end ? one : nearestPoint(start, beatSeconds(song), one);
  return move(anchor) - anchor;
}

function shiftOf(run: Run, song: Pick<Song, 'bpm' | 'barOne'>, move: (t: number) => number): number {
  const first = run.clips.length > 0 ? run.clips : run.lanes;
  const start = Math.min(...first.map((c) => c.start));
  return anchoredShift(start, Math.max(...first.map((c) => c.start + c.length)), song, move);
}

/** A clip moved by `by`. What would come before the song's start is trimmed off its front, so the rest stays on its bar. */
function shifted(clip: Clip, by: number): Clip {
  const start = clip.start + by;
  if (start >= 0 || clip.length + start < MIN_CLIP) return { ...clip, start: Math.max(0, start) };
  return setFade({ ...trimStart(clip, -start), start: 0 }, 'in', Math.max(clip.fadeIn ?? 0, PUNCH_FADE));
}

/** The track's clips and lanes with each run moved by its shift. A run a later one now starts over is cut off there, with a short crossfade: the later one starts on its bar. */
function movedRuns(track: Track, runs: readonly Run[], shifts: readonly number[], newId: () => string): Pick<Track, 'clips' | 'lanes'> {
  let clips: Clip[] = [];
  const lanes: Clip[] = [];
  runs.forEach((run, i) => {
    lanes.push(...run.lanes.map((l) => shifted(l, shifts[i])));
    const next = run.clips.map((c) => shifted(c, shifts[i]));
    if (next.length === 0) return;
    const start = Math.min(...next.map((c) => c.start));
    const wasStart = Math.min(...run.clips.map((c) => c.start));
    const overlapped = Math.max(0, ...runs.slice(0, i).flatMap((r) => r.clips.map((c) => c.start + c.length - wasStart)));
    const runsOver = clips.some((c) => c.start + c.length > start + overlapped + EPS);
    if (runsOver) {
      clips = cutHole(clips, { start: start + PUNCH_FADE / 2, end: Infinity }, newId);
      const first = next.findIndex((c) => c.start === start);
      next[first] = setFade(next[first], 'in', Math.max(next[first].fadeIn ?? 0, PUNCH_FADE));
    }
    clips.push(...next);
  });
  return track.lanes ? { clips, lanes } : { clips };
}

/**
 * Where a point of a track's line goes when its runs do: one over a recording stays over the same moment of it
 * (none past where a later run now starts), one between two recordings keeps its place between them, and one
 * before or after them all goes with the bars.
 */
function warp(all: readonly Run[], shifts: readonly number[], move: (t: number) => number): (t: number) => number {
  const runs = all.map((r, i) => ({ start: r.start, end: r.end, by: shifts[i], clips: r.clips })).filter((r) => r.clips.length > 0);
  if (runs.length === 0) return move;
  return (t) => {
    const i = runs.findIndex((r) => t <= r.end);
    if (i < 0) {
      const last = runs[runs.length - 1];
      return Math.max(last.end + last.by, move(t));
    }
    const r = runs[i];
    const next = runs[i + 1];
    if (t >= r.start) return next ? Math.min(t + r.by, next.start + next.by) : t + r.by;
    const start = r.start + r.by;
    const before = runs[i - 1];
    if (!before) return Math.min(start, move(t));
    const from = Math.min(before.end + before.by, start);
    return from + ((start - from) * (t - before.end)) / (r.start - before.end);
  };
}
