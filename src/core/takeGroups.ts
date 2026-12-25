/**
 * The Takes tab's list, grouped by the track each recording is on: a header per track, the takes under
 * it, one group at the top for recordings that aren't on any track, and one at the bottom for references. Pure: the
 * screen only draws it.
 *
 * Which takes belong to a track is `lanesOf` (src/core/comp.ts) plus the takes its clips play: the
 * recordings it plays, the ones recorded over (kept as its lanes) and every pass of a loop recording.
 * A stretched clip (src/core/stretch.ts) plays the recording it was stretched from, as far as this list goes.
 * A take appears in one group only, so picking, painting and opening a row (all by take id) never meet
 * the same take twice: the first track in song order that plays it, otherwise the first that has it as a lane.
 */

import { lanesOf, recordOver } from './comp';
import { ownTakes } from './cover';
import { recordingIds } from './stretchedTakes';
import { MIN_CLIP, scheduleOf } from './timeline';
import type { Clip, Song, Take, Track } from './types';

/** The id of the group for recordings that aren't on any track. */
export const LOOSE_GROUP = 'loose';

/** The id of the group for references: someone else's recordings (`Take.reference`). */
export const REFERENCE_GROUP = 'reference';

/** How many of a group's older takes show besides the ones that play, until "Show more" is tapped. */
export const RECENT_SHOWN = 3;

/** A song with this many takes or fewer shows every group open at first: collapsing a short list only hides it. */
export const SMALL_SONG = 12;

/** The search box shows from this many takes. */
export const SEARCH_FROM = 8;

export interface TakeGroup {
  /** The track's id, `LOOSE_GROUP` or `REFERENCE_GROUP`. */
  id: string;
  /** Where the track is in `song.tracks` (which gives its color), or -1 for a group that isn't a track. */
  trackIndex: number;
  name: string;
  /** In the order the takes were given (the tab lists newest first). */
  takes: Take[];
  /** The ids of the takes in `takes` that a clip on the track plays, or for a reference a clip on any track. Empty for `LOOSE_GROUP`. */
  playing: string[];
}

/** The takes of a song grouped by track: recordings on no track first, then each track in song order, then the references. Empty groups are left out. */
export function groupTakes(song: Pick<Song, 'takes' | 'tracks'>, takes: readonly Take[]): TakeGroup[] {
  const tracks = song.tracks.map((track, index) => ({ track, index })).filter(({ track }) => !track.reference);
  const recording = recordingIds(song.takes);
  const owner = new Map<string, number>();
  const hold = (takeId: string, index: number) => void (owner.has(recording(takeId)) || owner.set(recording(takeId), index));
  for (const { track, index } of tracks) for (const c of track.clips) hold(c.takeId, index);
  for (const { track, index } of tracks) for (const l of lanesOf(song, track)) hold(l.takeId, index);

  const own = takes.filter((t) => !t.reference);
  const loose = own.filter((t) => !owner.has(t.id));
  const groups: TakeGroup[] = [];
  if (loose.length > 0) groups.push({ id: LOOSE_GROUP, trackIndex: -1, name: 'Not on a track', takes: loose, playing: [] });
  for (const { track, index } of tracks) {
    const mine = own.filter((t) => owner.get(t.id) === index);
    if (mine.length === 0) continue;
    const plays = new Set(track.clips.map((c) => recording(c.takeId)));
    groups.push({ id: track.id, trackIndex: index, name: track.name, takes: mine, playing: mine.filter((t) => plays.has(t.id)).map((t) => t.id) });
  }
  const references = takes.filter((t) => t.reference);
  if (references.length > 0) {
    const plays = new Set(song.tracks.flatMap((t) => t.clips.map((c) => c.takeId)));
    groups.push({ id: REFERENCE_GROUP, trackIndex: -1, name: 'Reference', takes: references, playing: references.filter((t) => plays.has(t.id)).map((t) => t.id) });
  }
  return groups;
}

