/**
 * Where a sideways swipe on the Drums grid goes. The grid shows one page (two beats on a phone, the
 * whole bar where it fits) of one bar, so a swipe moves one page, and past a bar's last page goes to
 * the next bar's first (and back from a bar's first page to the previous bar's last).
 */
export interface DrumSpot {
  bar: number;
  page: number;
}

/** The spot one swipe away from `from`, or null at the first page of the first bar or the last page of the last bar. */
export function swipeTarget(from: DrumSpot, pagesPerBar: number, bars: number, direction: 'next' | 'previous'): DrumSpot | null {
  const at = from.bar * pagesPerBar + from.page + (direction === 'next' ? 1 : -1);
  if (at < 0 || at >= bars * pagesPerBar) return null;
  return { bar: Math.floor(at / pagesPerBar), page: at % pagesPerBar };
}
