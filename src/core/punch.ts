import { type Segment } from './loop';
import { barSeconds, type ClickGrid } from './grid';
import { clicksFor, countIn, MIN_CLIP, setFade, type Click, type ScheduledClip } from './timeline';
import { takeDbOf } from './boost';
import type { Clip, Song } from './types';

/**
 * Punching in: recording over one stretch of a track (a section) to replace just that part, the bad
 * line in an otherwise good vocal. The stretch is a section or the loop range. The transport starts the
 * count-in's bars before the stretch (`punchRun`) so the singer hears the run-up, plays the track being
 * replaced up to the stretch and silences it inside (`punchSegments`), and plays on a bar after it ends
 * (`punchTail`) so the singer can finish the phrase. The whole recording is kept as a take;
 * only the stretch goes on the track (`punchedClip`), into a hole cut for it (`cutHole`). Where the
 * track plays on across a join, the two sides crossfade over `PUNCH_FADE` centered on it (`fitInto`), each
 * running on into the other by half of it from audio its recording has there, so the join neither clicks
 * nor dips. An edge with nothing on the other side just fades.
 */

export interface PunchRange {
  start: number;
  end: number;
}

/** The crossfade at each join, in seconds, centered on it: long enough to hide a click, too short to hear. */
export const PUNCH_FADE = 0.02;

/** How far each side of a join runs on past it: half the crossfade. */
const HALF = PUNCH_FADE / 2;

/** No-tempo run-up and run-on, in seconds: there are no bars to count. */
const UNTIMED_RUN = 3;

/**
 * How long a punch plays on past the end of the stretch before it stops by itself: a bar at the song's
 * tempo, so a phrase can finish, or `UNTIMED_RUN` seconds without one. Only the stretch goes on the track.
 */
export function punchTail(song: Parameters<typeof barSeconds>[0]): number {
  return barSeconds(song) || UNTIMED_RUN;
}

/**
 * Where a punch starts playing and the clicks it plays, the run-up standing in for the count-in: as many
 * bars as the count-in (`countInBars`, the song's or Settings'), and at least one, so there's always a run-up
 * to sing into, counted back from the first beat of the stretch and clicked as a count-in is (even with the
 * metronome off). With the count-in at none, the run-up is one bar with only the metronome's clicks. The
 * metronome (when on) clicks on through the stretch and `punchTail`, to `until`. Without a tempo, the run-up
 * is `UNTIMED_RUN` seconds, never before the song's start, and silent.
 */
export function punchRun(range: PunchRange, grid: ClickGrid, countInBars: number, metronome: boolean, until: number): { startAt: number; clicks: Click[] } {
  if (!grid.bpm || grid.bpm <= 0) return { startAt: Math.max(0, range.start - UNTIMED_RUN), clicks: [] };
  const bars = Math.max(0, Math.round(countInBars));
  if (bars > 0) return clicksFor({ grid, from: range.start, until, countInBars: bars, metronome });
  const { startAt } = countIn(grid, range.start, 1);
  return { startAt, clicks: clicksFor({ grid, from: startAt, until, countInBars: 0, metronome }).clicks };
}

/**
 * The segments to play while punching in: the song as it is (`songSegments`), except that clips on
 * the track being replaced fall silent inside the stretch, so the old take isn't heard under the new.
 */
export function punchSegments(schedule: readonly ScheduledClip[], trackId: string, range: PunchRange): Segment[] {
  const out: Segment[] = [];
  schedule.forEach((c, i) => {
    const end = c.start + c.length;
    if (c.trackId !== trackId || end <= range.start || c.start >= range.end) {
      out.push({ clip: i, at: c.start, offset: c.offset, length: c.length });
      return;
    }
    if (c.start < range.start) out.push({ clip: i, at: c.start, offset: c.offset, length: range.start - c.start });
    if (end > range.end) out.push({ clip: i, at: range.end, offset: c.offset + (range.end - c.start), length: end - range.end });
  });
  return out;
}

type Placed = Omit<Clip, 'id' | 'takeId'>;

/** A placed recording (`placeRecording`) cut down to the stretch, faded at both joins. Null when too little of it falls inside. */
export function punchedClip(placed: Placed, range: PunchRange): Placed | null {
  const from = Math.max(placed.start, range.start);
  const to = Math.min(placed.start + placed.length, range.end);
  if (to - from < MIN_CLIP) return null;
  const cut: Clip = { id: '', takeId: '', start: from, offset: placed.offset + (from - placed.start), length: to - from };
  const { id: _id, takeId: _takeId, ...out } = setFade(setFade(cut, 'in', PUNCH_FADE), 'out', PUNCH_FADE);
  return out;
}

