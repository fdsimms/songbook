import { type Segment } from './loop';
import { MIN_CLIP, setFade, type ScheduledClip } from './timeline';
import type { Clip } from './types';

/**
 * Punching in: recording over one stretch of a track (a section) to replace just that part, the bad
 * line in an otherwise good vocal. The transport starts a little before the stretch (`prerollStart`)
 * so the singer hears the run-up, plays the track being replaced up to the stretch and silences it
 * inside (`punchSegments`), and stops a moment after it ends. The whole recording is kept as a take;
 * only the stretch goes on the track (`punchedClip`), into a hole cut for it (`cutHole`). Both edges
 * get a short fade so the joins don't click.
 */

export interface PunchRange {
  start: number;
  end: number;
}

/** The fade at each join, in seconds: long enough to hide a click, too short to hear as a dip. */
export const PUNCH_FADE = 0.02;

/** How long recording goes on past the end of the stretch before it stops by itself. */
export const PUNCH_TAIL = 0.5;

/** Where a punch starts playing: two bars before the stretch at the song's tempo, 3 seconds without. */
export function prerollStart(range: PunchRange, bpm: number | null, beatsPerBar: number): number {
  const lead = bpm && bpm > 0 ? (2 * beatsPerBar * 60) / bpm : 3;
  return Math.max(0, range.start - lead);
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
 * second part). Each new edge fades over `PUNCH_FADE`; the clip's own fades elsewhere stay.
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
      out.push(setFade({ ...c, length: range.start - c.start, fadeOut: 0 }, 'out', PUNCH_FADE));
    }
    if (end > range.end && end - range.end >= MIN_CLIP) {
      const id = c.start < range.start ? newId() : c.id;
      const after = { ...c, id, start: range.end, offset: c.offset + (range.end - c.start), length: end - range.end, fadeIn: 0 };
      out.push(setFade(after, 'in', PUNCH_FADE));
    }
  }
  return out;
}
