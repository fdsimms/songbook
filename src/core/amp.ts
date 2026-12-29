/**
 * A guitar amp and its speaker cabinet, for a guitar plugged straight into an audio interface: on a track (an effect
 * in its chain, src/core/effects.ts) and on the Guitar tab, where it's played live (src/core/guitar.ts).
 *
 * How, in the order a real one does it:
 *
 * 1. A high-pass takes the boom off the low strings before anything distorts, and a wide boost around `FOCUS_AT` pushes
 *    the middle into the distortion, as the overdrive pedal in front of a loud amp does. Clean gets next to none of it.
 * 2. Two tube stages: each turns the sound up and rounds it off with a lopsided soft curve (`stage`), with a high-pass
 *    and a gentle low-pass between them, so the first one's fizz isn't distorted again. Drive is how far the first
 *    turns it up.
 * 3. The tone stack: Bass, Mid and Treble, each up to `TONE_MOST` dB either way, flat at the middle.
 * 4. The power stage, a third curve, milder.
 * 5. The cabinet: a speaker plays next to nothing above `cabTop` and under `CAB_LOW`, with a thump, a dip and a bite
 *    where a 12-inch guitar speaker has them. Without it a distorted guitar is a wasp in a jar.
 * 6. Volume.
 *
 * Steps 2 to 4 run at four times the sample rate (`AMP_TAPS` up and down again), so the harmonics made above hearing
 * are filtered away and not folded back down as a harsh edge. That costs a fixed delay of `AMP_DELAY` samples (half a
 * millisecond), reported beside the plugins' (`pluginLatency`) as Saturation's is.
 *
 * Distorting a sound makes it louder, and a louder sound is taken for a better one. So each amp is turned down by what
 * brings a plucked string out at `AMP_LEVEL` wherever its Drive is (`LEVEL`), and turning Drive up changes the tone
 * without turning the guitar up.
 *
 * What the engine is sent is every number the sound is made from (`ampValues`), in the order `AMP_VALUES` names them.
 * modules/song-audio/ios/Amp.swift (`AmpKernel.process`) runs `amplify` on every sample with those numbers and keeps
 * none of its own but `AMP_TAPS`. Change one, change the other: nothing compiles or runs the Swift but a device build
 * and the check in modules/song-audio/check.
 */

export const AMP_KINDS = ['clean', 'crunch', 'lead'] as const;
export type AmpKind = (typeof AMP_KINDS)[number];
export const AMP_KIND_LABEL: Record<AmpKind, string> = { clean: 'Clean', crunch: 'Crunch', lead: 'Lead' };
/** What each amp does, for the label's mark. */
export const AMP_KIND_ABOUT: Record<AmpKind, string> = {
  clean: 'Clear, and it only starts to break up with Drive turned up or when you play hard.',
  crunch: 'Distorts when you play hard and cleans up when you play softly.',
  lead: 'Heavily distorted, and notes ring on.',
};

/** An amp's knobs, each 0 to 1. Bass, Mid and Treble are flat at 0.5, and Volume there is as loud as Tinpan sets it. */
export interface Amp {
  on: boolean;
  kind: AmpKind;
  drive: number;
  bass: number;
  mid: number;
  treble: number;
  volume: number;
}

export const AMP_KNOBS = ['drive', 'bass', 'mid', 'treble', 'volume'] as const;
export type AmpKnob = (typeof AMP_KNOBS)[number];
export const AMP_KNOB_LABEL: Record<AmpKnob, string> = { drive: 'Drive', bass: 'Bass', mid: 'Mid', treble: 'Treble', volume: 'Volume' };

/** Where the amp starts when it's turned on: Crunch, which is what most people mean by an amp. */
export const AMP_START: Omit<Amp, 'on'> = { kind: 'crunch', drive: 0.5, bass: 0.5, mid: 0.5, treble: 0.5, volume: 0.5 };

/** An amp as read from a song file: on only when it says so, and every knob within 0 to 1. */
export function parseAmp(raw: unknown, fallback: Amp): Amp {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const knob = (k: AmpKnob) => (typeof r[k] === 'number' && Number.isFinite(r[k]) ? Math.min(1, Math.max(0, r[k] as number)) : fallback[k]);
  return {
    on: r.on === true,
    kind: AMP_KINDS.find((k) => k === r.kind) ?? fallback.kind,
    drive: knob('drive'),
    bass: knob('bass'),
    mid: knob('mid'),
    treble: knob('treble'),
    volume: knob('volume'),
  };
}

/** How far Bass, Mid and Treble go either way, in dB. */
export const TONE_MOST = 12;
/** How far Volume turns the amp up at full, in dB. All the way down is silent. */
export const VOLUME_MOST = 12;

