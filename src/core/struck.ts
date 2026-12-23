/**
 * The struck voices, Electric piano and Piano: a note is loudest as it's hit and fades while the key is
 * held, and a harder hit is brighter as well as louder. The other voices hold one wave for as long as the
 * key is down (`voiceWave`, src/core/synth.ts); these depend on how long ago the note began, so each note
 * keeps its own state here. Note tracks (`renderNotes`), synth versions and the live synth all play them from
 * this. Mirrored step for step by Struck.swift: change one, change the other
 * (tests/core/struck.test.ts reads the Swift, and modules/song-audio/check compares samples on a Mac).
 *
 * Everything that fades is multiplied down a sample at a time, and Piano's sines are turned a step at a time,
 * rather than worked out with `exp` and `sin` for every sample: Piano is ten sines a note, and a phone makes a
 * whole track of them.
 */

export type StruckVoice = 'electricPiano' | 'piano';

export const STRUCK_VOICES: readonly StruckVoice[] = ['electricPiano', 'piano'];

export function isStruck(voice: string): voice is StruckVoice {
  return (STRUCK_VOICES as readonly string[]).includes(voice);
}

/** How loud Piano's partials start, the note's own pitch first. */
export const PIANO_PARTIALS: readonly number[] = [1, 0.62, 0.38, 0.27, 0.16, 0.12, 0.07, 0.055, 0.035, 0.025];

/** How far Piano's partials are stretched sharp, as a string's stiffness does. */
export const PIANO_STRETCH = 0.0004;

/** Below this a part of a note is no longer heard and stops being worked out. */
export const STRUCK_QUIET = 0.00001;

/** Seconds a note takes to fall to about a third: `base` at middle C, longer below it and shorter above, as strings ring. */
const ring = (f: number, base: number) => base * Math.sqrt(261.6 / f);

/** What a level is multiplied by each sample to fall to about a third in `seconds`. */
const fall = (seconds: number, rate: number) => Math.exp(-1 / (seconds * rate));

/** 1 for a partial at `hz` that can be heard, down to 0 as it nears half the sample rate, where it would fold back as a wrong note. */
function heard(hz: number, rate: number): number {
  const scale = Math.min(1, rate / 44100);
  return Math.max(0, Math.min(1, (18000 * scale - hz) / (4000 * scale)));
}

/** One note of a struck voice, from the moment it's hit: `f` Hz, `velocity` 1 to 127. */
export class Struck {
  // Electric piano: a sine whose own pitch bends it (`bend`, the bark that mellows), and a short chime above.
  private phase = 0;
  private readonly step: number;
  private body = 0;
  private bodyFall = 1;
  private bend = 0;
  private bendFall = 1;
  private chime = 0;
  private chimeFall = 1;
  // Piano: for each partial, its sine and cosine, how far they turn a sample, and its fast and slow levels with their falls.
  private readonly partials: Float64Array[] = [];

  constructor(
    private readonly voice: StruckVoice,
    f: number,
    velocity: number,
    rate: number,
  ) {
    const v = Math.min(127, Math.max(1, velocity)) / 127;
    this.step = f / rate;
    if (voice === 'electricPiano') {
      const d = ring(f, 1.9);
      this.body = 1.05;
      this.bodyFall = fall(d, rate);
      this.bend = (0.25 + 1.1 * v * v) * heard(6 * f, rate);
      this.bendFall = fall(d * 0.3, rate);
      this.chime = 0.22 * v * v * heard(7 * f, rate);
      this.chimeFall = fall(0.09, rate);
      return;
    }
    const d = ring(f, 1.5);
    for (let n = 1; n <= PIANO_PARTIALS.length; n++) {
      const hz = n * f * Math.sqrt(1 + PIANO_STRETCH * n * n);
      const h = heard(hz, rate);
      if (h <= 0) break;
      const dn = d / (1 + 0.32 * (n - 1));
      const level = 1.25 * PIANO_PARTIALS[n - 1] * Math.pow(0.35 + 0.65 * v, (n - 1) * 0.45) * h;
      const turn = (2 * Math.PI * hz) / rate;
      this.partials.push(Float64Array.of(0, 1, Math.sin(turn), Math.cos(turn), 0.7 * level, 0.3 * level, fall(dn * 0.45, rate), fall(dn * 1.8, rate)));
    }
  }

  /** Writes the note's next `count` samples into `out` from its start, replacing what was there. */
  fill(out: Float64Array, count: number): void {
    if (this.voice === 'electricPiano') {
      let { phase, body, bend, chime } = this;
      const { step, bodyFall, bendFall, chimeFall } = this;
      for (let i = 0; i < count; i++) {
        const p = 2 * Math.PI * phase;
        let x = body * Math.sin(p + bend * Math.sin(p));
        if (chime > STRUCK_QUIET) x += chime * Math.sin(7 * p);
        out[i] = x;
        body *= bodyFall;
        bend *= bendFall;
        chime *= chimeFall;
        phase += step;
        if (phase >= 1) phase -= 1;
      }
      this.phase = phase;
      this.body = body;
      this.bend = bend;
      this.chime = chime;
      return;
    }
    out.fill(0, 0, count);
    for (const q of this.partials) {
      let sin = q[0];
      let cos = q[1];
      const turnSin = q[2];
      const turnCos = q[3];
      let fast = q[4];
      let slow = q[5];
      const fastFall = q[6];
      const slowFall = q[7];
      for (let i = 0; i < count && slow > STRUCK_QUIET; i++) {
        out[i] += (fast + slow) * sin;
        const next = sin * turnCos + cos * turnSin;
        cos = cos * turnCos - sin * turnSin;
        sin = next;
        fast *= fastFall;
        slow *= slowFall;
      }
      q[0] = sin;
      q[1] = cos;
      q[4] = fast;
      q[5] = slow;
    }
  }
}
