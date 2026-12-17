import { describe, expect, it } from 'vitest';
import { fromDb, toDb } from '../../src/core/loudness';
import {
  addPoint,
  dbAtHeight,
  dbChangeLabel,
  faderOf,
  returnFaderOf,
  returnOfFader,
  LEAST_VOLUME_DB,
  lineDbAt,
  lineHeightOf,
  lineOn,
  MOST_VOLUME,
  MOST_VOLUME_DB,
  nudgePoint,
  parseVolumeLine,
  removePoint,
  switchLine,
  volumeLabel,
  volumeOfFader,
  drawnLinePoints,
  heardLinePoints,
  linePointLabel,
  SILENT_LINE_DB,
} from '../../src/core/volume';

describe('the volume slider', () => {
  it('is silent at the bottom, 0 dB three quarters along and +12 dB at the top', () => {
    expect(faderOf(0)).toBe(0);
    expect(faderOf(1)).toBeCloseTo(0.75, 9);
    expect(faderOf(MOST_VOLUME)).toBeCloseTo(1, 9);
    expect(volumeOfFader(0)).toBe(0);
    expect(volumeOfFader(0.75)).toBe(1);
    expect(toDb(volumeOfFader(1))).toBeCloseTo(MOST_VOLUME_DB, 6);
  });

  it('goes back and forth to a tenth of a dB, and lands on 0 dB near it', () => {
    expect(toDb(volumeOfFader(faderOf(fromDb(-6))))).toBeCloseTo(-6, 6);
    expect(toDb(volumeOfFader(0.5))).toBeCloseTo(-12, 6);
    expect(volumeOfFader(0.755)).toBe(1);
  });

  it('keeps every level from -24 dB up where it always was, and goes below -36 dB before Silent', () => {
    // As it was: even in dB from -36 dB at 0 to +12 dB at 1.
    for (const db of [-24, -12, -6, 0, 6, 12]) expect(faderOf(fromDb(db))).toBeCloseTo((db + 36) / 48, 9);
    expect(toDb(volumeOfFader(0.25))).toBeCloseTo(-24, 6);
    expect(toDb(volumeOfFader(faderOf(fromDb(-36))))).toBeCloseTo(-36, 6);
    expect(toDb(volumeOfFader(faderOf(fromDb(-50))))).toBeCloseTo(-50, 6);
    expect(volumeOfFader(0.01)).toBeGreaterThan(0);
    expect(toDb(volumeOfFader(0.01))).toBeLessThan(-55);
    expect(LEAST_VOLUME_DB).toBe(-60);
    expect(faderOf(fromDb(-60))).toBe(0);
  });

  it('keeps an old percent volume where it was', () => {
    // A track at 50% from before the slider went past 100% plays at -6 dB.
    expect(volumeLabel(0.5)).toBe('−6.0 dB');
    // Below the slider's bottom it sits at the bottom, but still says what it is.
    expect(faderOf(0.001)).toBe(0);
    expect(volumeLabel(0.001)).toBe('−60.0 dB');
  });

  it('labels a volume in dB with its sign', () => {
    expect(volumeLabel(0)).toBe('Silent');
    expect(volumeLabel(1)).toBe('0.0 dB');
    expect(volumeLabel(fromDb(3))).toBe('+3.0 dB');
    expect(dbChangeLabel(0.04)).toBe('0.0 dB');
    expect(dbChangeLabel(-0.04)).toBe('0.0 dB');
  });
});