/**
 * The track's clips with the stretch cut out of them: a clip inside it goes, one across an edge is
 * trimmed back to that edge, and one across the whole stretch is split in two (`newId` names the
 * second part). Each new edge runs on past its join by half a crossfade, where the clip has audio there,
 * and fades out (or in) over the crossfade centered on the join, so whatever is put in the hole
 * crossfades with it (`fitInto`); the clip's own fades elsewhere stay.
 */
export function cutHole(clips: readonly Clip[], range: PunchRange, newId: () => string): Clip[] {
  const out: Clip[] = [];
  for (const c of clips) {
    const end = c.start + c.length;
    if (end <= range.start || c.start >= range.end) {
      out.push(c);
      continue;
    }
    if (c.start < range.start && range.start - c.start >= MIN_CLIP) {
      out.push(endingAt({ ...c, fadeOut: 0 }, range.start, end));
    }
    if (end > range.end && end - range.end >= MIN_CLIP) {
      const id = c.start < range.start ? newId() : c.id;
      const after = { ...c, id, start: range.end, offset: c.offset + (range.end - c.start), length: end - range.end, fadeIn: 0 };
      out.push(startingAt(after, range.end, c.start));
    }
  }
  return out;
}

/**
 * A clip whose sound should end at `join`: it runs on to half a crossfade past it, as far as its
 * recording reaches (`latest`, the timeline time its audio runs out), and fades out over the crossfade
 * centered on the join. With no audio past the join it fades out over half a crossfade before it.
 */
function endingAt(clip: Clip, join: number, latest: number): Clip {
  const end = Math.max(join, Math.min(latest, join + HALF));
  return setFade({ ...clip, length: end - clip.start }, 'out', Math.max(HALF, 2 * (end - join)));
}

/**
 * A clip whose sound should start at `join` (where `clip` starts now): it reaches back to half a crossfade
 * before it, as far as its recording reaches (`earliest`, the timeline time its audio begins), and fades in
 * over the crossfade centered on the join.
 */
function startingAt(clip: Clip, join: number, earliest: number): Clip {
  const start = Math.min(join, Math.max(0, earliest, join - HALF, clip.start - clip.offset));
  const back = clip.start - start;
  return setFade({ ...clip, start, offset: clip.offset - back, length: clip.length + back }, 'in', Math.max(HALF, 2 * (join - start)));
}

/**
 * The track's clips with `piece` playing from its start to its end in place of what was there (`cutHole`),
 * crossfaded at each join where the track plays on the other side: the piece reaches back and runs on by
 * half a crossfade from the audio its recording has there (`audio`, the timeline times its take's audio
 * begins and ends). An edge with nothing on the other side keeps the piece's own fade.
 */
export function fitInto(clips: readonly Clip[], piece: Clip, audio: { from: number; to: number }, newId: () => string): Clip[] {
  const range = { start: piece.start, end: piece.start + piece.length };
  const across = (t: number) => clips.some((c) => c.start < t - 1e-6 && c.start + c.length > t + 1e-6);
  let fitted = piece;
  if (across(range.start)) fitted = startingAt({ ...fitted, fadeIn: 0 }, range.start, audio.from);
  if (across(range.end)) fitted = endingAt({ ...fitted, fadeOut: 0 }, range.end, audio.to);
  return [...cutHole(clips, range, newId), fitted];
}

/**
 * How far a punch-in plays turned up (`Take.db`): as far as the take it punches into, the one playing the
 * most of the stretch on the track, so the new line matches the lines around it (the same microphone at
 * the same level wants the same boost, while a boost worked out from the punch alone would jump in level
 * against them). `own` (worked out from the punch itself) where nothing plays there.
 */
export function punchDb(song: Pick<Song, 'takes' | 'tracks'>, trackId: string, range: PunchRange, own: number): number {
  const track = song.tracks.find((t) => t.id === trackId);
  let most = 0;
  let under: Clip | null = null;
  for (const c of track?.clips ?? []) {
    const covered = Math.min(c.start + c.length, range.end) - Math.max(c.start, range.start);
    if (covered > most) {
      most = covered;
      under = c;
    }
  }
  const take = under ? song.takes.find((t) => t.id === under.takeId) : undefined;
  // A take from before recordings were turned up as they play (or from an interface) stores no level:
  // its file is as loud as it plays, so the punch keeps its own.
  return take && take.db !== undefined ? takeDbOf(take) : own;
}
