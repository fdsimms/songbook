import { newId } from './id';
import type { Song, WorkItem } from './types';

/**
 * A song's "To work on" list: what went wrong when it was last played ("rushed the second chorus"),
 * jotted down afterwards and shown at the top of the performance view and in Lyrics until it's checked
 * off as fixed. Fixed items stay with the day they were fixed, so the list is also a record of practice.
 */

function withItems(song: Song, items: WorkItem[], now: Date): Song {
  const { workOn: _old, ...rest } = song;
  return { ...rest, ...(items.length > 0 ? { workOn: items } : {}), updatedAt: now.toISOString() };
}

/** Adds one, trimmed; nothing to add (only spaces) leaves the song as it is. */
export function addWorkItem(song: Song, text: string, now: Date): Song {
  const t = text.trim();
  if (!t) return song;
  return withItems(song, [...(song.workOn ?? []), { id: newId(now), text: t, addedAt: now.toISOString() }], now);
}

/** Checks one off as fixed, or (`fixed` false) puts it back on the list. */
export function setWorkItemFixed(song: Song, id: string, fixed: boolean, now: Date): Song {
  const items = song.workOn ?? [];
  const item = items.find((x) => x.id === id);
  if (!item || !!item.fixedAt === fixed) return song;
  return withItems(
    song,
    items.map((x) => {
      if (x.id !== id) return x;
      const { fixedAt: _f, ...open } = x;
      return fixed ? { ...open, fixedAt: now.toISOString() } : open;
    }),
    now,
  );
}

export function removeWorkItem(song: Song, id: string, now: Date): Song {
  const items = song.workOn ?? [];
  if (!items.some((x) => x.id === id)) return song;
  return withItems(
    song,
    items.filter((x) => x.id !== id),
    now,
  );
}

/** Newest first by `key`; of two with the same time, the one added later (further down the list) first. */
function newestFirst(items: WorkItem[], key: (x: WorkItem) => string): WorkItem[] {
  return [...items].reverse().sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0));
}

/** What's still to work on, newest first. */
export function openWorkItems(song: Song): WorkItem[] {
  return newestFirst((song.workOn ?? []).filter((x) => !x.fixedAt), (x) => x.addedAt);
}

/** What's been fixed, most recently fixed first. */
export function fixedWorkItems(song: Song): WorkItem[] {
  return newestFirst((song.workOn ?? []).filter((x) => x.fixedAt), (x) => x.fixedAt!);
}