/** What an amp is made of. Drive goes in a straight line between the two numbers of `drive`; the rest stay put. */
interface AmpCharacter {
  /** The high-pass in front, in Hz. */
  tight: number;
  /** The push at `FOCUS_AT` in front, in dB. */
  focus: number;
  /** How far the first stage turns the sound up with Drive at nothing and at full, in dB. */
  drive: readonly [number, number];
  /** How far the second stage and the power stage do, in dB. */
  second: number;
  power: number;
  /** How lopsided the two tube stages' curves are, which adds the even harmonics. */
  bias: readonly [number, number];
  /** The high-pass and low-pass between the two, in Hz. */
  couple: number;
  smooth: number;
  /** The speaker's top, in Hz, and its bite at `CAB_BITE_AT`, in dB. */
  cabTop: number;
  bite: number;
}

const CHARACTER: Record<AmpKind, AmpCharacter> = {
  clean: { tight: 40, focus: 1, drive: [-4, 20], second: 0, power: -3, bias: [0.25, 0.12], couple: 30, smooth: 9000, cabTop: 5600, bite: 3 },
  crunch: { tight: 80, focus: 5, drive: [10, 36], second: 5, power: 0, bias: [0.3, 0.2], couple: 80, smooth: 6500, cabTop: 5000, bite: 4 },
  lead: { tight: 100, focus: 7, drive: [24, 50], second: 13, power: 1, bias: [0.35, 0.2], couple: 120, smooth: 5200, cabTop: 4700, bite: 4 },
};

/** How loud a plucked string comes out of every amp with Volume in the middle (its average level, RMS), and how loud it goes in at its loudest moment. */
export const AMP_LEVEL = 0.08;
export const PLUCKED = 0.25;

/**
 * How far each amp is turned down, in dB, with Drive at 0, a quarter, a half, three quarters and full: what brings the
 * plucked string of tests/core/amp.test.ts out at `AMP_LEVEL`. Written out since working it out runs the amp for
 * seconds of sound, too slow for the phone; the test works it out again and fails when a number above has changed.
 */
export const LEVEL: Record<AmpKind, readonly number[]> = {
  clean: [13.5, 7.6, 2, -3.1, -7.3],
  crunch: [-6.8, -10.8, -13.9, -16.1, -17.4],
  lead: [-17.8, -18.8, -19.1, -19.1, -19],
};

/** `LEVEL` at any Drive, straight between the ones it lists. */
export function ampLevel(kind: AmpKind, drive: number): number {
  const at = Math.min(1, Math.max(0, drive)) * (LEVEL[kind].length - 1);
  const i = Math.min(LEVEL[kind].length - 2, Math.floor(at));
  return LEVEL[kind][i] + (LEVEL[kind][i + 1] - LEVEL[kind][i]) * (at - i);
}

/** The gain Volume gives, 1 in the middle. */
export function volumeGain(volume: number): number {
  const v = Math.min(1, Math.max(0, volume)) / 0.5;
  return Math.pow(v, VOLUME_MOST / (20 * Math.log10(2)));
}

/** Where the push in front of the drive is, and how wide. */
const FOCUS_AT = 750;
const FOCUS_Q = 0.6;
const BASS_AT = 130;
const MID_AT = 620;
const MID_Q = 0.75;
const TREBLE_AT = 2400;
/** The cabinet: its bottom, its thump, its dip and its bite, each in Hz, with how much and how wide. */
const CAB_LOW = 75;
const CAB_THUMP = { at: 115, db: 3, q: 1.1 };
const CAB_DIP = { at: 420, db: -3, q: 0.9 };
const CAB_BITE_AT = 2900;
const CAB_BITE_Q = 1.2;
/** A high-pass or low-pass with no bump at its corner. */
const FLAT_Q = Math.SQRT1_2;
/** The two halves of a fourth-order low-pass with no bump (Butterworth), for the speaker's steep top. */
const STEEP_Q = [0.5412, 1.3066] as const;

/** The numbers an amp's sound is made from, in the order the engine is sent them. Frequencies in Hz, gains in dB (but the last, a plain gain). */
export const AMP_VALUES = [
  'tightAt', 'tightQ',
  'focusAt', 'focusDb', 'focusQ',
  'firstDb', 'firstBias',
  'coupleAt', 'smoothAt',
  'secondDb', 'secondBias',
  'bassAt', 'bassDb',
  'midAt', 'midDb', 'midQ',
  'trebleAt', 'trebleDb',
  'powerDb',
  'cabLowAt', 'cabLowQ',
  'thumpAt', 'thumpDb', 'thumpQ',
  'dipAt', 'dipDb', 'dipQ',
  'biteAt', 'biteDb', 'biteQ',
  'topAt', 'topQ1', 'topQ2',
  'out',
] as const;
type AmpValue = (typeof AMP_VALUES)[number];
export type AmpNumbers = Record<AmpValue, number>;

