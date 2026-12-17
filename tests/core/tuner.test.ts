import { describe, expect, it } from 'vitest';
import { DEFAULT_A4, MIN_CLARITY, detectPitch, nearestString, noteOf, steadyPitch, stringTargets, tunerA4 } from '../../src/core/tuner';
import { parseSettings } from '../../src/core/library';
import { STANDARD_TUNING, TUNING_PRESETS } from '../../src/core/tuning';

const RATE = 12000;

/** A note with overtones louder than its fundamental, the way a low string or a voice often is. */
function tone(frequency: number, n = 2048, overtones: number[] = [0.6, 1, 0.5, 0.3]): number[] {
  return Array.from({ length: n }, (_, i) =>
    overtones.reduce((sum, level, k) => sum + 0.2 * level * Math.sin((2 * Math.PI * frequency * (k + 1) * i) / RATE), 0),
  );
}

function cents(a: number, b: number): number {
  return 1200 * Math.log2(a / b);
}

describe('detectPitch', () => {
  it.each([82.41, 110, 146.83, 196, 246.94, 329.63, 440, 880])('finds %f Hz within a couple of cents', (f) => {
    const pitch = detectPitch(tone(f), RATE);
    expect(pitch).not.toBeNull();
    expect(Math.abs(cents(pitch!.frequency, f))).toBeLessThan(2);
  });

  it.each([1500, 2000, 3000])('reads %f Hz, above the highest note looked for, as no note and not as a lower one', (f) => {
    expect(detectPitch(tone(f, 2048, [1]), RATE)).toBeNull();
  });

  it('still finds a note near the top of the range, where a period is only a dozen samples', () => {
    expect(Math.abs(cents(detectPitch(tone(1000, 2048, [1]), RATE)!.frequency, 1000))).toBeLessThan(10);
  });

  it.each([30.87, 36.71, 41.2, 55, 61.74])("finds a bass's %f Hz within a couple of cents", (f) => {
    const pitch = detectPitch(tone(f), RATE);
    expect(pitch).not.toBeNull();
    expect(Math.abs(cents(pitch!.frequency, f))).toBeLessThan(2);
  });

  it('finds no note below the lowest it looks for, where it would otherwise read the lowest itself', () => {
    expect(detectPitch(tone(27), RATE)).toBeNull();
    expect(detectPitch(tone(22), RATE)).toBeNull();
  });

  it("doesn't name a note in a noisy room an octave or more too low", () => {
    for (const f of [82.41, 110, 146.83, 196]) {
      for (const first of [1, 2, 3, 4, 5]) {
        let seed = first;
        const noisy = tone(f).map((v) => {
          seed = (seed * 16807) % 2147483647;
          return v + 0.3 * (seed / 2147483647 - 0.5);
        });
        const pitch = detectPitch(noisy, RATE);
        expect(pitch).not.toBeNull();
        expect(Math.abs(cents(pitch!.frequency, f))).toBeLessThan(25);
      }
    }
  });

  it("doesn't jump an octave when the second harmonic is loudest", () => {
    const pitch = detectPitch(tone(98, 2048, [0.3, 1, 0.2]), RATE);
    expect(Math.abs(cents(pitch!.frequency, 98))).toBeLessThan(2);
  });

  it('hears a quietly played note, a few thousandths of full scale', () => {
    const pitch = detectPitch(tone(110).map((v) => v * 0.02), RATE);
    expect(pitch).not.toBeNull();
    expect(Math.abs(cents(pitch!.frequency, 110))).toBeLessThan(2);
    expect(pitch!.clarity).toBeGreaterThan(MIN_CLARITY);
  });

  it('hears nothing in silence or a whisper of noise', () => {
    expect(detectPitch(new Array(2048).fill(0), RATE)).toBeNull();
    let seed = 1;
    const hiss = Array.from({ length: 2048 }, () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647 - 0.5) * 0.01;
    });
    expect(detectPitch(hiss, RATE)).toBeNull();
  });

  it('finds no note in loud noise', () => {
    let seed = 7;
    const noise = Array.from({ length: 2048 }, () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    });
    expect(detectPitch(noise, RATE)).toBeNull();
  });
});