/**
 * The takes drawn in their track's full color, by id: the ones a clip plays, and the one recorded last, which is the one
 * just made. The rest are pale.
 */
export function brightTakes(song: Pick<Song, 'takes' | 'tracks'>): Set<string> {
  const recording = recordingIds(song.takes);
  const bright = new Set(song.tracks.flatMap((t) => t.clips.map((c) => recording(c.takeId))));
  const own = ownTakes(song);
  if (own.length > 0) bright.add(newest(own).id);
  return bright;
}

/**
 * The id of the take recorded last, or null when there is nothing to tell it from: with one take it is trivially the
 * latest. Among takes recorded at the same moment (the passes of a loop recording) the one later in the list wins.
 */
export function latestTakeId(takes: readonly Pick<Take, 'id' | 'recordedAt'>[]): string | null {
  if (takes.length < 2) return null;
  return newest(takes).id;
}

function newest<T extends Pick<Take, 'recordedAt'>>(takes: readonly T[]): T {
  let latest = takes[0];
  for (const t of takes) if (t.recordedAt >= latest.recordedAt) latest = t;
  return latest;
}

/**
 * What the main Play plays when no track has a clip (every recording is under "Not on a track"): the
 * song's latest own take, so Play isn't an empty song that ends after a fraction of a second. Null once a
 * track has something to play, or when there are no takes. Ties go as `latestTakeId`'s do.
 */
export function takeForEmptySong(song: Song): Take | null {
  if (scheduleOf(song).length > 0) return null;
  const own = ownTakes(song);
  return own.length === 0 ? null : newest(own);
}

/** What a group's header says under its name. Absent when there's nothing to say (a track whose recordings are all kept for comping). */
export function groupNote(group: TakeGroup): string | null {
  if (group.id === LOOSE_GROUP) return "Recordings you haven't put on a track";
  if (group.id === REFERENCE_GROUP) return 'Stays out of Share mix';
  if (group.playing.length === 0) return null;
  if (group.playing.length === 1) return `Plays ${group.takes.find((t) => t.id === group.playing[0])?.name ?? 'a take'}`;
  return `Plays ${group.playing.length} takes`;
}

/**
 * The takes of a group to list, and how many are left out. The ones that play always show, then the newest
 * few of the rest; `all` shows every one. Hiding a single take would only cost a tap to save a row, so it shows.
 */
export function shownTakes(group: TakeGroup, all: boolean): { shown: Take[]; hidden: number } {
  const others = group.takes.filter((t) => !group.playing.includes(t.id));
  if (all || others.length <= RECENT_SHOWN + 1) return { shown: group.takes, hidden: 0 };
  const keep = new Set([...group.playing, ...others.slice(0, RECENT_SHOWN).map((t) => t.id)]);
  const shown = group.takes.filter((t) => keep.has(t.id));
  return { shown, hidden: group.takes.length - shown.length };
}

/** Whether a take's name or note has what was typed, ignoring case. A blank search matches every take. */
export function takeMatches(take: Pick<Take, 'name' | 'note'>, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === '' || take.name.toLowerCase().includes(q) || take.note.toLowerCase().includes(q);
}

/**
 * Whether a group shows open. What the person chose for it wins; otherwise a short list is open and a long one
 * has only the recordings on no track open, since those are what's waiting to be put somewhere, and the references,
 * which are last and few.
 */
export function isGroupOpen(groups: readonly TakeGroup[], id: string, chosen: Readonly<Record<string, boolean>> | undefined): boolean {
  const saved = chosen?.[id];
  if (saved !== undefined) return saved;
  const total = groups.reduce((n, g) => n + g.takes.length, 0);
  return total <= SMALL_SONG || id === LOOSE_GROUP || id === REFERENCE_GROUP;
}

/**
 * `Settings.takeGroups` after a group, or every group (`ids` several), is opened or closed in a song. Only the
 * song's groups that still exist are kept, so a deleted track doesn't leave its choice behind.
 */