const round = (v: number, places = 4) => Math.round(v * 10 ** places) / 10 ** places;

/** Every number of `amp`'s sound, by name. */
export function ampNumbers(amp: Omit<Amp, 'on'>): AmpNumbers {
  const c = CHARACTER[amp.kind];
  const tone = (v: number) => (Math.min(1, Math.max(0, v)) - 0.5) * 2 * TONE_MOST;
  return {
    tightAt: c.tight, tightQ: FLAT_Q,
    focusAt: FOCUS_AT, focusDb: c.focus, focusQ: FOCUS_Q,
    firstDb: c.drive[0] + (c.drive[1] - c.drive[0]) * Math.min(1, Math.max(0, amp.drive)), firstBias: c.bias[0],
    coupleAt: c.couple, smoothAt: c.smooth,
    secondDb: c.second, secondBias: c.bias[1],
    bassAt: BASS_AT, bassDb: tone(amp.bass),
    midAt: MID_AT, midDb: tone(amp.mid), midQ: MID_Q,
    trebleAt: TREBLE_AT, trebleDb: tone(amp.treble),
    powerDb: c.power,
    cabLowAt: CAB_LOW, cabLowQ: FLAT_Q,
    thumpAt: CAB_THUMP.at, thumpDb: CAB_THUMP.db, thumpQ: CAB_THUMP.q,
    dipAt: CAB_DIP.at, dipDb: CAB_DIP.db, dipQ: CAB_DIP.q,
    biteAt: CAB_BITE_AT, biteDb: c.bite, biteQ: CAB_BITE_Q,
    topAt: c.cabTop, topQ1: STEEP_Q[0], topQ2: STEEP_Q[1],
    out: Math.pow(10, ampLevel(amp.kind, amp.drive) / 20) * volumeGain(amp.volume),
  };
}

/** What the engine's amp unit takes (`AmpUnit.set`). */
export interface NativeAmp {
  ampOn: boolean;
  /** `ampNumbers` in the order of `AMP_VALUES`. */
  ampValues: number[];
}

export function nativeAmp(amp: Amp): NativeAmp {
  const n = ampNumbers(amp);
  return { ampOn: amp.on, ampValues: AMP_VALUES.map((k) => round(n[k], 5)) };
}

/** How many times the sample rate the curves run at. */
export const AMP_OVER = 4;
const TAP_COUNT = 97;
const MIDDLE = (TAP_COUNT - 1) / 2;

/**
 * The low-pass used going up to four times the rate and back down: a Blackman-windowed sinc cut at the track's own
 * top, each of its four phases scaled to add up to a quarter, so a steady level going up passes exactly as it is.
 */
export const AMP_TAPS: readonly number[] = (() => {
  const taps = Array.from({ length: TAP_COUNT }, (_, j) => {
    const k = (j - MIDDLE) / AMP_OVER;
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * j) / (TAP_COUNT - 1)) + 0.08 * Math.cos((4 * Math.PI * j) / (TAP_COUNT - 1));
    return (k === 0 ? 1 : Math.sin(Math.PI * k) / (Math.PI * k)) * w;
  });
  const sums = Array.from({ length: AMP_OVER }, (_, phase) => taps.reduce((sum, t, j) => (j % AMP_OVER === phase ? sum + t : sum), 0));
  return taps.map((t, j) => t / (sums[j % AMP_OVER] * AMP_OVER));
})();

/** The delay oversampling adds, in samples at the track's own rate: half the filter's length, twice over, at four times the rate. */
export const AMP_DELAY = (2 * MIDDLE) / AMP_OVER;

/** A filter's numbers with a0 divided out: what comes out is b0 x + b1 x1 + b2 x2 - a1 y1 - a2 y2 (Robert Bristow-Johnson's cookbook). */
type Coefficients = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];

