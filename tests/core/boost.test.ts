import { describe, expect, it } from 'vitest';
import { BOOST_PEAK_DB, MAX_BOOST_SECONDS, boostPlan, boostRefusal, boostSamples, boostedTakeName, boostedTakeNote, peakDb, peakOf } from '../../src/core/boost';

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
});
