import { describe, expect, it } from 'vitest';
import { BOOST_PEAK_DB, MAX_BOOST_SECONDS, MAX_TAKE_DB, recordingBoostDb, storedTakeDb, takeDbOf, withLevelOf, boostPlan, boostRefusal, boostSamples, boostTake, limitSamples, playedPeak, windowPeaks, boostedTakeName, boostedTakeNote, peakDb, peakOf } from '../../src/core/boost';

describe('boost', () => {
  it('finds the loudest sample of any channel, either sign', () => {
    expect(peakOf([Float32Array.of(0.1, -0.2), Float32Array.of(0.05, 0.4)])).toBeCloseTo(0.4);
    expect(peakOf([Float32Array.of(0.1, -0.6)])).toBeCloseTo(0.6);
    expect(peakOf([])).toBe(0);
  });

  it('puts the loudest sample at the target, so it cannot clip', () => {
    const plan = boostPlan(0.01, 'Take 2');
    if (!plan.ok) throw new Error('expected a plan');
    const out = boostSamples([Float32Array.of(0.01, -0.005)], plan.gain);
    expect(peakDb(peakOf(out))).toBeCloseTo(BOOST_PEAK_DB, 3);
    expect(peakOf(out)).toBeLessThan(1);
    expect(plan.gainDb).toBeCloseTo(39, 3);
  });

  it('scales every channel by the same gain, keeping a stereo take balanced', () => {
    const left = Float32Array.of(0.02, 0.01);
    const right = Float32Array.of(0.005, 0.01);
    const out = boostSamples([left, right], 10);
    expect(out[0][0] / out[1][0]).toBeCloseTo(4);
    expect(left[0]).toBeCloseTo(0.02);
  });

  it('refuses a silent take and one that is already loud', () => {
    const silent = boostPlan(0.00001, 'Take 1');
    expect(silent.ok).toBe(false);
    expect(boostPlan(0, 'Take 1').ok).toBe(false);
    const loud = boostPlan(0.9, 'Take 3');
    expect(loud.ok).toBe(false);
    if (!loud.ok) expect(loud.reason).toContain('Take 3');
  });

  it('refuses a take that is too long', () => {
    expect(boostRefusal({ name: 'Take 1', duration: 10 })).toBeNull();
    expect(boostRefusal({ name: 'Take 1', duration: MAX_BOOST_SECONDS + 1 })).toContain('Take 1');
  });

  it('names the new take and says where it came from', () => {
    expect(boostedTakeName({ name: 'Take 2' })).toBe('Take 2 (louder)');
    expect(boostedTakeNote({ name: 'Take 2' }, 38.6)).toBe('Made from Take 2, turned up 39 dB.');
  });

  describe('a take with a lone spike', () => {
    const rate = 44100;
    /** Ten seconds of a quiet guitar at about -40 dBFS, with a full-scale thump 0.7 s in. */
    function quietWithThump(): Float32Array {
      const out = new Float32Array(rate * 10);
      for (let i = 0; i < out.length; i++) out[i] = 0.01 * Math.sin(i / 20);
      for (let i = 0; i < 400; i++) out[Math.round(rate * 0.7) + i] = i % 2 ? 1 : -1;
      return out;
    }

    it('judges how loud it is played without the loudest windows', () => {
      const ch = quietWithThump();
      expect(peakOf([ch])).toBe(1);
      expect(playedPeak(windowPeaks([ch], rate))).toBeCloseTo(0.01, 3);
    });

    it('turns it up by how loud it is played, and keeps the spike from clipping', () => {
      const ch = quietWithThump();
      const r = boostTake([ch], rate, 'Take 1');
      if (!r.ok) throw new Error('expected a louder version');
      expect(r.gainDb).toBeGreaterThan(30);
      expect(peakOf(r.channels)).toBeLessThanOrEqual(Math.pow(10, BOOST_PEAK_DB / 20) + 1e-6);
      // Well away from the spike the take is as loud as it was turned up to.
      const later = r.channels[0].subarray(rate * 5, rate * 6);
      expect(peakOf([later])).toBeGreaterThan(0.5);
    });

    it('limits a quiet stereo take without changing its balance away from the spike', () => {
      const left = quietWithThump();
      const right = left.map((v, i) => (i > rate ? v / 2 : 0));
      const out = limitSamples([left, right], rate, 50, 0.89);
      expect(peakOf(out)).toBeLessThanOrEqual(0.89 + 1e-6);
      expect(out[0][rate * 5] / out[1][rate * 5]).toBeCloseTo(2, 3);
    });

    it('does the plain boost when the loudest sample is the take, not a spike', () => {
      const ch = new Float32Array(rate * 2).map((_, i) => 0.05 * Math.sin(i / 20));
      const r = boostTake([ch], rate, 'Take 1');
      if (!r.ok) throw new Error('expected a louder version');
      expect(peakDb(peakOf(r.channels))).toBeCloseTo(BOOST_PEAK_DB, 3);
    });

    it('still refuses a take that is already loud, and one that is silent apart from a spike', () => {
      expect(boostTake([Float32Array.of(0.95, -0.9, 0.9)], rate, 'Take 1').ok).toBe(false);
      const spike = new Float32Array(rate * 10);
      spike[rate] = 1;
      expect(boostTake([spike], rate, 'Take 1').ok).toBe(false);
    });
  });
});

