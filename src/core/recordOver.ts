import { loopSegments, songSegments, type Loop, type Segment } from './loop';
import { punchSegments } from './punch';
import type { ScheduledClip } from './timeline';

/**
 * What plays while a layer records. The recording replaces what its track has from where it starts
 * (src/core/comp.ts `landRecording`), so that part of the track is silent while it's made, as a punch's
 * stretch is (src/core/punch.ts `punchSegments`). `trackId` is null for a recording onto a new track.
 */
export function layerSegments(schedule: readonly ScheduledClip[], trackId: string | null, from: number): Segment[] {
  return trackId ? punchSegments(schedule, trackId, { start: from, end: Infinity }) : songSegments(schedule);
}

/** `layerSegments` for recording over a loop: the track is heard up to the loop, during the count-in, and in none of the passes. */
export function loopLayerSegments(schedule: readonly ScheduledClip[], trackId: string | null, loop: Loop): Segment[] {
  const segments = loopSegments(schedule, loop);
  if (!trackId) return segments;
  return segments.filter((s) => schedule[s.clip].trackId !== trackId || s.at + s.length <= loop.start + 1e-9);
}
