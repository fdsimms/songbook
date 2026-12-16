/**
 * How tall the rows on the Tracks timeline are (`Settings.trackHeight`), and the pinch that changes it. A pinch
 * with the fingers more up and down than sideways picks one of three heights; the timeline's own pinch (sideways)
 * zooms. The compact row is as small as the narrow track controls fit (src/ui/song/LayersPane.tsx shows those
 * in it), and the tall row has room for the waveform and the volume and pan controls to be drawn larger.
 */
export type TrackHeight = 'compact' | 'normal' | 'tall';

export const TRACK_HEIGHTS: Record<TrackHeight, number> = { compact: 56, normal: 80, tall: 132 };

const ORDER: TrackHeight[] = ['compact', 'normal', 'tall'];

export function isTrackHeight(value: unknown): value is TrackHeight {
  return value === 'compact' || value === 'normal' || value === 'tall';
}

/** A row's height in points. */
export function trackRowHeight(height: TrackHeight): number {
  return TRACK_HEIGHTS[height];
}

/** Whether two fingers are more up and down than sideways, which is the pinch for height rather than zoom. */
export function pinchIsUpDown(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return Math.abs(a.y - b.y) > Math.abs(a.x - b.x);
}

/** The height a pinch lands on: the step nearest the starting height scaled by how far the fingers have spread from `startGap` to `gap`. */
export function pinchedHeight(start: TrackHeight, startGap: number, gap: number): TrackHeight {
  if (!(startGap > 0) || !(gap > 0)) return start;
  const want = TRACK_HEIGHTS[start] * (gap / startGap);
  return ORDER.reduce((best, h) => (Math.abs(TRACK_HEIGHTS[h] - want) < Math.abs(TRACK_HEIGHTS[best] - want) ? h : best), start);
}
