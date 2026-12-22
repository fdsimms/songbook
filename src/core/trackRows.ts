/**
 * Where the rows of the Tracks timeline sit, top to bottom: a track's own row is as tall as the pinch left it
 * (src/core/trackHeight.ts), and under it can come rows of a fixed height (its recordings, notes or tab). Scrolling
 * to a track and keeping one under the fingers of a pinch both count those, or they land on another track.
 */
export type TrackRow = {
  /** The row's own height. */
  height: number;
  /** The height of what's shown under it. */
  under: number;
};

/** How far down the rows the one at `index` starts. */
export function rowTop(rows: readonly TrackRow[], index: number): number {
  return rows.slice(0, index).reduce((y, r) => y + r.height + r.under, 0);
}

/** A place in the rows that holds when their height changes: `share` of the way down a row, and `past` it in points. */
export type RowPlace = { index: number; share: number; past: number };

/** The place `y` points down the rows. Above the first row or below the last, it is that far from it. */
export function rowPlace(rows: readonly TrackRow[], y: number): RowPlace {
  let index = 0;
  let top = 0;
  while (index < rows.length - 1 && y >= top + rows[index].height + rows[index].under) {
    top += rows[index].height + rows[index].under;
    index++;
  }
  const height = rows[index]?.height ?? 0;
  const share = height > 0 ? Math.min(1, Math.max(0, (y - top) / height)) : 0;
  return { index, share, past: y - top - share * height };
}

/** How far down the rows a place is, at the heights they have now. */
export function placeTop(rows: readonly TrackRow[], place: RowPlace): number {
  return rowTop(rows, place.index) + place.share * (rows[place.index]?.height ?? 0) + place.past;
}
