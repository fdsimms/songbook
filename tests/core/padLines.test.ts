import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { PAD_PAIRS, RETURN_SECONDS, amountOf, padNeeds, padValue, thinned, withAmount, withPadLinesOff, withPadNeedsOn, writeSpan } from '../../src/core/padLines';
import type { LinePoint } from '../../src/core/types';

const pts = (...v: [number, number][]): LinePoint[] => v.map(([at, value]) => ({ at, value }));

describe('padNeeds', () => {
  const on = { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true }, filter: { ...DEFAULT_EFFECTS.filter, on: true } };
  it('is empty when both effects are on', () => {
    expect(padNeeds({ effects: on }, PAD_PAIRS[0])).toEqual([]);
  });
  it('names an effect that is off', () => {
    expect(padNeeds({ effects: { ...on, filter: { ...on.filter, on: false } } }, PAD_PAIRS[0])).toEqual(['filter']);
  });
  it('needs both on a track with no effects', () => {
    expect(padNeeds({ effects: undefined }, PAD_PAIRS[0])).toEqual(['filter', 'reverb']);
  });
  it('needs neither on a reference, which has no effect lines at all', () => {
    expect(padNeeds({ reference: true, effects: on }, PAD_PAIRS[0])).toEqual(['filter', 'reverb']);
  });
});

describe('withPadNeedsOn', () => {
  it('turns on only the named effects and keeps their settings', () => {
    const e = withPadNeedsOn(DEFAULT_EFFECTS, ['filter', 'reverb']);
    expect(e.filter).toEqual({ ...DEFAULT_EFFECTS.filter, on: true });
    expect(e.reverb).toEqual({ ...DEFAULT_EFFECTS.reverb, on: true });
    expect(e.echo.on).toBe(false);
  });
  it('makes padNeeds empty', () => {
    const e = withPadNeedsOn(DEFAULT_EFFECTS, padNeeds({ effects: DEFAULT_EFFECTS }, PAD_PAIRS[2]));
    expect(padNeeds({ effects: e }, PAD_PAIRS[2])).toEqual([]);
  });
});

describe('withPadLinesOff', () => {
  it('switches off the pair\'s lines and keeps their points and any other line', () => {
    const p = pts([0, 0.2], [2, 0.8]);
    const out = withPadLinesOff({ effectLines: { filter: { on: true, points: p }, reverb: { on: true, points: p }, echo: { on: true, points: p } } }, PAD_PAIRS[0]);
    expect(out.effectLines?.filter).toEqual({ on: false, points: p });
    expect(out.effectLines?.reverb).toEqual({ on: false, points: p });
    expect(out.effectLines?.echo?.on).toBe(true);
  });
  it('adds nothing for a line the track never had', () => {
    expect(withPadLinesOff({ effectLines: undefined }, PAD_PAIRS[0]).effectLines).toEqual({});
  });
});

describe('padValue', () => {
  it('stays between 0 and 1, to two places', () => {
    expect(padValue(-0.2)).toBe(0);
    expect(padValue(1.4)).toBe(1);
    expect(padValue(0.3333)).toBe(0.33);
  });
});

describe('withAmount and amountOf', () => {
  it('set and read the filter by its brightness', () => {
    const e = withAmount(DEFAULT_EFFECTS, 'filter', 0.8);
    expect(e.filter.brightness).toBe(0.8);
    expect(amountOf(e, 'filter')).toBe(0.8);
  });
  it('set and read any other effect by its amount, leaving the rest alone', () => {
    const e = withAmount(DEFAULT_EFFECTS, 'reverb', 0.6);
    expect(e.reverb.amount).toBe(0.6);
    expect(e.reverb.on).toBe(DEFAULT_EFFECTS.reverb.on);
    expect(e.echo).toEqual(DEFAULT_EFFECTS.echo);
  });
});

describe('thinned', () => {
  it('keeps the ends of a straight run and nothing between', () => {
    expect(thinned(pts([0, 0], [1, 0.25], [2, 0.5], [3, 0.75], [4, 1]))).toEqual(pts([0, 0], [4, 1]));
  });
  it('keeps the corner of a turn', () => {
    expect(thinned(pts([0, 0], [1, 0.5], [2, 1], [3, 0.5], [4, 0]))).toEqual(pts([0, 0], [2, 1], [4, 0]));
  });
  it('leaves two points or fewer as they are', () => {
    expect(thinned(pts([0, 0.2]))).toEqual(pts([0, 0.2]));
    expect(thinned(pts([0, 0.2], [1, 0.9]))).toEqual(pts([0, 0.2], [1, 0.9]));
  });
});

describe('writeSpan', () => {
  const old = pts([0, 0.2], [10, 0.2], [20, 0.8]);
  it('changes nothing when nothing was written', () => {
    expect(writeSpan(old, [], 'hold')).toEqual(old);
  });
  it('hold: keeps the line from before the span, then what was written, and drops what was after', () => {
    const w = pts([4, 0.9], [6, 0.5]);
    expect(writeSpan(old, w, 'hold')).toEqual(pts([0, 0.2], [4, 0.2], [4, 0.9], [6, 0.5]));
  });
  it('return: comes back over the return time to what the line was there, and keeps what was after', () => {
    const w = pts([4, 0.9], [6, 0.5]);
    const out = writeSpan(old, w, 'return');
    expect(out).toEqual(pts([0, 0.2], [4, 0.2], [4, 0.9], [6, 0.5], [6 + RETURN_SECONDS, 0.2], [10, 0.2], [20, 0.8]));
  });
  it('return: lands on the old line wherever it is going at that point', () => {
    const out = writeSpan(pts([0, 0], [10, 1]), pts([2, 0.9]), 'return');
    const back = out.find((p) => p.at === 2 + RETURN_SECONDS);
    expect(back?.value).toBeCloseTo((2 + RETURN_SECONDS) / 10, 2);
  });
  it('writes onto a line with no points', () => {
    expect(writeSpan([], pts([1, 0.4], [2, 0.6]), 'hold')).toEqual(pts([1, 0.4], [2, 0.6]));
  });
  it('keeps its points in time order and to two places', () => {
    const out = writeSpan(old, pts([4.123, 0.9876]), 'hold');
    expect(out[out.length - 1]).toEqual({ at: 4.12, value: 0.99 });
    expect(out.map((p) => p.at)).toEqual([...out.map((p) => p.at)].sort((a, b) => a - b));
  });
});
