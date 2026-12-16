import { newId } from './id';
import type { Song, Track } from './types';

/**
 * Group tracks: several tracks playing through one more track, the group, so its volume, effects,
 * plugins and send act on all of them as one sound (one compressor on every vocal). A group is a
 * `Track` with `isGroup` and no clips, so everything a track has for the mix (volume and its line, pan,
 * mute and solo, effects, plugins, the song reverb, ducking, a meter, mix versions) is a group's too.
 * A track's `group` names the group it plays through. Groups aren't put inside groups, and a reference
 * (someone else's recording) isn't put in one.
 *
 * The engine only wires each track's chain into its group's (`MixEntry.into`, src/core/timeline.ts
 * `mixOf`); who is in which group, how mute and solo pass through one (src/core/volume.ts
 * `trackGain`) and the order the rows show in (`layerRows`) are decided here.
 */

const touched = (song: Song, now: Date): Song => ({ ...song, updatedAt: now.toISOString() });

/** Whether a track can be put in a group: not a group itself, and not a reference. */
export function canJoinGroup(track: Pick<Track, 'isGroup' | 'reference'>): boolean {
  return !track.isGroup && !track.reference;
}

/** The song's groups, in the song's order. */
export function groupsOf(tracks: readonly Track[]): Track[] {
  return tracks.filter((t) => t.isGroup);
}

/**
 * The group `track` plays through, or null: none when it names none, names a group that's gone (deleted
 * on another device), or can't be in a group at all.
 */
export function groupOf(tracks: readonly Track[], track: Pick<Track, 'group' | 'isGroup' | 'reference'>): Track | null {
  if (!track.group || !canJoinGroup(track)) return null;
  return tracks.find((t) => t.id === track.group && t.isGroup) ?? null;
}

/** The tracks that play through group `groupId`, in the song's order. */
export function membersOf(tracks: readonly Track[], groupId: string): Track[] {
  return tracks.filter((t) => groupOf(tracks, t)?.id === groupId);
}

/** The track without a group. */
export function withoutGroup(track: Track): Track {
  if (track.group === undefined) return track;
  const { group: _, ...rest } = track;
  return rest;
}

/** "Group 1", "Group 2"... one past the highest number already used. */
export function nextGroupName(tracks: readonly Pick<Track, 'name' | 'isGroup'>[]): string {
  let highest = tracks.filter((t) => t.isGroup).length;
  for (const t of tracks) {
    const m = /^Group (\d+)$/.exec(t.name);
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return `Group ${highest + 1}`;
}

/** A new, empty group. */
export function newGroup(tracks: readonly Pick<Track, 'name' | 'isGroup'>[], now: Date): Track {
  return { id: newId(now), name: nextGroupName(tracks), volume: 1, pan: 0, muted: false, solo: false, clips: [], isGroup: true };
}

/**
 * Puts `trackId` in group `groupId`, or in none when `groupId` is null. Unchanged when the track can't
 * be in a group or `groupId` isn't one of the song's groups.
 */
export function setGroup(song: Song, trackId: string, groupId: string | null, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track || !canJoinGroup(track)) return song;
  if (groupId !== null && !song.tracks.some((t) => t.id === groupId && t.isGroup)) return song;
  if ((track.group ?? null) === groupId) return song;
  return touched({ ...song, tracks: song.tracks.map((t) => (t.id !== trackId ? t : groupId === null ? withoutGroup(t) : { ...t, group: groupId })) }, now);
}

/**
 * Adds a new group at the end of the song, with `trackId` in it when given (and able to be). The group
 * is returned too, so the screen can open it.
 */
export function addGroup(song: Song, trackId: string | null, now: Date): { song: Song; group: Track } {
  const group = newGroup(song.tracks, now);
  const added = touched({ ...song, tracks: [...song.tracks, group] }, now);
  return { song: trackId ? setGroup(added, trackId, group.id, now) : added, group };
}

/**
 * The tracks in the order Layers shows them: each group where its first track is, with its tracks
 * right under it, and every other track where it is in the song. A group with no tracks stays where
 * it is in the song.
 */
