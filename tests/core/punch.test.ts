import { describe, expect, it } from 'vitest';
import { PUNCH_FADE, cutHole, fitInto, punchDb, prerollStart, punchSegments, punchedClip } from '../../src/core/punch';
import { fadeGain } from '../../src/core/loop';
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

/** Clips with their times to a microsecond, so float sums compare equal. */
function round<T extends object>(clips: T[]): T[] {
  return clips.map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v])) as T);
}

describe('cutHole', () => {
  let n = 0;
  const id = () => `new${++n}`;

  it('splits a clip across the stretch, trims ones across an edge and drops ones inside', () => {
    n = 0;
    const out = cutHole([clip('long', 0, 20, 2), clip('inside', 11, 2), clip('before', 8, 4), clip('after', 13, 3), clip('far', 30, 2)], range, id);
    // Each new edge runs on half a crossfade past its join (10 or 14) and fades over the crossfade centered on it.
    const h = PUNCH_FADE / 2;
    expect(round(out)).toEqual(round([
      { id: 'long', takeId: 't', start: 0, offset: 2, length: 10 + h, fadeOut: PUNCH_FADE },
      { id: 'new1', takeId: 't', start: 14 - h, offset: 16 - h, length: 6 + h, fadeIn: PUNCH_FADE },
      { id: 'before', takeId: 't', start: 8, offset: 0, length: 2 + h, fadeOut: PUNCH_FADE },
      { id: 'after', takeId: 't', start: 14 - h, offset: 1 - h, length: 2 + h, fadeIn: PUNCH_FADE },
      { id: 'far', takeId: 't', start: 30, offset: 0, length: 2 },
    ]));
  });

  it("keeps a clip's own fades away from the hole", () => {
    const out = cutHole([{ ...clip('a', 0, 20), fadeIn: 1, fadeOut: 2 }], range, () => 'b');
    expect(out[0]).toMatchObject({ fadeIn: 1, fadeOut: PUNCH_FADE });
    expect(out[1]).toMatchObject({ fadeIn: PUNCH_FADE, fadeOut: 2 });
  });
});

describe('fitInto', () => {
  const h = PUNCH_FADE / 2;

  it('crossfades a punch with the take it punches into, centered on each join, so the level never dips', () => {
    // The old take plays 0 to 20; the punch recording has audio from 6 (its run-up) to 14.5 (its tail).
    const piece = { id: 'p', takeId: 'new', start: 10, offset: 4, length: 4, fadeIn: PUNCH_FADE, fadeOut: PUNCH_FADE };
    const out = round(fitInto([clip('old', 0, 20)], piece, { from: 6, to: 14.5 }, () => 'old2'));
    const before = out.find((c) => c.id === 'old')!;
    const after = out.find((c) => c.id === 'old2')!;
    const punched = out.find((c) => c.id === 'p')!;
    expect(before).toMatchObject({ start: 0, length: 10 + h, fadeOut: PUNCH_FADE });
    expect(after).toMatchObject({ start: 14 - h, fadeIn: PUNCH_FADE });
    expect(punched).toMatchObject({ start: 10 - h, offset: 4 - h, length: 4 + 2 * h, fadeIn: PUNCH_FADE, fadeOut: PUNCH_FADE });
    // At each join both sides sound, each at half way through its fade: an equal-power crossfade, not a notch.
    const at = (c: Clip, t: number) => fadeGain({ offset: c.offset, length: c.length, fadeIn: c.fadeIn ?? 0, fadeOut: c.fadeOut ?? 0 }, c.offset + (t - c.start));
    for (const [a, b, t] of [[before, punched, 10], [punched, after, 14]] as const) {
      const sum = at(a, t) ** 2 + at(b, t) ** 2;
      expect(sum).toBeCloseTo(1, 3);
    }
  });

  it('keeps its own fades where nothing plays on the other side', () => {
    const piece = { id: 'p', takeId: 'new', start: 10, offset: 4, length: 4, fadeIn: PUNCH_FADE, fadeOut: PUNCH_FADE };
    expect(fitInto([], piece, { from: 6, to: 14.5 }, () => 'x')).toEqual([piece]);
  });

  it("doesn't reach back before its recording begins", () => {
    const piece = { id: 'p', takeId: 'new', start: 10, offset: 0, length: 4 };
    const punched = fitInto([clip('old', 0, 20)], piece, { from: 10, to: 14 }, () => 'x').find((c) => c.id === 'p')!;
    expect(punched.start).toBe(10);
    expect(punched.offset).toBe(0);
    expect(punched.fadeIn).toBeGreaterThan(0);
  });
});

describe('punchDb', () => {
  const takes = [
    { id: 'old', file: 'a', name: 'Take 1', duration: 30, recordedAt: '', starred: false, note: '', db: 14 },
    { id: 'other', file: 'b', name: 'Take 2', duration: 30, recordedAt: '', starred: false, note: '' },
  ];
  const song = (clips: Clip[]) => ({ takes, tracks: [{ id: 't', clips }] } as never);

  it('plays a punch as loud as the take it punches into, not at a level of its own', () => {
    expect(punchDb(song([{ id: 'c', takeId: 'old', start: 0, offset: 0, length: 20 }]), 't', range, 22)).toBe(14);
  });

  it('follows the take playing the most of the stretch', () => {
    const clips = [
      { id: 'c', takeId: 'other', start: 0, offset: 0, length: 11 },
      { id: 'd', takeId: 'old', start: 11, offset: 0, length: 10 },
    ];
    expect(punchDb(song(clips), 't', range, 22)).toBe(14);
  });

  it("keeps its own over a take that stores no level (recorded before takes were turned up as they play, or through an interface), whose file is as loud as it plays", () => {
    expect(punchDb(song([{ id: 'c', takeId: 'other', start: 0, offset: 0, length: 20 }]), 't', range, 22)).toBe(22);
  });

  it('keeps its own where nothing plays there', () => {
    expect(punchDb(song([{ id: 'c', takeId: 'old', start: 30, offset: 0, length: 5 }]), 't', range, 22)).toBe(22);
    expect(punchDb(song([]), 'gone', range, 22)).toBe(22);
  });
});
