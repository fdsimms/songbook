import type { SongSummary } from './types';

/**
 * Songs in an order of someone's choosing, by id: a setlist (src/core/setlist.ts) and an album's track
 * list (src/core/album.ts) both keep one, and share how it's moved, shown and merged.
 */

/** `ids` with the one at `from` moved to `to` (both positions in the list as it is), or `ids` itself when either is out of range. */
export function moveItem(ids: readonly string[], from: number, to: number): readonly string[] {
  if (from < 0 || from >= ids.length || to < 0 || to >= ids.length || from === to) return ids;
  const out = [...ids];
  const [id] = out.splice(from, 1);
  out.splice(to, 0, id);
  return out;
}

/**
 * Where a row lifted from `from` and dragged `dy` points lands in a list whose rows are `heights` tall,
 * top to bottom: past every other row whose middle its own middle has crossed.
 */
export function dropIndex(heights: readonly number[], from: number, dy: number): number {
  if (from < 0 || from >= heights.length) return from;
  let top = 0;
  const middles = heights.map((h) => {
    const m = top + h / 2;
    top += h;
    return m;
  });
  const at = middles[from] + dy;
  return middles.filter((m, i) => i !== from && m < at).length;
}

/** The songs still there, in order, each with its position in `ids`. A song deleted since is skipped. */
export function liveSongs(ids: readonly string[], songs: readonly SongSummary[]): { index: number; song: SongSummary }[] {
  const byId = new Map(songs.map((s) => [s.id, s]));
  return ids.flatMap((id, index) => {
    const song = byId.get(id);
    return song ? [{ index, song }] : [];
  });
}

function counts(ids: readonly string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
}

/**
 * Two devices' changes to an order since `base`: ours, with the songs the other added since put at
 * the end and the ones it removed taken out. A song can be in it more than once (a setlist that plays
 * it twice); each removal takes out one copy, and a song both sides added is added once.
 */
export function mergeOrder(base: readonly string[], ours: readonly string[], theirs: readonly string[]): string[] {
  const was = counts(base);
  const theirCount = counts(theirs);
  const ourCount = counts(ours);
  const ids: string[] = [];
  const kept = new Map<string, number>();
  for (const id of ours) {
    // Each removal on their side takes out one copy, from the end.
    const removed = Math.max(0, (was.get(id) ?? 0) - (theirCount.get(id) ?? 0));
    const total = ourCount.get(id) ?? 0;
    const n = (kept.get(id) ?? 0) + 1;
    if (n > total - removed) continue;
    kept.set(id, n);
    ids.push(id);
  }
  const added = new Map<string, number>();
  for (const id of theirs) {
    const extra = (theirCount.get(id) ?? 0) - (was.get(id) ?? 0);
    const n = (added.get(id) ?? 0) + 1;
    if (extra > 0 && n <= extra) {
      added.set(id, n);
      // Ours may have added the same song too; once is enough.
      if ((ourCount.get(id) ?? 0) - (was.get(id) ?? 0) < n) ids.push(id);
    }
  }
  return ids;
}
