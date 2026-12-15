import { describe, expect, it } from 'vitest';
import { REDUCTION_FULL, reductionFill, reductionLabel, turnedDown, meterFill, meterOver, nextMeter, OVER_HOLD, PEAK_HOLD, SILENT_METER } from '../../src/core/meters';

describe('meterFill', () => {
  it('is the square root of the level, held to the bar', () => {
    expect(meterFill(0.25)).toBe(0.5);
    expect(meterFill(0)).toBe(0);
    expect(meterFill(-1)).toBe(0);
    expect(meterFill(4)).toBe(1);
  });
});

describe('nextMeter', () => {
  it('holds the peak mark, then follows the level down', () => {
    let m = nextMeter(SILENT_METER, 0.8, 10);
    expect(m).toMatchObject({ level: 0.8, peak: 0.8, peakAt: 10 });
    m = nextMeter(m, 0.3, 10 + PEAK_HOLD - 0.1);
    expect(m).toMatchObject({ level: 0.3, peak: 0.8, peakAt: 10 });
    m = nextMeter(m, 0.2, 10 + PEAK_HOLD + 0.1);
    expect(m).toMatchObject({ level: 0.2, peak: 0.2 });
  });

  it('moves the peak mark up at once', () => {
    const m = nextMeter(nextMeter(SILENT_METER, 0.4, 1), 0.6, 1.05);
    expect(m.peak).toBe(0.6);
  });

  it('marks it over full volume for a while', () => {
    const m = nextMeter(SILENT_METER, 1, 5);
    expect(meterOver(m, 5)).toBe(true);
    const later = nextMeter(m, 0.2, 5 + OVER_HOLD - 0.1);
    expect(meterOver(later, 5 + OVER_HOLD - 0.1)).toBe(true);
    expect(meterOver(later, 5 + OVER_HOLD + 0.1)).toBe(false);
    expect(meterOver(nextMeter(SILENT_METER, 0.9, 5), 5)).toBe(false);
  });
});

describe('compression meter', () => {
  it('reads the amount turned down as a size, whichever sign the engine reports', () => {
    expect(turnedDown(-6.04)).toBe(6);
    expect(turnedDown(6.04)).toBe(6);
    expect(turnedDown(-90)).toBe(40);
    expect(turnedDown(NaN)).toBe(0);
  });

  it('fills its bar up to REDUCTION_FULL dB', () => {
    expect(reductionFill(0)).toBe(0);
    expect(reductionFill(REDUCTION_FULL / 2)).toBe(0.5);
    expect(reductionFill(40)).toBe(1);
    expect(reductionFill(-3)).toBe(0);
  });

  it('says in dB how much it is turning down, or that it is not', () => {
    expect(reductionLabel(0.2)).toBe('Not turning anything down');
    expect(reductionLabel(4.4)).toBe('Turning down 4 dB');
  });
});