export function layerRows(tracks: readonly Track[]): Track[] {
  const out: Track[] = [];
  const placed = new Set<string>();
  const place = (t: Track) => {
    if (placed.has(t.id)) return;
    placed.add(t.id);
    out.push(t);
  };
  for (const t of tracks) {
    if (placed.has(t.id)) continue;
    const group = groupOf(tracks, t) ?? (t.isGroup ? t : null);
    if (!group) {
      place(t);
      continue;
    }
    place(group);
    for (const m of membersOf(tracks, group.id)) place(m);
  }
  return out;
}

/**
 * How far each track has to start early for the delay plugins add (src/core/plugins.ts `withLatency`):
 * its own plugins' delay and its group's, since it plays through both. `into` is the group each plays
 * through (`MixEntry.into`); `latency` is each chain's own, as the engine measures it.
 */
export function groupLatency(mix: readonly { trackId: string; into?: string }[], latency: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of mix) {
    const total = (latency[m.trackId] ?? 0) + (m.into ? (latency[m.into] ?? 0) : 0);
    if (total > 0) out[m.trackId] = total;
  }
  return out;
}

/** Whether there's anything for Group tracks to do: two tracks that can be in a group. */
export function canGroupTracks(tracks: readonly Pick<Track, 'isGroup' | 'reference'>[]): boolean {
  return tracks.filter(canJoinGroup).length >= 2;
}

/**
 * A new group with these tracks in it, in one change (Group tracks on Layers), named `name` or the next
 * "Group N" when that's blank. A track that's in another group moves. Unchanged when none of them can
 * be in a group (deleted meanwhile), so no empty group is left behind.
 */
export function groupTracks(song: Song, trackIds: readonly string[], name: string, now: Date): Song {
  if (!song.tracks.some((t) => trackIds.includes(t.id) && canJoinGroup(t))) return song;
  const made = newGroup(song.tracks, now);
  const group = { ...made, name: name.trim() || made.name };
  const added = touched({ ...song, tracks: [...song.tracks, group] }, now);
  return trackIds.reduce((s, id) => setGroup(s, id, group.id, now), added);
}

/**
 * Where a track dragged in Layers ends up when it's let go over row `overId` (a track's id, or null for
 * the New track row): into that group when the row is a group or one of its tracks, out of its own
 * group when the row is a track that isn't in one (or New track), and nothing when that wouldn't
 * change anything. The row decides, never the song's order, so what the drag shows and what the drop
 * does can't disagree.
 */
export type GroupDrop = { kind: 'join'; group: Track } | { kind: 'leave'; from: Track };

export function groupDrop(tracks: readonly Track[], draggedId: string, overId: string | null): GroupDrop | null {
  const dragged = tracks.find((t) => t.id === draggedId);
  if (!dragged || !canJoinGroup(dragged) || overId === draggedId) return null;
  const own = groupOf(tracks, dragged);
  const over = overId === null ? undefined : tracks.find((t) => t.id === overId);
  const target = over ? (over.isGroup ? over : groupOf(tracks, over)) : null;
  if (target) return target.id === own?.id ? null : { kind: 'join', group: target };
  return own ? { kind: 'leave', from: own } : null;
}

/** A stretch of the timeline where a group has sound, and which of its tracks have it. */
export interface GroupSpan {
  start: number;
  end: number;
  /** Ids of the tracks with a clip in the stretch, in the group's order. */
  members: string[];
}

/**
 * Where the tracks in group `groupId` have clips, as one stretch for each run of clips that overlap or
 * touch: the group's lane in Layers draws a block over each, since it has no clips of its own.
 */
export function groupSpans(tracks: readonly Track[], groupId: string): GroupSpan[] {
  const clips = membersOf(tracks, groupId).flatMap((t) => t.clips.map((c) => ({ start: c.start, end: c.start + c.length, track: t.id })));
  clips.sort((a, b) => a.start - b.start);
  const spans: GroupSpan[] = [];
  for (const c of clips) {
    const last = spans[spans.length - 1];
    if (last && c.start <= last.end) {
      last.end = Math.max(last.end, c.end);
      if (!last.members.includes(c.track)) last.members.push(c.track);
    } else spans.push({ start: c.start, end: c.end, members: [c.track] });
  }
  const order = membersOf(tracks, groupId).map((t) => t.id);
  for (const s of spans) s.members.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return spans;
}