describe("a recording's own level", () => {
  const db = (v: number) => Math.pow(10, v / 20);
  // 50 ms windows of a recording peaking at -20 dBFS.
  const quiet = Array.from({ length: 400 }, (_, i) => db(-20) * (0.5 + 0.5 * Math.abs(Math.sin(i))));

  it('is how far it plays turned up for its loudest sample to land at the target, with nothing written', () => {
    expect(recordingBoostDb(quiet)).toBeCloseTo(BOOST_PEAK_DB + 20, 1);
  });

  it("doesn't let a lone spike hold it back: the rest decides, and the spike plays over full scale", () => {
    const spiked = [...quiet];
    spiked[3] = db(-2);
    const boost = recordingBoostDb(spiked);
    expect(boost).toBeGreaterThan(15);
    // So the spike itself would be over full scale as it plays: what the meters show as clipping.
    expect(-2 + boost).toBeGreaterThan(0);
  });

  it('is 0 for silence, a thump in silence and a recording already that loud', () => {
    expect(recordingBoostDb(Array(100).fill(0))).toBe(0);
    const thump = Array(400).fill(db(-90));
    thump[2] = db(-6);
    expect(recordingBoostDb(thump)).toBe(0);
    expect(recordingBoostDb(Array(100).fill(db(-1.2)))).toBe(0);
  });

  it('turns up at most as far as a clip can play', () => {
    expect(recordingBoostDb(Array(100).fill(db(-60)))).toBe(MAX_TAKE_DB);
  });

  it('is read back tolerantly, and left off at 0', () => {
    expect(takeDbOf({ db: 12.34 })).toBe(12.34);
    expect(takeDbOf({ db: Number.NaN })).toBe(0);
    expect(takeDbOf({ db: -5 })).toBe(0);
    expect(takeDbOf({ db: 99 })).toBe(MAX_TAKE_DB);
    expect(takeDbOf(undefined)).toBe(0);
    expect(storedTakeDb(12.34)).toBe(12.3);
    expect(storedTakeDb(0)).toBeUndefined();
  });
});

describe('withLevelOf', () => {
  const made: { id: string; note: string; db?: number } = { id: 'n', note: 'Cleaned' };
  it('plays a version made from a turned-up take as loud as the take', () => {
    expect(withLevelOf(made, { db: 18 })).toEqual({ ...made, db: 18 });
  });
  it('leaves the level off for a take that is not turned up, or for a sound made new', () => {
    expect(withLevelOf(made, {})).toEqual(made);
    expect(withLevelOf(made, null)).toEqual(made);
  });
});