function normalized(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Coefficients {
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

/** The angle of `hz` at `rate`, kept under the top of what the rate holds. */
const angle = (hz: number, rate: number) => (2 * Math.PI * Math.min(hz, rate * 0.45)) / rate;

function highPass(hz: number, q: number, rate: number): Coefficients {
  const w = angle(hz, rate);
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  return normalized((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, -2 * c, 1 - alpha);
}

function lowPass(hz: number, q: number, rate: number): Coefficients {
  const w = angle(hz, rate);
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  return normalized((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + alpha, -2 * c, 1 - alpha);
}

function peak(hz: number, db: number, q: number, rate: number): Coefficients {
  const w = angle(hz, rate);
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  const a = Math.pow(10, db / 40);
  return normalized(1 + alpha * a, -2 * c, 1 - alpha * a, 1 + alpha / a, -2 * c, 1 - alpha / a);
}

/** A shelf with the cookbook's slope of 1: `low` under `hz`, or over it. */
function shelf(hz: number, db: number, rate: number, low: boolean): Coefficients {
  const w = angle(hz, rate);
  const c = Math.cos(w) * (low ? 1 : -1);
  const a = Math.pow(10, db / 40);
  const beta = 2 * Math.sqrt(a) * Math.sin(w) * Math.SQRT1_2;
  const sign = low ? 1 : -1;
  return normalized(a * (a + 1 - (a - 1) * c + beta), sign * 2 * a * (a - 1 - (a + 1) * c), a * (a + 1 - (a - 1) * c - beta), a + 1 + (a - 1) * c + beta, sign * -2 * (a - 1 + (a + 1) * c), a + 1 + (a - 1) * c - beta);
}

/** One filter's memory (transposed direct form 2). */
class Filter {
  private z1 = 0;
  private z2 = 0;
  constructor(private readonly c: Coefficients) {}
  run(x: number): number {
    const y = this.c[0] * x + this.z1;
    this.z1 = this.c[1] * x - this.c[3] * y + this.z2;
    this.z2 = this.c[2] * x - this.c[4] * y;
    return y;
  }
}

/** A tube stage's curve: slope 1 at silence, rounded off sooner on one side than the other by `bias`. */
export function stage(x: number, bias: number): number {
  const t = Math.tanh(bias);
  return (Math.tanh(x + bias) - t) / (1 - t * t);
}

/**
 * Plays `channels` (each a channel's samples at `rate`) through an amp set to `values` (`nativeAmp`'s) and returns new
 * ones, `AMP_DELAY` samples late. Mirrored, step for step, by `AmpKernel.process` in modules/song-audio/ios/Amp.swift.
 */
export function amplify(channels: readonly Float32Array[], rate: number, values: readonly number[]): Float32Array[] {
  const v = Object.fromEntries(AMP_VALUES.map((k, i) => [k, values[i]])) as AmpNumbers;
  const over = rate * AMP_OVER;
  const first = Math.pow(10, v.firstDb / 20);
  const second = Math.pow(10, v.secondDb / 20);
  const power = Math.pow(10, v.powerDb / 20);
  // The one-pole filters between the tube stages.
  const couple = Math.exp((-2 * Math.PI * v.coupleAt) / over);
  const smooth = Math.exp((-2 * Math.PI * v.smoothAt) / over);
  const inputs = (TAP_COUNT + AMP_OVER - 1) / AMP_OVER;
  return channels.map((input) => {
    const out = new Float32Array(input.length);
    const front = [new Filter(highPass(v.tightAt, v.tightQ, rate)), new Filter(peak(v.focusAt, v.focusDb, v.focusQ, rate))];
    const tone = [new Filter(shelf(v.bassAt, v.bassDb, over, true)), new Filter(peak(v.midAt, v.midDb, v.midQ, over)), new Filter(shelf(v.trebleAt, v.trebleDb, over, false))];
    const cab = [
      new Filter(highPass(v.cabLowAt, v.cabLowQ, rate)),
      new Filter(peak(v.thumpAt, v.thumpDb, v.thumpQ, rate)),
      new Filter(peak(v.dipAt, v.dipDb, v.dipQ, rate)),
      new Filter(peak(v.biteAt, v.biteDb, v.biteQ, rate)),
      new Filter(lowPass(v.topAt, v.topQ1, rate)),
      new Filter(lowPass(v.topAt, v.topQ2, rate)),
    ];
    // The latest samples in, newest first, and the latest at four times the rate, newest first.
    const ins = new Float64Array(inputs);
    const ups = new Float64Array(TAP_COUNT);
    // What the high-pass and low-pass between the stages hold.
    let slow = 0;
    let soft = 0;
    for (let i = 0; i < input.length; i++) {
      let x = input[i];
      for (const f of front) x = f.run(x);
      ins.copyWithin(1, 0, inputs - 1);
      ins[0] = x;
      let down = 0;
      for (let phase = 0; phase < AMP_OVER; phase++) {
        let up = 0;
        for (let j = phase; j < TAP_COUNT; j += AMP_OVER) up += AMP_TAPS[j] * ins[(j - phase) / AMP_OVER];
        let y = stage(first * AMP_OVER * up, v.firstBias);
        slow = couple * slow + (1 - couple) * y;
        y -= slow;
        soft = smooth * soft + (1 - smooth) * y;
        y = stage(second * soft, v.secondBias);
        for (const f of tone) y = f.run(y);
        y = Math.tanh(power * y);
        ups.copyWithin(1, 0, TAP_COUNT - 1);
        ups[0] = y;
        // The filter is read once the first of the four is in, which makes the delay a whole number of samples.
        if (phase === 0) for (let j = 0; j < TAP_COUNT; j++) down += AMP_TAPS[j] * ups[j];
      }
      for (const f of cab) down = f.run(down);
      out[i] = v.out * down;
    }
    return out;
  });
}
