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

/** Where a card sits among others, in points. */
export interface PlacedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where a card lifted from `from` and dragged by `dx`, `dy` lands among cards laid out in rows (`boxes`, in
 * order): the place of the card its own middle is over, or nearest to.
 */
export function nearestPlace(boxes: readonly PlacedBox[], from: number, dx: number, dy: number): number {
  const me = boxes[from];
  if (!me) return from;
  const x = me.x + me.w / 2 + dx;
  const y = me.y + me.h / 2 + dy;
  // How far a point is outside a box, so a big card is as easy to land on as a small one.
  const away = (b: PlacedBox) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
  let best = from;
  boxes.forEach((b, i) => {
    if (away(b) < away(boxes[best])) best = i;
  });
  return best;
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

/** The least an effect's card is wide for its name to fit on it unbroken, and the least it's wide where there are three or more across. */
const CARD_LEAST = 165;
const CARD_ROOMY = 200;

/** How many effect cards a phone's grid `width` wide shows side by side, `gap` apart, with the text drawn at `scale`: two, more in a wide panel, or one where a name wouldn't fit on half of it. */
export function cardsAcross(width: number, gap: number, scale: number): number {
  const fit = (least: number) => Math.floor((width + gap) / (least * scale + gap));
  return Math.max(1, Math.min(2, fit(CARD_LEAST)), fit(CARD_ROOMY));
}

/**
 * How many columns each of `count` cards takes in rows of `across`, with the one at `open` (or -1) two wide. A card that
 * would leave a hole at the end of its row, because the open one doesn't fit there, takes the rest of the row.
 */
export function cardSpans(count: number, open: number, across: number): number[] {
  const spans: number[] = [];
  let used = 0;
  for (let i = 0; i < count; i += 1) {
    const span = i === open ? Math.min(2, across) : 1;
    if (used + span > across) {
      if (used < across) spans[i - 1]! += across - used;
      used = 0;
    }
    spans.push(span);
    used += span;
    if (used === across) used = 0;
  }
  return spans;
}