describe('a point up a lane', () => {
  it('puts 0 dB three quarters of the way up, and a tap back to half a dB', () => {
    expect(lineHeightOf(0)).toBe(0.75);
    expect(lineHeightOf(100)).toBe(1);
    expect(dbAtHeight(0.5)).toBe(-12);
    expect(dbAtHeight(0.7)).toBe(-2.5);
    expect(dbAtHeight(0.76)).toBe(0);
    expect(dbAtHeight(lineHeightOf(-6.5))).toBe(-6.5);
    expect(dbAtHeight(lineHeightOf(-45))).toBe(-45);
  });

  it('is silent at the bottom', () => {
    expect(dbAtHeight(0)).toBe(LEAST_VOLUME_DB);
    expect(lineHeightOf(-200)).toBe(0);
    expect(linePointLabel(dbAtHeight(0))).toBe('Silent');
    expect(linePointLabel(-36)).toBe('−36.0 dB');
  });
});

describe('lineDbAt', () => {
  const points = [
    { at: 2, db: 0 },
    { at: 6, db: -12 },
    { at: 6, db: 3 },
    { at: 10, db: 3 },
  ];

  it('is flat before the first point and after the last', () => {
    expect(lineDbAt(points, 0)).toBe(0);
    expect(lineDbAt(points, 30)).toBe(3);
  });

  it('runs straight in dB between two points', () => {
    expect(lineDbAt(points, 4)).toBe(-6);
    expect(lineDbAt(points, 5)).toBe(-9);
  });

  it('jumps at two points at the same time, landing on the later one', () => {
    expect(lineDbAt(points, 5.999)).toBeCloseTo(-12, 2);
    expect(lineDbAt(points, 6)).toBe(3);
  });

  it('is 0 dB with no points', () => {
    expect(lineDbAt([], 3)).toBe(0);
  });
});

describe('a track with a line', () => {
  it('plays it only when it is on and has a point', () => {
    const points = [{ at: 1, db: -3 }];
    expect(lineOn({ volumeLine: { on: true, points } })).toBe(true);
    expect(lineOn({ volumeLine: { on: false, points } })).toBe(false);
    expect(lineOn({ volumeLine: { on: true, points: [] } })).toBe(false);
    expect(lineOn({})).toBe(false);
  });

  it('starts with one point at the playhead at 0 dB, and keeps its points while off', () => {
    expect(switchLine(undefined, true, 12.345)).toEqual({ on: true, points: [{ at: 12.35, db: 0 }] });
    const drawn = { on: true, points: [{ at: 1, db: -3 }] };
    expect(switchLine(drawn, false, 5)).toEqual({ on: false, points: drawn.points });
    expect(switchLine({ on: false, points: drawn.points }, true, 5)).toEqual(drawn);
  });
});

describe('editing points', () => {
  const points = [
    { at: 2, db: 0 },
    { at: 6, db: -6 },
  ];

  it('adds a point in time order and says where it went', () => {
    expect(addPoint(points, { at: 4, db: -3 })).toEqual({ points: [points[0], { at: 4, db: -3 }, points[1]], index: 1 });
    expect(addPoint(points, { at: 9, db: 40 })).toEqual({ points: [...points, { at: 9, db: MOST_VOLUME_DB }], index: 2 });
  });

  it("doesn't add a point that isn't a number", () => {
    expect(addPoint(points, { at: NaN, db: 0 })).toEqual({ points, index: -1 });
    expect(addPoint(points, { at: 1, db: Infinity })).toEqual({ points, index: -1 });
  });

  it('moves a point past another, following it to its new place', () => {
    expect(nudgePoint(points, 0, { at: 5 })).toEqual({ points: [points[1], { at: 7, db: 0 }], index: 1 });
    expect(nudgePoint(points, 1, { db: -0.5 })).toEqual({ points: [points[0], { at: 6, db: -6.5 }], index: 1 });
  });

  it('keeps a point on the timeline and in range', () => {
    expect(nudgePoint(points, 0, { at: -5 }).points[0].at).toBe(0);
    expect(nudgePoint(points, 1, { db: -100 }).points[1].db).toBe(LEAST_VOLUME_DB);
  });

  it('removes a point', () => {
    expect(removePoint(points, 0)).toEqual([points[1]]);
  });
});

