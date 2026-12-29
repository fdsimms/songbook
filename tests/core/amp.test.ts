import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AMP_DELAY, AMP_KINDS, AMP_KNOBS, AMP_LEVEL, AMP_OVER, AMP_START, AMP_TAPS, AMP_VALUES, ampLevel, ampNumbers, amplify, LEVEL, nativeAmp, parseAmp, PLUCKED, stage, volumeGain, type Amp } from '../../src/core/amp';
import { pluck, rms } from '../support/pluck';

const RATE = 44100;
const amp = (changes: Partial<Amp> = {}): Amp => ({ on: true, ...AMP_START, ...changes });
const played = (x: Float32Array, a: Amp, rate = RATE) => amplify([x], rate, nativeAmp(a).ampValues)[0];

function sine(hz: number, level: number, seconds = 0.5, rate = RATE): Float32Array {
  return Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => level * Math.sin((2 * Math.PI * hz * i) / rate));
}

/** How loud the `hz` part of the second half of `x` is. */
function partial(x: Float32Array, hz: number, rate = RATE): number {
  const from = Math.floor(x.length / 2);
  let s = 0;
  let c = 0;
  for (let i = from; i < x.length; i++) {
    s += x[i] * Math.sin((2 * Math.PI * hz * i) / rate);
    c += x[i] * Math.cos((2 * Math.PI * hz * i) / rate);
  }
  return (2 * Math.hypot(s, c)) / (x.length - from);
}

/** How much of a note is harmonics the amp added, against the note itself. */
function grit(a: Amp, level: number): number {
  const out = played(sine(220, level), a);
  return Math.hypot(...[2, 3, 4, 5, 6, 7].map((n) => partial(out, 220 * n))) / partial(out, 220);
}

describe('parseAmp', () => {
  const fallback = amp({ on: false });
  it('reads a saved amp, falling back for what is missing or out of range', () => {
    expect(parseAmp(undefined, fallback)).toEqual(fallback);
    expect(parseAmp({ on: true, kind: 'lead', drive: 2, bass: -1, mid: 0.4, treble: 'x' }, fallback)).toEqual({ on: true, kind: 'lead', drive: 1, bass: 0, mid: 0.4, treble: 0.5, volume: 0.5 });
    expect(parseAmp({ on: 'yes', kind: 'metal' }, fallback)).toEqual(fallback);
  });
});

describe('nativeAmp', () => {
  it('sends every number of the sound, in one order', () => {
    const { ampOn, ampValues } = nativeAmp(amp());
    expect(ampOn).toBe(true);
    expect(ampValues).toHaveLength(AMP_VALUES.length);
    expect(ampValues.every(Number.isFinite)).toBe(true);
    expect(ampValues[AMP_VALUES.indexOf('firstDb')]).toBeCloseTo(ampNumbers(amp()).firstDb, 4);
  });

  it('has the engine keep as many numbers, in the same order', () => {
    // Amp.swift reads them by position: a number moved here and not there is a different amp, with no error.
    const swift = readFileSync(`${__dirname}/../../modules/song-audio/ios/Amp.swift`, 'utf8');
    const names = /enum Value: Int, CaseIterable \{([\s\S]*?)\n {2}\}/.exec(swift)?.[1].match(/\b[a-z]\w*\b/g)?.filter((w) => w !== 'case');
    expect(names).toEqual([...AMP_VALUES]);
  });

  it('is flat with the tone knobs in the middle', () => {
    const n = ampNumbers(amp());
    expect([n.bassDb, n.midDb, n.trebleDb]).toEqual([0, 0, 0]);
  });
});

describe('volume', () => {
  it('is as set in the middle, silent at nothing and 12 dB louder at full', () => {
    expect(volumeGain(0.5)).toBe(1);
    expect(volumeGain(0)).toBe(0);
    expect(20 * Math.log10(volumeGain(1))).toBeCloseTo(12, 6);
  });
});

describe('the levels written out', () => {
  // What each amp plays a plucked low string, middle string and high string at, on average.
  const strings = [82.41, 146.83, 246.94].map((hz) => pluck(hz, 1, RATE, PLUCKED));
  it.each(AMP_KINDS)('bring a plucked string out of %s as loud wherever Drive is', (kind) => {
    for (const drive of [0, 0.25, 0.5, 0.75, 1]) {
      const outs = amplify(strings, RATE, nativeAmp(amp({ kind, drive })).ampValues);
      const loud = Math.sqrt(outs.reduce((sum, o) => sum + rms(o) ** 2, 0) / outs.length);
      // Fails when a number in amp.ts changes the sound: put what's off here on LEVEL.
      expect(Math.abs(20 * Math.log10(loud / AMP_LEVEL)), `${kind} at ${drive} is off by ${(20 * Math.log10(loud / AMP_LEVEL)).toFixed(1)} dB`).toBeLessThan(0.15);
    }
  }, 20_000);

  it('go straight between the ones listed', () => {
    expect(ampLevel('crunch', 0)).toBe(LEVEL.crunch[0]);
    expect(ampLevel('crunch', 1)).toBe(LEVEL.crunch[4]);
    expect(ampLevel('crunch', 0.375)).toBeCloseTo((LEVEL.crunch[1] + LEVEL.crunch[2]) / 2, 9);
  });
});

describe('stage', () => {
  it('leaves silence silent and quiet sound as it is', () => {
    for (const bias of [0, 0.3]) {
      expect(stage(0, bias)).toBe(0);
      expect(stage(0.0001, bias) / 0.0001).toBeCloseTo(1, 3);
    }
  });

  it('rounds one side off sooner than the other', () => {
    expect(stage(3, 0.3)).toBeLessThan(Math.abs(stage(-3, 0.3)));
  });
});

