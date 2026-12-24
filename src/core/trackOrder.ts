import { copyName } from './arrange';
import { canJoinGroup, groupOf, layerRows, membersOf, withoutGroup } from './groups';
import type { Clip, Song, Track, TrackPlugin } from './types';

/**
 * The order of the tracks: where one dragged on the Tracks tab lands, Move up and Move down in its menu, and
 * Duplicate, which puts the copy under the track it's made from. The order is the song's own list as the tab shows it
 * (`layerRows`), so the mixer, Share stems and the picker of every list follow it. A group moves with its tracks.
 */

/**
 * Where a track let go over a row ends up: at the end of a group (`join`), or in a place of its own (`place`),
 * above or below the row `beside` (null is New track: the end). `group` is the group it's in there, and `from`
 * the one it leaves.
 */
export type TrackDrop =
  | { kind: 'join'; group: Track }
  | { kind: 'place'; beside: string | null; edge: 'above' | 'below'; group: Track | null; from: Track | null };

const touched = (song: Song, now: Date): Song => ({ ...song, updatedAt: now.toISOString() });

/** How much of a row at its top and bottom puts a track beside it, on a row whose middle puts it in a group. */
const EDGE = 0.3;

/** The row a track is dragged over (a track's id, or null for New track), and how far down it the finger is, 0 to 1. */
export interface OverRow {
  id: string | null;
  at: number;
}

/**
 * What letting `draggedId` go over `over` does, or null when it changes nothing. Between two rows it goes
 * there, in the group those rows are in; over the middle of a group, or of a track in one, it joins that
 * group. A group and a reference (which can't be in a group) only go between groups, never into one.
 * `folded` are the groups whose tracks aren't shown. What the drag draws and what the drop does both come from here.
 */
export function trackDrop(tracks: readonly Track[], draggedId: string, over: OverRow, folded: readonly string[]): TrackDrop | null {
  const dragged = tracks.find((t) => t.id === draggedId);
  if (!dragged || over.id === draggedId) return null;
  const drop = dropOver(tracks, dragged, over, folded);
  if (!drop || drop.kind === 'join') return drop;
  return changesOrder(tracks, placed(tracks, dragged, drop.beside, drop.edge, drop.group)) ? drop : null;
}

function dropOver(tracks: readonly Track[], dragged: Track, over: OverRow, folded: readonly string[]): TrackDrop | null {
  const own = groupOf(tracks, dragged);
  const place = (beside: string | null, edge: 'above' | 'below', group: Track | null): TrackDrop => ({ kind: 'place', beside, edge, group, from: own && own.id !== group?.id ? own : null });
  if (over.id === null) return place(null, 'above', null);
  const row = tracks.find((t) => t.id === over.id);
  if (!row) return null;
  const group = row.isGroup ? row : groupOf(tracks, row);
  const members = group && !folded.includes(group.id) ? membersOf(tracks, group.id) : [];
  if (!canJoinGroup(dragged)) {
    if (group?.id === dragged.id) return null;
    // Above or below the whole of a group, by which half of it the finger is on.
    const nth = row.isGroup ? 0 : 1 + members.findIndex((t) => t.id === row.id);
    const above = (group ? (nth + over.at) / (1 + members.length) : over.at) < 0.5;
    return above ? place((group ?? row).id, 'above', null) : place(members.at(-1)?.id ?? (group ?? row).id, 'below', null);
  }
  const inOwn = group?.id === own?.id;
  if (group && !inOwn && over.at >= EDGE && over.at <= 1 - EDGE) return { kind: 'join', group };
  const above = over.at < 0.5;
  if (!row.isGroup) return place(row.id, above ? 'above' : 'below', group);
  if (above) return place(row.id, 'above', null);
  // Under a group's own row is its first place, unless its tracks aren't shown there.
  return place(row.id, 'below', members.length > 0 ? row : null);
}

/** The tracks in the order the tab shows them, with `dragged` (and its tracks, for a group) beside `beside`, in `group`. */
function placed(tracks: readonly Track[], dragged: Track, beside: string | null, edge: 'above' | 'below', group: Track | null): Track[] {
  const rows = layerRows(tracks);
  const moving = dragged.isGroup ? [dragged, ...membersOf(tracks, dragged.id)] : [group ? { ...dragged, group: group.id } : withoutGroup(dragged)];
  const rest = rows.filter((t) => !moving.some((m) => m.id === t.id));
  const row = rest.findIndex((t) => t.id === beside);
  if (row < 0) return [...rest, ...moving];
  let at = edge === 'above' ? row : row + 1;
  // Below a group, but not in it: under the last of its tracks, shown or not.
  if (edge === 'below' && rest[row].isGroup && group?.id !== rest[row].id) at += membersOf(rest, rest[row].id).length;
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

/** Whether `next` shows in another order than `tracks`, or has a track in another group. */
function changesOrder(tracks: readonly Track[], next: readonly Track[]): boolean {
  const key = (list: readonly Track[]) => layerRows(list).map((t) => [t.id, groupOf(list, t)?.id ?? null]);
  return JSON.stringify(key(tracks)) !== JSON.stringify(key(next));
}

/** The song after a drop (`trackDrop`). Each track keeps the color it had. */
export function dropTrack(song: Song, trackId: string, drop: TrackDrop, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track) return song;
  if (drop.kind === 'join') return touched({ ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, group: drop.group.id } : t)) }, now);
  const tracks = keepColors(song.tracks);
  return touched({ ...song, tracks: placed(tracks, tracks.find((t) => t.id === trackId)!, drop.beside, drop.edge, drop.group) }, now);
}

