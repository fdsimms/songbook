import { groupShift, pickedClips } from './clipGroup';
import { copiedLines, linesPasted, linesTaken } from './clipLines';
import { holdsRecordings, isMadeTrack } from './madeClips';
import { laidOver } from './overlap';
import type { SnapGrid } from './grid';
import { addTrack, newTrack, nextTrackName } from './song';
import { snapMove } from './timeline';
import { rowPlace, rowTop, type TrackRow } from './trackRows';
import type { Song, Track } from './types';

/**
 * Clips dragged to another track, or onto New track for one of their own (a clip held until it lifts, or Move to
 * track in its panel). On its new track a clip has that track's volume, effects and color, and plays in place of
 * what it lands on, as one moved along its own track does. What the drag draws and what letting go does both ask
 * here.
 */

/** The track all of these clips are on, or null when they're on several (or gone). */
export function trackOfClips(song: Pick<Song, 'tracks'>, ids: readonly string[]): Track | null {
  const wanted = new Set(ids);
  const on = song.tracks.filter((t) => t.clips.some((c) => wanted.has(c.id)));
  return on.length === 1 ? on[0] : null;
}

/**
 * Why the clips can't go on `to` (null is a new track), as the badge over them says it, or null when they can.
 * Their own track always takes them.
 */
export function dropRefusal(song: Pick<Song, 'tracks'>, ids: readonly string[], to: Track | null): string | null {
  const from = trackOfClips(song, ids);
  if (!from) return to && song.tracks.some((t) => t.id === to.id && t.clips.some((c) => ids.includes(c.id))) ? null : 'These clips are on several tracks';
  if (to?.id === from.id) return null;
  if (isMadeTrack(from)) return `A ${from.drums ? 'Drums' : 'Keys'} clip stays on its track`;
  if (from.reference) return 'A reference stays on its track';
  if (!to) return null;
  if (isMadeTrack(to)) return `${to.name} takes no recordings`;
  if (to.reference) return `${to.name} is a reference`;
  return to.isGroup ? `${to.name} is a group` : null;
}

/** The tracks a clip can be moved to, in the order Tracks shows them (`rows`): every one that takes it, but its own. */
export function tracksToMoveTo(song: Pick<Song, 'tracks'>, clipId: string, rows: readonly Track[]): Track[] {
  const from = trackOfClips(song, [clipId]);
  return from && holdsRecordings(from) ? rows.filter((t) => t.id !== from.id && dropRefusal(song, [clipId], t) === null) : [];
}

/**
 * The clips moved to the track `to` (null makes a new one, at the end) and along by `by` seconds, keeping their gaps
 * (`groupShift`), laid over what's there (`laidOver`; `makeId` names a clip split in two under one). With `lines`, what
 * the old track's lines did over them goes along, as far as the new track can play it (`linesPasted`). Unchanged
 * where they can't go (`dropRefusal`).
 */
export function clipsToTrack(song: Song, ids: readonly string[], to: string | null, by: number, lines: boolean, makeId: () => string, now: Date): Song {
  const from = trackOfClips(song, ids);
  const target = to === null ? null : song.tracks.find((t) => t.id === to);
  if (!from || target === undefined || target?.id === from.id || dropRefusal(song, ids, target) !== null) return song;
  const clips = pickedClips(song, ids);
  const shift = groupShift(clips, by);
  const made = target ?? newTrack(nextTrackName(song), now);
  const wanted = new Set(ids);
  const taken = lines ? linesTaken(song, from.id, clips) : song;
  const room = target ? taken : addTrack(taken, made, now);
  let moved: Song = {
    ...room,
    updatedAt: now.toISOString(),
    tracks: room.tracks.map((t) => (t.id === from.id ? { ...t, clips: t.clips.filter((c) => !wanted.has(c.id)) } : t.id === made.id ? { ...t, clips: [...t.clips, ...clips.map((c) => ({ ...c, start: c.start + shift }))] } : t)),
  };
  if (lines) {
    const did = copiedLines(song, from);
    for (const c of clips) moved = linesPasted(moved, made.id, false, c, did, c.start + shift);
  }
  return laidOver(moved, ids, makeId);
}

/** How far a finger goes sideways before a lifted clip moves along the song, in points, so one carried straight up or down keeps its place in time. */
export const LIFT_SLACK = 8;

/** How far along a lifted clip has been carried, in points, once the finger has gone past `LIFT_SLACK`: from there on it follows without a jump. */
export function carriedAlong(dx: number): number {
  return Math.abs(dx) <= LIFT_SLACK ? 0 : dx - Math.sign(dx) * LIFT_SLACK;
}

/** Where lifted clips would land if they were let go of now. */
export interface ClipLanding {
  /** The row under the held clip, as shown. */
  index: number;
  /** They only move along, each on its own track, since that row is one of theirs. */
  stays: boolean;
  /** Why they can't land there, so letting go puts them back (`dropRefusal`); null when they can. */
  refusal: string | null;
  /** How far along the song they go, in seconds. */
  by: number;
}

/**
 * Where the clips `ids` land, held by `clipId` and carried `dx` and `dy` points from where they were: on the row
 * under the middle of the held clip, a whole number of Snap's steps along. `shown` is each row's track, null for New
 * track, with `rows` their heights and `rowH` a track's own. Null when the held clip isn't on the screen anymore.
 */
export function clipLanding(at: { song: Song; ids: readonly string[]; clipId: string; shown: readonly (Track | null)[]; rows: readonly TrackRow[]; rowH: number; dx: number; dy: number; pps: number; snap: SnapGrid | null }): ClipLanding | null {
  const { song, ids, shown, rows } = at;
  const from = shown.findIndex((t) => t?.clips.some((c) => c.id === at.clipId));
  const held = shown[from]?.clips.find((c) => c.id === at.clipId);
  if (!held) return null;
  const { index } = rowPlace(rows, rowTop(rows, from) + at.rowH / 2 + at.dy);
  const to = shown[index];
  return {
    index,
    stays: !!to?.clips.some((c) => ids.includes(c.id)),
    refusal: dropRefusal(song, ids, to),
    by: groupShift(pickedClips(song, ids), snapMove(held.start, carriedAlong(at.dx) / at.pps, at.snap)),
  };
}