describe('amplify', () => {
  it('is nearly clean on Clean, and more distorted on Crunch and on Lead', () => {
    const [clean, crunch, lead] = AMP_KINDS.map((kind) => grit(amp({ kind, drive: 0.3 }), 0.1));
    expect(clean).toBeLessThan(0.06);
    expect(crunch).toBeGreaterThan(clean * 2);
    expect(lead).toBeGreaterThan(crunch);
  });

  it('distorts more with Drive up, and when played harder', () => {
    for (const kind of ['clean', 'crunch'] as const) {
      expect(grit(amp({ kind, drive: 0.9 }), 0.1)).toBeGreaterThan(grit(amp({ kind, drive: 0.1 }), 0.1) * 1.5);
      expect(grit(amp({ kind, drive: 0.2 }), 0.3)).toBeGreaterThan(grit(amp({ kind, drive: 0.2 }), 0.02) * 1.5);
    }
  });

  it.each([
    ['bass', 100],
    ['mid', 620],
    ['treble', 4000],
  ] as const)('turns the %s up and down', (knob, hz) => {
    const at = (v: number) => partial(played(sine(hz, 0.001), amp({ kind: 'clean', drive: 0, [knob]: v })), hz);
    expect(20 * Math.log10(at(1) / at(0.5))).toBeGreaterThan(5);
    expect(20 * Math.log10(at(0) / at(0.5))).toBeLessThan(-5);
  });

  it('plays next to nothing a guitar speaker would not', () => {
    const at = (hz: number) => partial(played(sine(hz, 0.001), amp({ kind: 'clean', drive: 0 })), hz);
    expect(20 * Math.log10(at(12000) / at(1000))).toBeLessThan(-30);
    expect(20 * Math.log10(at(30) / at(1000))).toBeLessThan(-15);
  });

  it('leaves no offset, and silence silent', () => {
    const out = played(sine(220, 0.4), amp({ kind: 'lead', drive: 1 }));
    // Over whole cycles, at the end.
    const tail = out.subarray(out.length - Math.round((RATE / 220) * 40));
    expect(Math.abs(tail.reduce((s, v) => s + v, 0) / tail.length)).toBeLessThan(0.002);
    expect(played(new Float32Array(500), amp({ kind: 'lead', drive: 1 })).every((v) => v === 0)).toBe(true);
  });

  it('comes out AMP_DELAY samples late, and no more', () => {
    // Wide open, so the tone filters don't smear a click: the tap filters alone, up and back down.
    const at = (2 * (AMP_TAPS.length - 1)) / 2 / AMP_OVER;
    expect(AMP_DELAY).toBe(at);
    expect(Number.isInteger(AMP_DELAY)).toBe(true);
    const click = new Float32Array(200);
    click[0] = 0.0001;
    const wide = nativeAmp(amp({ kind: 'clean', drive: 0 })).ampValues.slice();
    const set = (name: (typeof AMP_VALUES)[number], v: number) => (wide[AMP_VALUES.indexOf(name)] = v);
    for (const flat of ['focusDb', 'thumpDb', 'dipDb', 'biteDb', 'secondDb', 'powerDb', 'firstDb'] as const) set(flat, 0);
    for (const low of ['tightAt', 'coupleAt', 'cabLowAt'] as const) set(low, 1);
    set('smoothAt', 80000);
    set('topAt', 19000);
    const [out] = amplify([click], RATE, wide);
    const loudest = out.reduce((best, v, i) => (Math.abs(v) > Math.abs(out[best]) ? i : best), 0);
    expect(Math.abs(loudest - AMP_DELAY)).toBeLessThanOrEqual(1);
  });

  it("folds next to nothing back down where it can be heard", () => {
    // The harmonics of a high note, 1240 Hz, land on whole multiples of it. At four times 48 kHz the 155th, 192.2 kHz,
    // folds to 200 Hz and the 154th to 1040. Run at 48 kHz alone, the 39th (48.36 kHz) folds to 360.
    const rate = 48000;
    const note = sine(1240, 0.2, 0.5, rate);
    const out = played(note, amp({ kind: 'lead', drive: 0.6 }), rate);
    for (const hz of [200, 360, 1040]) expect(20 * Math.log10(partial(out, hz, rate) / partial(out, 1240, rate))).toBeLessThan(-45);
  });

  it('plays each channel on its own', () => {
    const left = sine(220, 0.2, 0.1);
    const [l, r] = amplify([left, new Float32Array(left.length)], RATE, nativeAmp(amp()).ampValues);
    expect(rms(l)).toBeGreaterThan(0.01);
    expect(rms(r)).toBe(0);
  });

  it('stays within what a recording holds on every amp with every knob in the middle, played twice as hard', () => {
    for (const kind of AMP_KINDS) {
      const out = played(pluck(110, 0.4, RATE, PLUCKED * 2), amp({ kind }));
      expect(out.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(1);
    }
  });

  it('passes a steady level going up just as it is, on every phase', () => {
    for (let phase = 0; phase < AMP_OVER; phase++) {
      expect(AMP_TAPS.filter((_, j) => j % AMP_OVER === phase).reduce((a, b) => a + b, 0)).toBeCloseTo(1 / AMP_OVER, 12);
    }
  });

  it('has a knob for each of its settings', () => {
    expect(Object.keys(amp()).sort()).toEqual(['kind', 'on', ...AMP_KNOBS].sort());
  });
});