/** The track a Move up (-1) or Move down (1) passes: the next one in the same group, or the next group or track in none. Null at either end. */
function neighbor(tracks: readonly Track[], track: Track, by: -1 | 1): Track | null {
  const own = groupOf(tracks, track);
  const among = own ? membersOf(tracks, own.id) : layerRows(tracks).filter((t) => !groupOf(tracks, t));
  return among[among.findIndex((t) => t.id === track.id) + by] ?? null;
}

/** Whether Move up or Move down does anything: a track stays in its group, and dragging takes it out. */
export function canMoveTrack(tracks: readonly Track[], track: Track, by: -1 | 1): boolean {
  return !!neighbor(tracks, track, by);
}

/** Move up or Move down: a track past the next one in its group, or a track or group past the next one. */
export function moveTrack(song: Song, trackId: string, by: -1 | 1, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  const next = track && neighbor(song.tracks, track, by);
  if (!next) return song;
  return dropTrack(song, trackId, { kind: 'place', beside: next.id, edge: by < 0 ? 'above' : 'below', group: groupOf(song.tracks, track), from: null }, now);
}

/**
 * A copy of a track right under it, or of a group with its tracks under that group: the same clips, sound and
 * lines, with ids of its own, in a color of its own. The recordings aren't copied, both play the same takes.
 * `id` is the copy's, null when there's no such track.
 */
export function duplicateTrack(given: Song, trackId: string, newId: () => string, now: Date): { song: Song; id: string | null } {
  const song = { ...given, tracks: keepColors(given.tracks) };
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track) return { song: given, id: null };
  const from = track.isGroup ? [track, ...membersOf(song.tracks, track.id)] : [track];
  const ids = new Map(from.map((t) => [t.id, newId()]));
  const names = song.tracks.map((t) => t.name);
  const copies = from.map((t) => {
    const name = copyName(t.name, names);
    names.push(name);
    return copyOf(t, name, ids, newId);
  });
  const rows = layerRows(song.tracks);
  const at = rows.findIndex((t) => t.id === from.at(-1)!.id) + 1;
  const tracks = keepColors([...rows.slice(0, at), ...copies, ...rows.slice(at)]);
  return { song: touched({ ...song, tracks }, now), id: ids.get(trackId)! };
}

/** `track` as a new track: what's told apart by an id (clips, kept recordings, plugins) gets one of its own, and what it says of a track copied with it (`ids`) means that copy. */
function copyOf(track: Track, name: string, ids: ReadonlyMap<string, string>, newId: () => string): Track {
  const pluginIds = new Map((track.plugins ?? []).map((p) => [p.id, newId()]));
  const own = (clips: readonly Clip[]) => clips.map((c) => ({ ...c, id: newId() }));
  const instrument = <T extends { instrument?: TrackPlugin }>(part: T): T => (part.instrument ? { ...part, instrument: { ...part.instrument, id: newId() } } : part);
  const { color: _its, ...rest } = track;
  return {
    ...rest,
    id: ids.get(track.id)!,
    name,
    clips: own(track.clips),
    ...(track.lanes ? { lanes: own(track.lanes) } : {}),
    ...(track.plugins ? { plugins: track.plugins.map((p) => ({ ...p, id: pluginIds.get(p.id)! })) } : {}),
    ...(track.effectOrder ? { effectOrder: track.effectOrder.map((key) => (key.startsWith('plugin:') && pluginIds.has(key.slice(7)) ? `plugin:${pluginIds.get(key.slice(7))}` : key)) } : {}),
    ...(track.notes ? { notes: instrument(track.notes) } : {}),
    ...(track.drums ? { drums: instrument(track.drums) } : {}),
    ...(track.duck ? { duck: { ...track.duck, under: ids.get(track.duck.under) ?? track.duck.under } } : {}),
    ...(track.group ? { group: ids.get(track.group) ?? track.group } : {}),
  };
}

/**
 * Which of the palette's colors each track has, by its id: its own (`Track.color`), or by its place in the song
 * until the order is first changed. A place whose color is another track's own takes the next free one. The New
 * track row's (null) is the one after every track's.
 */
export function trackColorIndexes(tracks: readonly Pick<Track, 'id' | 'color'>[]): Map<string | null, number> {
  const taken = new Set(tracks.flatMap((t) => (t.color === undefined ? [] : [t.color])));
  const out = new Map<string | null, number>();
  const free = (from: number) => {
    let i = from;
    while (taken.has(i)) i++;
    taken.add(i);
    return i;
  };
  tracks.forEach((t, i) => out.set(t.id, t.color ?? free(i)));
  out.set(null, free(tracks.length));
  return out;
}

/** The tracks with the color each shows in now as its own, so another order leaves every color where it was. */
function keepColors(tracks: readonly Track[]): Track[] {
  const colors = trackColorIndexes(tracks);
  return tracks.map((t) => (t.color === undefined ? { ...t, color: colors.get(t.id)! } : t));
}