describe('noteOf', () => {
  it('names notes and how far off they are', () => {
    expect(noteOf(440)).toEqual({ name: 'A', octave: 4, cents: 0, target: 440 });
    expect(noteOf(445).cents).toBe(20);
    expect(noteOf(82.41)).toMatchObject({ name: 'E', octave: 2, cents: 0 });
    expect(noteOf(261.63)).toMatchObject({ name: 'C', octave: 4 });
    expect(noteOf(233.08)).toMatchObject({ name: 'Bb', octave: 3 });
    expect(noteOf(185)).toMatchObject({ name: 'F#', octave: 3 });
  });

  it('goes either way of the nearest note, never past half a semitone', () => {
    const flat = noteOf(440 * 2 ** (-0.49 / 12));
    expect(flat).toMatchObject({ name: 'A', cents: -49 });
    const sharp = noteOf(440 * 2 ** (0.51 / 12));
    expect(sharp).toMatchObject({ name: 'Bb', cents: -49 });
  });

  it('takes another A', () => {
    expect(noteOf(442, 442)).toMatchObject({ name: 'A', cents: 0 });
    expect(noteOf(440, 442).cents).toBe(-8);
  });
});

describe('steadyPitch', () => {
  it('ignores a stray reading on another note', () => {
    expect(steadyPitch([110, 110.4, 220, 110.2, 110.1])).toBeCloseTo(110.2);
  });

  it("doesn't show a note on one reading, so a pluck's first instant an octave low never reaches the screen", () => {
    expect(steadyPitch([55])).toBeNull();
    expect(steadyPitch([null, 55])).toBeNull();
    expect(steadyPitch([55, 110])).toBeNull();
    expect(steadyPitch([null, 55, 110.2])).toBeNull();
    expect(steadyPitch([55, 110, 110.3])).toBeCloseTo(110.3, 0);
  });

  it('keeps the note it had through one stray reading, and moves on once the next note repeats', () => {
    expect(steadyPitch([110, 110.2, 55])).toBeCloseTo(110.2);
    expect(steadyPitch([110, 110.2, 55, 55.1])).toBeCloseTo(55.1);
  });

  it("doesn't carry a note over a silence", () => {
    expect(steadyPitch([110, 110.2, null, 220])).toBeNull();
  });

  it('is nothing when the newest is nothing', () => {
    expect(steadyPitch([110, 110, null])).toBeNull();
  });
});

describe('reference pitch', () => {
  it('is kept as whole hertz from 430 to 450, 440 otherwise', () => {
    expect(tunerA4(442)).toBe(442);
    expect(tunerA4(441.6)).toBe(442);
    expect(tunerA4(400)).toBe(430);
    expect(tunerA4(500)).toBe(450);
    expect(tunerA4('442')).toBe(DEFAULT_A4);
    expect(tunerA4(undefined)).toBe(440);
    expect(parseSettings(JSON.stringify({ tunerA4: 432 })).tunerA4).toBe(432);
    expect(parseSettings(null).tunerA4).toBe(440);
  });

  it('names a note from it', () => {
    expect(noteOf(432, 432)).toMatchObject({ name: 'A', octave: 4, cents: 0 });
    expect(noteOf(440, 432).cents).toBe(32);
  });
});

describe("a guitar's strings", () => {
  const preset = (name: string) => TUNING_PRESETS.find((p) => p.name === name)!.tuning;

  it('are the open strings in their usual octaves', () => {
    expect(stringTargets(STANDARD_TUNING, 440).map((t) => `${t.name}${t.octave}`)).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(stringTargets(preset('Drop D'), 440).map((t) => `${t.name}${t.octave}`)).toEqual(['D2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(stringTargets(preset('DADGAD'), 440).map((t) => `${t.name}${t.octave}`)).toEqual(['D2', 'A2', 'D3', 'G3', 'A3', 'D4']);
    expect(stringTargets(preset('Half step down'), 440).map((t) => `${t.name}${t.octave}`)).toEqual(['Eb2', 'Ab2', 'C#3', 'F#3', 'Bb3', 'Eb4']);
    expect(stringTargets(STANDARD_TUNING, 440)[1].frequency).toBeCloseTo(110, 6);
    expect(stringTargets(STANDARD_TUNING, 432)[1].frequency).toBeCloseTo(108, 6);
  });

  it('marks the string a note is nearest, and how far off it is', () => {
    const targets = stringTargets(STANDARD_TUNING, 440);
    expect(nearestString(110, targets)).toEqual({ index: 1, cents: 0 });
    // A low E tuned down toward D is still the low string, sharp of its D in Drop D.
    expect(nearestString(82.41, stringTargets(preset('Drop D'), 440))).toEqual({ index: 0, cents: 200 });
    expect(nearestString(null, targets)).toBeNull();
    expect(nearestString(1000, targets)).toBeNull();
  });
});
