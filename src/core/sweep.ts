import { seeded } from './synth';

/**
 * The noise sweeps, Noise sweep up and Noise sweep down: hiss through a low-pass filter that opens (or
 * closes) over the note, for the build into a chorus or the fall after a crash. The sweep takes exactly as
 * long as the note, so one note drawn across four bars is a four-bar build. Its pitch isn't heard as one: a
 * higher note sweeps higher. Note tracks (`renderNotes`) and the live synth both play them from this.
 * Mirrored step for step by Sweep.swift: change one, change the other (tests/core/sweep.test.ts reads the
 * Swift, and modules/song-audio/check compares samples on a Mac).
 */

export type SweepVoice = 'noiseUp' | 'noiseDown';

export const SWEEP_VOICES: readonly SweepVoice[] = ['noiseUp', 'noiseDown'];

export function isSweep(voice: string): voice is SweepVoice {
  return (SWEEP_VOICES as readonly string[]).includes(voice);
}

/** Seconds a sweep takes on the live synth, which can't know how long a key will be held; it stays where it got to until the key comes up. */
export const LIVE_SWEEP = 2;

/** Where the filter is at the bright end for middle C, in Hz, and the least and most it can be for other notes. */
export const SWEEP_TOP = 11000;
export const SWEEP_TOP_LEAST = 1500;
export const SWEEP_TOP_MOST = 16000;
/** How many octaves below that the dark end is. */
export const SWEEP_OCTAVES = 5.5;
/** How much quieter the dark end is, in dB, on top of what the filter takes off. */
export const SWEEP_DIP = 9;
/** How much the filter rings where it cuts: 1 / Q. */
export const SWEEP_DAMPING = 0.6;
/** The bright end against the other voices, whose waves are tamer than noise. */
export const SWEEP_LEVEL = 0.7;
/** The filter moves every this many samples. */
export const SWEEP_STEP = 32;

/** One note of a sweep: MIDI `pitch`, `length` samples from one end to the other. */
export class Sweep {
  private readonly random: () => number;
  private readonly top: number;
  private readonly length: number;
  private k = 0;
  private level = 0;
  // A trapezoidal state-variable filter: its two states and what each sample's step multiplies by.
  private s1 = 0;
  private s2 = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;

  constructor(
    private readonly voice: SweepVoice,
    pitch: number,
    length: number,
    private readonly rate: number,
  ) {
    // Its own noise for each pitch, so a chord of them is wider rather than just louder, and the same every time.
    this.random = seeded(1000 + pitch);
    this.top = Math.min(SWEEP_TOP_MOST, Math.max(SWEEP_TOP_LEAST, SWEEP_TOP * Math.pow(2, (pitch - 60) / 12)));
    this.length = Math.max(1, length);
  }

  /** Writes the note's next `count` samples into `out` from its start, replacing what was there. */
  fill(out: Float64Array, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.k % SWEEP_STEP === 0) {
        const along = Math.min(1, this.k / this.length);
        const dark = this.voice === 'noiseUp' ? 1 - along : along;
        const g = Math.tan((Math.PI * Math.min(this.top * Math.pow(2, -SWEEP_OCTAVES * dark), this.rate * 0.4)) / this.rate);
        this.a1 = 1 / (1 + g * (g + SWEEP_DAMPING));
        this.a2 = g * this.a1;
        this.a3 = g * this.a2;
        this.level = SWEEP_LEVEL * Math.pow(10, (-SWEEP_DIP * dark) / 20);
      }
      const v3 = this.random() * 2 - 1 - this.s2;
      const v1 = this.a1 * this.s1 + this.a2 * v3;
      const v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
      this.s1 = 2 * v1 - this.s1;
      this.s2 = 2 * v2 - this.s2;
      out[i] = v2 * this.level;
      this.k++;
    }
  }
}
