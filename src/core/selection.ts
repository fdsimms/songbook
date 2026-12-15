/**
 * Picking several rows at once, as the Takes list does: swipe a row to start, tap rows to add or remove
 * them, or drag a finger down the column of dots to paint a run. Pure geometry and set arithmetic, so
 * the gesture's decisions are tested without a gesture.
 *
 * Every coordinate is window-space (a touch's `pageY`, a view's `measureInWindow`), the one space
 * both already agree on, so there are no scroll offsets to reconcile.
 */

/** A row's measured band on screen. */
export interface RowBand {
  id: string;
  top: number;
  /** Exclusive. */
  bottom: number;
}

/** Width of the strip along the list's trailing edge where a touch paints instead of scrolling. */
export const PAINT_GUTTER = 64;

/** How far past a band a touch still counts as that row, so the dividers between rows aren't gaps. */
export const BAND_SLOP = 6;

/** Whether a touch `x` points from the list's left edge is in the dot column. An unmeasured list (width 0) is never. */
export function inPaintGutter(x: number, width: number, gutter: number = PAINT_GUTTER): boolean {
  return width > 0 && x <= width && x >= width - gutter;
}

/** The row `y` falls in, or the nearest within `slop`; null past the ends of the list. */
export function rowAtY(bands: readonly RowBand[], y: number, slop: number = BAND_SLOP): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const b of bands) {
    const distance = Math.max(b.top - y, y - b.bottom, 0);
    if (distance === 0) return b.id;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = b.id;
    }
  }
  return bestDistance <= slop ? best : null;
}

/**
 * Every row passed moving from `from` to `to`, in travel order and ending at `to`. Touch moves are
 * sampled, so a quick drag can jump several rows between two events. `bands` are sorted top to bottom.
 * No `from` (or one that has gone) gives just `to`.
 */
export function rowsBetween(bands: readonly RowBand[], from: string | null, to: string): string[] {
  const end = bands.findIndex((b) => b.id === to);
  if (end < 0) return [];
  const start = from === null ? -1 : bands.findIndex((b) => b.id === from);
  if (start < 0) return [bands[end].id];
  if (start === end) return [];
  const step = end > start ? 1 : -1;
  const ids: string[] = [];
  for (let i = start + step; ; i += step) {
    ids.push(bands[i].id);
    if (i === end) break;
  }
  return ids;
}

/** `ids` with `id` added or removed. */
export function withSelected(ids: ReadonlySet<string>, id: string, selected: boolean): Set<string> {
  if (ids.has(id) === selected) return new Set(ids);
  const next = new Set(ids);
  if (selected) next.add(id);
  else next.delete(id);
  return next;
}

/** `ids` flipped for `id`. */
export function toggled(ids: ReadonlySet<string>, id: string): Set<string> {
  return withSelected(ids, id, !ids.has(id));
}

/** What a swipe does on release: whether the finger went far enough (`dx` is negative leftward). */
export function swipeSelects(dx: number, armAt: number): boolean {
  return dx <= -armAt;
}
