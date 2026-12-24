import type { Segment } from './loop';

/**
 * Which frames of its recording a segment plays, and when: what the engine's `segmentFrames`
 * (modules/song-audio/ios/SegmentPlayer.swift) works out, step for step, kept here to be tested.
 *
 * Pieces of one clip (a fade cut into ramps, a clip split in two) meet at times that don't fall on a
 * frame. Each piece's length and place used to be cut down to whole frames on their own, so at most
 * joins a frame was silent and one of the recording was skipped: a click. Here both ends of a piece are
 * rounded from its times, so one piece ends on the frame the next starts on, and where the recording's
 * start falls is rounded once from `at - offset`, which every piece of a clip shares, so the recording
 * carries on too.
 */
export interface SegmentFrames {
  /** The first frame of the recording played. */
  first: number;
  count: number;
  /** Frames after the player starts. */
  when: number;
  /** Frames of the segment already gone by when playback starts partway into it. */
  skipped: number;
  /** Frames in the whole segment, which its ramp is spread over. */
  whole: number;
}

/** A time as the nearest frame. Times that should be the same differ by float noise, so the point it rounds at is kept off the half frame, where two of them could go different ways. */
function frameAt(seconds: number, rate: number): number {
  return Math.floor(seconds * rate + 0.500001);
}

/** `available` is how many frames the recording has. Null when none of the segment is played from `startAt` on. */
export function segmentFrames(segment: Pick<Segment, 'at' | 'offset' | 'length'>, startAt: number, rate: number, available: number): SegmentFrames | null {
  const start = frameAt(segment.at - startAt, rate);
  const end = frameAt(segment.at + segment.length - startAt, rate);
  const skipped = Math.max(0, -start);
  const first = start + skipped - frameAt(segment.at - segment.offset - startAt, rate);
  const count = Math.min(end - start - skipped, available - first);
  if (first < 0 || count <= 0) return null;
  return { first, count, when: start + skipped, skipped, whole: end - start };
}
