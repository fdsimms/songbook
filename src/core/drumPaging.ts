/**
 * Where a sideways swipe on the Drums grid (src/ui/song/BeatGrid.tsx) goes. The grid shows one page (two beats on a phone, the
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

/** The room the Drums grid has: how wide it is, its names' column, what a mute and a solo add to that (0 where rows never have them), and the steps in each of the bar's groups. */
export interface GridRoom {
  width: number;
  name: number;
  toggles: number;
  groups: readonly number[];
}

/** Between two steps, and between two groups of them. */
export const STEP_GAP = 3;
export const GROUP_GAP = 8;
/** The narrowest a step is drawn before the grid goes to half a bar at a time, and the same with a mute and a solo in the row too. */
const MIN_STEP = 20;
const MIN_STEP_TOGGLES = 17;
/** The narrowest a step is ever drawn. */
const MIN_PAGED_STEP = 10;
/** Groups on one page when the whole bar doesn't fit. */
const PAGE_GROUPS = 2;

/** How wide each of these groups' steps is in `width`. */
function stepWidth(width: number, groups: readonly number[]): number {
  const steps = groups.reduce((a, b) => a + b, 0);
  return (width - (groups.length - 1) * GROUP_GAP - (steps - groups.length) * STEP_GAP) / steps;
}

/** How the grid is laid out: the whole bar where its steps stay wide enough, with a mute and a solo beside each name where they fit too, and otherwise two groups at a time. */
export function gridFit(room: GridRoom): { labelW: number; toggles: boolean; pageGroups: number; pages: number } {
  const groups = room.groups.length;
  const toggles = room.toggles > 0 && stepWidth(room.width - room.name - room.toggles, room.groups) >= MIN_STEP_TOGGLES;
  const whole = toggles || stepWidth(room.width - room.name, room.groups) >= MIN_STEP;
  const pageGroups = whole ? groups : Math.min(groups, PAGE_GROUPS);
  return { labelW: room.name + (toggles ? room.toggles : 0), toggles, pageGroups, pages: Math.ceil(groups / pageGroups) };
}

/** One page of it: the groups it shows (`last` past the end), its first step, how many it has and how wide each is. */
export function gridPage(room: GridRoom, page: number): { page: number; first: number; last: number; from: number; shown: number; cellW: number } {
  const { labelW, pageGroups, pages } = gridFit(room);
  const at = Math.min(Math.max(0, page), pages - 1);
  const first = at * pageGroups;
  const last = Math.min(room.groups.length, first + pageGroups);
  const here = room.groups.slice(first, last);
  const from = room.groups.slice(0, first).reduce((a, b) => a + b, 0);
  return { page: at, first, last, from, shown: here.reduce((a, b) => a + b, 0), cellW: Math.max(MIN_PAGED_STEP, stepWidth(room.width - labelW, here)) };
}

/** The page the step `step` is on. */
export function pageOfStep(room: GridRoom, step: number): number {
  let end = 0;
  const group = room.groups.findIndex((g) => step < (end += g));
  return Math.floor((group < 0 ? 0 : group) / gridFit(room).pageGroups);
}
