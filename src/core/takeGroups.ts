/**
 * The Takes tab's list, grouped by the track each recording is on: a header per track, the takes under
 * it, and one group at the top for recordings that aren't on any track. Pure: the screen only draws it.
 *
 * Which takes belong to a track is `lanesOf` (src/core/comp.ts) plus the takes its clips play: the
 * recordings it plays, the ones recorded over (kept as its lanes) and every pass of a loop recording.
 * A take appears in one group only, so picking, painting and opening a row (all by take id) never meet
 * the same take twice: the first track in song order that plays it, otherwise the first that has it as a lane.
 */

import { lanesOf } from './comp';
import type { Song, Take } from './types';

/** The id of the group for recordings that aren't on any track. */
export const LOOSE_GROUP = 'loose';

/** How many of a group's older takes show besides the ones that play, until "Show more" is tapped. */
export const RECENT_SHOWN = 3;

/** A song with this many takes or fewer shows every group open at first: collapsing a short list only hides it. */
export const SMALL_SONG = 12;

/** The search box shows from this many takes. */
export const SEARCH_FROM = 8;

export interface TakeGroup {
  /** The track's id, or `LOOSE_GROUP`. */
  id: string;
  /** Where the track is in `song.tracks` (which gives its color), or -1 for `LOOSE_GROUP`. */
  trackIndex: number;
  name: string;
  /** In the order the takes were given (the tab lists newest first). */
  takes: Take[];
  /** The ids of the takes in `takes` that a clip on the track plays. Empty for `LOOSE_GROUP`. */
  playing: string[];
}

/** The takes of a song grouped by track: recordings on no track first, then each track in song order. Empty groups are left out. */
export function groupTakes(song: Pick<Song, 'takes' | 'tracks'>, takes: readonly Take[]): TakeGroup[] {
  const tracks = song.tracks.map((track, index) => ({ track, index })).filter(({ track }) => !track.reference);
  const owner = new Map<string, number>();
  for (const { track, index } of tracks) for (const c of track.clips) if (!owner.has(c.takeId)) owner.set(c.takeId, index);
  for (const { track, index } of tracks) for (const l of lanesOf(song, track)) if (!owner.has(l.takeId)) owner.set(l.takeId, index);

  const loose = takes.filter((t) => !owner.has(t.id));
  const groups: TakeGroup[] = [];
  if (loose.length > 0) groups.push({ id: LOOSE_GROUP, trackIndex: -1, name: 'Not on a track', takes: loose, playing: [] });
  for (const { track, index } of tracks) {
    const mine = takes.filter((t) => owner.get(t.id) === index);
    if (mine.length === 0) continue;
    const plays = new Set(track.clips.map((c) => c.takeId));
    groups.push({ id: track.id, trackIndex: index, name: track.name, takes: mine, playing: mine.filter((t) => plays.has(t.id)).map((t) => t.id) });
  }
  return groups;
}

/** What a group's header says under its name. Absent when there's nothing to say (a track whose recordings are all kept for comping). */
export function groupNote(group: TakeGroup): string | null {
  if (group.id === LOOSE_GROUP) return "Recordings you haven't put on a track";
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
 * has only the recordings on no track open, since those are what's waiting to be put somewhere.
 */
export function isGroupOpen(groups: readonly TakeGroup[], id: string, chosen: Readonly<Record<string, boolean>> | undefined): boolean {
  const saved = chosen?.[id];
  if (saved !== undefined) return saved;
  const total = groups.reduce((n, g) => n + g.takes.length, 0);
  return total <= SMALL_SONG || id === LOOSE_GROUP;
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
