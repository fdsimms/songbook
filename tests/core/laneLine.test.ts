import { describe, expect, it } from 'vitest';
import { clearOfClips } from '../../src/core/laneLine';

describe('clearOfClips', () => {
  it('is all of an empty lane', () => {
    expect(clearOfClips([], 10, 200, 80, 20)).toEqual({ off: [{ x: 0, y: 0, width: 200, height: 80 }], on: [] });
  });
  it('is the lane around a clip, and the clip under and beside its name', () => {
    expect(clearOfClips([{ start: 2, length: 10, name: 30 }], 10, 200, 80, 20)).toEqual({
      off: [
        { x: 0, y: 0, width: 20, height: 80 },
        { x: 120, y: 0, width: 80, height: 80 },
      ],
      on: [
        { x: 20, y: 20, width: 100, height: 60 },
        { x: 50, y: 0, width: 70, height: 20 },
      ],
    });
  });
  it('has nothing beside a name as wide as its clip, and no gap between clips that meet or cross', () => {
    const { off, on } = clearOfClips([{ start: 3, length: 4, name: 99 }, { start: 0, length: 5, name: 99 }], 10, 70, 80, 20);
    expect(off).toEqual([]);
    expect(on.every((b) => b.y === 20)).toBe(true);
  });
});
