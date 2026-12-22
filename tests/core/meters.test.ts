import { describe, expect, it } from 'vitest';
import { markFill, meterFill, meterOver, nextHeldPeak, peakLabel, nextMeter, OVER_HOLD, PEAK_FALL, PEAK_HOLD, SILENT_METER, squeezeFill, squeezeLabel, squeezeOf } from '../../src/core/meters';

describe('meterFill', () => {
  it('is the square root of the level, held to the bar', () => {
    expect(meterFill(0.25)).toBe(0.5);
    expect(meterFill(0)).toBe(0);
    expect(meterFill(-1)).toBe(0);
    expect(meterFill(4)).toBe(1);
  });
});

describe('nextMeter', () => {
  it('holds the peak mark, then lets it fall slowly', () => {
    let m = nextMeter(SILENT_METER, 0.8, 10);
    expect(m).toMatchObject({ level: 0.8, peak: 0.8, peakAt: 10 });
    m = nextMeter(m, 0.3, 10 + PEAK_HOLD - 0.1);
    expect(m).toMatchObject({ level: 0.3, peak: 0.8, peakAt: 10 });
    m = nextMeter(m, 0.2, 10 + PEAK_HOLD + 0.1);
    expect(m.level).toBe(0.2);
    expect(m.peak).toBeCloseTo((Math.sqrt(0.8) - PEAK_FALL * 0.2) ** 2);
    expect(m.peak).toBeGreaterThan(0.2);
  });

  it('keeps falling until the level catches it, and no lower', () => {
    let m = nextMeter(SILENT_METER, 0.8, 0);
    let t = PEAK_HOLD;
    let last = m.peak;
    for (let i = 0; i < 100; i++) {
      t += 0.05;
      m = nextMeter(m, 0.2, t);
      expect(m.peak).toBeLessThanOrEqual(last);
      expect(m.peak).toBeGreaterThanOrEqual(0.2);
      last = m.peak;
    }
    expect(m.peak).toBe(0.2);
    // A louder report mid-fall takes the mark straight up again, and its hold starts over.
    m = nextMeter(nextMeter(nextMeter(SILENT_METER, 0.8, 0), 0.1, 2), 0.5, 2.05);
    expect(m.peak).toBeCloseTo(Math.max(0.5, (Math.sqrt(0.8) - PEAK_FALL * 0.5) ** 2));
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

describe('the compression meter', () => {
  it('reads dB turned down whichever sign the engine gives', () => {
    expect(squeezeOf(-4.2)).toBe(4.2);
    expect(squeezeOf(4.2)).toBe(4.2);
    expect(squeezeOf(Number.NaN)).toBe(0);
  });

  it('fills its bar at 12 dB and says how much', () => {
    expect(squeezeFill(6)).toBe(0.5);
    expect(squeezeFill(30)).toBe(1);
    expect(squeezeLabel(4.24)).toBe('4.2 dB');
    expect(squeezeLabel(0)).toBe('0.0 dB');
  });
});

describe('the whole mix peak number', () => {
  it('keeps the loudest sample until it is cleared', () => {
    let held = nextHeldPeak(null, 0.5);
    held = nextHeldPeak(held, 0.7);
    expect(nextHeldPeak(held, 0.1)).toBe(0.7);
  });

  it('says dB under full volume, "Over" at the top, and "Mix" before anything plays', () => {
    expect(peakLabel(null)).toBe('Mix');
    expect(peakLabel(0)).toBe('Silent');
    expect(peakLabel(0.5)).toBe('−6.0 dB');
    expect(peakLabel(1)).toBe('Over');
  });

  it('puts the marks where the bar would reach at those levels', () => {
    expect(markFill(0)).toBe(1);
    expect(markFill(-12)).toBeCloseTo(meterFill(0.2512), 3);
  });
});
