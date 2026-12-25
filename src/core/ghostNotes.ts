import { pitchToY, type RollGeometry } from './noteEntry';
import type { Note, Song } from './types';

/**
 * Another Keys track's notes shown behind the ones being edited in the piano roll (src/ui/song/GhostNotes.tsx), to write a
 * part against. They're only drawn: nothing in the roll picks, moves or deletes them.
 */

/** A track whose notes can be shown behind another's. */
export interface GhostTrack {
  id: string;
  name: string;
  notes: readonly Note[];
}

/** The song's other tracks with notes, in its order. */
export function ghostTracks(song: Pick<Song, 'tracks'>, trackId: string): GhostTrack[] {
  return song.tracks.flatMap((t) => (t.id !== trackId && t.notes && t.notes.notes.length > 0 ? [{ id: t.id, name: t.name, notes: t.notes.notes }] : []));
}

/** What the roll shows: how far it's scrolled down and across, and its size, in points. */
export interface RollView {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Of a track's notes, the ones sounding between `from` and `to` seconds, or all of them where none is. */
export function nearestNotes(notes: readonly Note[], from: number, to: number): readonly Note[] {
  const near = notes.filter((n) => n.start < to && n.start + n.length > from);
  return near.length > 0 ? near : notes;
}

/**
 * Whether a shown track's notes are all above or below what the roll shows, so it seems to have none: of the notes in the
 * bars in view, or of all of them where those bars have none. Null when one can be seen, or there are none.
 */
export function outOfSight(notes: readonly Note[], g: RollGeometry, view: RollView): 'higher' | 'lower' | null {
  if (notes.length === 0 || !(view.h > 0)) return null;
  const tops = nearestNotes(notes, view.x / g.pps, (view.x + view.w) / g.pps).map((n) => pitchToY(g, n.pitch));
  // Half a row showing at the edge is too little to notice.
  if (tops.every((y) => y + g.rowH / 2 <= view.y)) return 'higher';
  if (tops.every((y) => y + g.rowH / 2 >= view.y + view.h)) return 'lower';
  return null;
}