export function chooseGroups(
  all: Readonly<Record<string, Record<string, boolean>>>,
  songId: string,
  live: readonly string[],
  ids: readonly string[],
  open: boolean,
): Record<string, Record<string, boolean>> {
  const next: Record<string, boolean> = {};
  for (const id of live) {
    const was = all[songId]?.[id];
    if (was !== undefined) next[id] = was;
  }
  for (const id of ids) if (live.includes(id)) next[id] = open;
  return { ...all, [songId]: next };
}

/** Reads `Settings.takeGroups` from a saved file. */
export function parseTakeGroups(raw: unknown): Record<string, Record<string, boolean>> {
  const out: Record<string, Record<string, boolean>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [songId, groups] of Object.entries(raw as Record<string, unknown>)) {
    if (!groups || typeof groups !== 'object' || Array.isArray(groups)) continue;
    const clean: Record<string, boolean> = {};
    for (const [id, open] of Object.entries(groups as Record<string, unknown>)) if (typeof open === 'boolean') clean[id] = open;
    if (Object.keys(clean).length > 0) out[songId] = clean;
  }
  return out;
}

/** A take on one track, as the track's panel lists it. */
export interface TrackTake {
  take: Take;
  /** A clip on the track plays it. */
  playing: boolean;
  /** The lane (`Lane.key`, src/core/comp.ts) that puts it on the track, or null when it only plays as a clip and isn't kept as one. */
  laneKey: string | null;
}

/**
 * Every take on a track, newest first: the ones its clips play, the ones recorded over and every pass of a
 * loop recording. Unlike `groupTakes` it lists a take on each track that has it.
 */
export function takesOnTrack(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips' | 'lanes'>): TrackTake[] {
  const byId = new Map(song.takes.map((t) => [t.id, t]));
  const lanes = lanesOf(song, track);
  const recording = recordingIds(song.takes);
  const plays = new Set(track.clips.map((c) => recording(c.takeId)));
  const ids = new Set([...plays, ...lanes.map((l) => recording(l.takeId))]);
  const out: TrackTake[] = [];
  for (const id of ids) {
    const take = byId.get(id);
    if (!take || take.reference || take.made) continue;
    out.push({ take, playing: plays.has(id), laneKey: lanes.find((l) => l.takeId === id)?.key ?? null });
  }
  return out.sort((a, b) => (a.take.recordedAt < b.take.recordedAt ? 1 : a.take.recordedAt > b.take.recordedAt ? -1 : (b.take.loop?.pass ?? 0) - (a.take.loop?.pass ?? 0)));
}

/**
 * The song with the track playing a different take, over the stretch the track plays now: that take's
 * recording lined up where it was, held to its own length. What it replaces stays on the track as a take to
 * go back to (`recordOver`). Unchanged when the track already plays only that take, or the lane isn't on it.
 */
export function playTakeOnTrack(song: Song, trackId: string, laneKey: string, newId: () => string, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  const lane = track ? lanesOf(song, track).find((l) => l.key === laneKey) : undefined;
  if (!track || !lane) return song;
  if (track.clips.length > 0 && track.clips.every((c) => c.takeId === lane.takeId)) return song;
  let start = lane.start;
  let stop = lane.start + lane.length;
  if (track.clips.length > 0) {
    const from = Math.max(Math.min(...track.clips.map((c) => c.start)), lane.start);
    const to = Math.min(Math.max(...track.clips.map((c) => c.start + c.length)), lane.start + lane.length);
    // A take that doesn't reach where the track plays goes where it was recorded.
    if (to - from >= MIN_CLIP) {
      start = from;
      stop = to;
    }
  }
  const playing: Clip = { id: newId(), takeId: lane.takeId, start, offset: lane.offset + (start - lane.start), length: stop - start };
  const whole = { takeId: lane.takeId, start: lane.start, offset: lane.offset, length: lane.length };
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? recordOver(song, t, playing, whole, newId) : t)), updatedAt: now.toISOString() };
}