describe('parseVolumeLine', () => {
  it('reads a line, sorting its points and dropping any that are not numbers', () => {
    expect(parseVolumeLine({ on: true, points: [{ at: 5, db: 1 }, { at: 1, db: 'x' }, { at: 2, db: -2 }] })).toEqual({
      on: true,
      points: [
        { at: 2, db: -2 },
        { at: 5, db: 1 },
      ],
    });
  });

  it('is nothing for a line that is off with no points, or not a line at all', () => {
    expect(parseVolumeLine({ on: false, points: [] })).toBeUndefined();
    expect(parseVolumeLine('x')).toBeUndefined();
    expect(parseVolumeLine(undefined)).toBeUndefined();
  });
});

describe("the song reverb's and echo's volume slider", () => {
  it('runs from just above silent to 0 dB at the top', () => {
    expect(returnFaderOf(1)).toBe(1);
    expect(returnFaderOf(0)).toBe(0);
    expect(returnFaderOf(fromDb(-18))).toBeCloseTo(0.5);
    expect(returnOfFader(1)).toBe(1);
    expect(returnOfFader(0)).toBe(0);
    expect(toDb(returnOfFader(0.5))).toBeCloseTo(-18);
  });
  it('lands on 0 dB near the top, and goes back to where it was read from', () => {
    expect(returnOfFader(0.995)).toBe(1);
    for (const db of [-3, -12, -24]) expect(toDb(returnOfFader(returnFaderOf(fromDb(db))))).toBeCloseTo(db, 1);
  });
});


describe('a fade drawn to the bottom of the volume line', () => {
  const B = LEAST_VOLUME_DB;
  const S = SILENT_LINE_DB;

  it('ends in silence and stays silent after the last point', () => {
    const fade = [{ at: 10, db: 0 }, { at: 14, db: B }];
    const heard = heardLinePoints(fade);
    expect(heard).toEqual([{ at: 10, db: 0 }, { at: 14, db: B }, { at: 14, db: S }]);
    // Straight in dB on the way down, as drawn.
    expect(lineDbAt(heard, 12)).toBeCloseTo(B / 2, 9);
    expect(lineDbAt(heard, 20)).toBe(S);
  });

  it('is silent between two points at the bottom, and comes back up from the bottom', () => {
    const line = [{ at: 0, db: 0 }, { at: 2, db: B }, { at: 6, db: B }, { at: 8, db: 0 }];
    const heard = heardLinePoints(line);
    expect(lineDbAt(heard, 1)).toBeCloseTo(B / 2, 9);
    expect(lineDbAt(heard, 4)).toBe(S);
    expect(lineDbAt(heard, 7)).toBeCloseTo(B / 2, 9);
    expect(lineDbAt(heard, 9)).toBe(0);
  });

  it('is silent before a first point at the bottom, and dips to the bottom without going silent', () => {
    expect(lineDbAt(heardLinePoints([{ at: 4, db: B }, { at: 8, db: 0 }]), 2)).toBe(S);
    const dip = [{ at: 0, db: 0 }, { at: 2, db: B }, { at: 4, db: 0 }];
    expect(heardLinePoints(dip)).toEqual(dip);
    // A line that isn't at the bottom anywhere is heard as it is.
    const old = [{ at: 0, db: 0 }, { at: 4, db: -36 }];
    expect(heardLinePoints(old)).toEqual(old);
  });

  it('is drawn with a point where it crosses the bend in the lane, so the line drawn is the dB heard', () => {
    const drawn = drawnLinePoints([{ at: 0, db: 0 }, { at: 6, db: B }]);
    expect(drawn).toHaveLength(3);
    expect(drawn[1].db).toBe(-24);
    expect(drawn[1].at).toBeCloseTo(6 * (24 / 60), 9);
    expect(drawnLinePoints([{ at: 0, db: 0 }, { at: 6, db: -12 }])).toHaveLength(2);
  });
});
