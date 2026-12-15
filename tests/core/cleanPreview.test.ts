import { describe, expect, it } from 'vitest';
import { JOIN_FADE, joinPreview, loudestStretch, previewPlan, quietStretch } from '../../src/core/cleanPreview';

const RATE = 1000;
const tone = (seconds: number, level: number) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => level * Math.sin(i / 3));

describe('loudestStretch', () => {
  it('finds the loudest stretch', () => {
    const s = new Float32Array(10 * RATE);
    s.set(tone(2, 0.8), 6 * RATE);
    s.set(tone(10, 0.01).subarray(0, 4 * RATE), 0);
    const got = loudestStretch(s, RATE, 2)!;
    expect(got.from).toBeCloseTo(6, 1);
    expect(got.to).toBeCloseTo(8, 1);
  });

  it('is the whole recording when it is shorter than asked', () => {
    expect(loudestStretch(tone(1, 0.5), RATE, 4)).toEqual({ from: 0, to: 1 });
  });

  it('is null for silence and for nothing', () => {
    expect(loudestStretch(new Float32Array(3 * RATE), RATE, 2)).toBeNull();
    expect(loudestStretch(new Float32Array(0), RATE, 2)).toBeNull();
  });
});

describe('quietStretch', () => {
  it('takes the middle of the longest moment, no more than asked', () => {
    expect(quietStretch([{ from: 0, to: 0.5 }, { from: 10, to: 14 }], 1)).toEqual({ from: 11.5, to: 12.5 });
  });

  it('takes a short moment whole', () => {
    expect(quietStretch([{ from: 2, to: 2.5 }], 1)).toEqual({ from: 2, to: 2.5 });
  });

  it('ignores moments too short to learn from, and is null with none', () => {
    expect(quietStretch([{ from: 0, to: 0.1 }], 1)).toBeNull();
    expect(quietStretch([], 1)).toBeNull();
  });
});

describe('previewPlan', () => {
  it('has nothing to play for a silent recording', () => {
    expect(previewPlan(null, [{ from: 0, to: 2 }])).toBeNull();
  });

  it('has no quiet part when the recording has no quiet moment', () => {
    expect(previewPlan({ from: 1, to: 5 }, [])).toEqual({ quiet: null, loud: { from: 1, to: 5 } });
  });
});

describe('joinPreview', () => {
  it('puts the quiet part first and says where it is', () => {
    const got = joinPreview([tone(1, 0.01)], [tone(2, 0.5)], RATE);
    expect(got.channels[0].length).toBe(3 * RATE);
    expect(got.quiet).toEqual([{ from: 0, to: 1 }]);
  });

  it('is the loud part alone without a quiet one, and keeps both channels', () => {
    const got = joinPreview(null, [tone(2, 0.5), tone(2, 0.3)], RATE);
    expect(got.channels).toHaveLength(2);
    expect(got.channels[0].length).toBe(2 * RATE);
    expect(got.quiet).toEqual([]);
  });

  it('fades the ends and leaves what it was given alone', () => {
    const loud = tone(1, 0.5).map(() => 0.5);
    const got = joinPreview(null, [loud], RATE);
    expect(got.channels[0][0]).toBe(0);
    expect(got.channels[0][got.channels[0].length - 1]).toBe(0);
    expect(got.channels[0][Math.round(JOIN_FADE * RATE) + 5]).toBe(0.5);
    expect(loud[0]).toBe(0.5);
  });
});
