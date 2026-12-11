import { describe, expect, it } from 'vitest';
import { PUNCH_FADE, cutHole, prerollStart, punchSegments, punchedClip } from '../../src/core/punch';
import type { ScheduledClip } from '../../src/core/timeline';
import type { Clip } from '../../src/core/types';

const range = { start: 10, end: 14 };

function clip(id: string, start: number, length: number, offset = 0): Clip {
  return { id, takeId: 't', start, offset, length };
}

describe('prerollStart', () => {
  it('starts two bars early at the tempo, or 3 seconds without one, never before 0', () => {
    expect(prerollStart(range, 120, 4)).toBe(6);
    expect(prerollStart(range, null, 4)).toBe(7);
    expect(prerollStart({ start: 1, end: 3 }, 60, 4)).toBe(0);
  });
});

describe('punchSegments', () => {
  it('silences only the replaced track inside the stretch', () => {
    const schedule: ScheduledClip[] = [
      { trackId: 'vox', file: 'a', start: 0, offset: 1, length: 20, fadeIn: 0, fadeOut: 0 },
      { trackId: 'gtr', file: 'b', start: 0, offset: 0, length: 20, fadeIn: 0, fadeOut: 0 },
      { trackId: 'vox', file: 'c', start: 11, offset: 0, length: 2, fadeIn: 0, fadeOut: 0 },
    ];
    expect(punchSegments(schedule, 'vox', range)).toEqual([
      { clip: 0, at: 0, offset: 1, length: 10 },
      { clip: 0, at: 14, offset: 15, length: 6 },
      { clip: 1, at: 0, offset: 0, length: 20 },
    ]);
  });
});

describe('punchedClip', () => {
  it('keeps only the stretch of the recording, faded at both ends', () => {
    // Recorded from the pre-roll at 6; the count-in part was already trimmed by placeRecording.
    const placed = { start: 10, offset: 4, length: 4.5 };
    expect(punchedClip(placed, range)).toEqual({ start: 10, offset: 4, length: 4, fadeIn: PUNCH_FADE, fadeOut: PUNCH_FADE });
  });

  it('is null when the recording missed the stretch', () => {
    expect(punchedClip({ start: 20, offset: 0, length: 2 }, range)).toBeNull();
  });
});

describe('cutHole', () => {
  let n = 0;
  const id = () => `new${++n}`;

  it('splits a clip across the stretch, trims ones across an edge and drops ones inside', () => {
    n = 0;
    const out = cutHole([clip('long', 0, 20, 2), clip('inside', 11, 2), clip('before', 8, 4), clip('after', 13, 3), clip('far', 30, 2)], range, id);
    expect(out).toEqual([
      { id: 'long', takeId: 't', start: 0, offset: 2, length: 10, fadeOut: PUNCH_FADE },
      { id: 'new1', takeId: 't', start: 14, offset: 16, length: 6, fadeIn: PUNCH_FADE },
      { id: 'before', takeId: 't', start: 8, offset: 0, length: 2, fadeOut: PUNCH_FADE },
      { id: 'after', takeId: 't', start: 14, offset: 1, length: 2, fadeIn: PUNCH_FADE },
      { id: 'far', takeId: 't', start: 30, offset: 0, length: 2 },
    ]);
  });

  it("keeps a clip's own fades away from the hole", () => {
    const out = cutHole([{ ...clip('a', 0, 20), fadeIn: 1, fadeOut: 2 }], range, () => 'b');
    expect(out[0]).toMatchObject({ fadeIn: 1, fadeOut: PUNCH_FADE });
    expect(out[1]).toMatchObject({ fadeIn: PUNCH_FADE, fadeOut: 2 });
  });
});
