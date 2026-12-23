import { PER_NOTE, softClip, velocityGain } from './noteSound';
import { isStruck, Struck } from './struck';
import { isSweep, LIVE_SWEEP, Sweep } from './sweep';
import { OUTPUT_RATE, noteFrequency, voiceShape, voiceWave, warmSteps, WARM_PHASES, type SynthVoice } from './synth';

/**
 * The synth a Keys track is played on live: notes start when a key goes down and stop when it comes up,
 * instead of being made into a take ahead of time. The engine's own instrument unit (Synth.swift,
 * `SynthKernel`) runs `LiveSynth.render` step for step, which is where it's tested. Change one, change the
 * other.
 *
 * It plays a held note exactly as `renderNotes` (src/core/noteSound.ts) plays the same note from a note
 * track, sample for sample, so what's heard while playing is what the track plays back once the notes are
 * written down: the same wave (`voiceWave`), the same linear attack and release (`voiceShape`), the same
 * loudness for a velocity (`PER_NOTE`, `velocityGain`), the same one-pole low-pass, its state carried
 * from one block to the next, and the same rounding off of a dense chord (`softClip`), sample by sample.
 * Two things differ. A noise sweep takes `LIVE_SWEEP` seconds, where a track's takes the note's length
 * (src/core/sweep.ts). And, only at the edge, a note let go before its attack has finished falls away from the
 * level it reached; `renderNotes` shortens the attack to half the note instead, since it knows the note's
 * length up front.
 */

/**
 * Notes that can sound at once. A seventeenth takes the place of the one let go longest ago, or else the
 * oldest held only by the sustain pedal, or else the oldest key still down (`noteOn`).
 */
export const MAX_VOICES = 16;

/** How long a note whose place another took takes to fall silent, in seconds: short, but not a click. */
export const STEAL_RELEASE = 0.005;

/** One note sounding. Its envelope is a count of samples since it started (`k`) and, once let go, since then (`r`). */
interface Voice {
  pitch: number;
  /** The synth voice it began on, which it keeps when another is picked while it sounds. */
  voice: SynthVoice;
  /** Its state on a struck voice (src/core/struck.ts) or a noise sweep (src/core/sweep.ts); null on one that holds its wave. */
  made: Struck | Sweep | null;
  gain: number;
  dt: number;
  dtLow: number;
  dtHigh: number;
  p0: number;
  p1: number;
  p2: number;
  k: number;
  /** The level the note had when it was let go, or null while it's held. */
  from: number | null;
  r: number;
  /** Which note started first, for taking a voice's place. */
  order: number;
  /** Let go while the sustain pedal was down: it sounds on until the pedal comes up. */
  sustained: boolean;
  /** Another note took its place: it falls away over `STEAL_RELEASE` instead of the voice's release. */
  stolen: boolean;
}

/** The voice in `pool` that started first, or null when there's none. */
function oldest(pool: readonly Voice[]): Voice | null {
  let found: Voice | null = null;
  for (const v of pool) if (!found || v.order < found.order) found = v;
  return found;
}

export class LiveSynth {
  private voices: Voice[] = [];
  private started = 0;
  private y = 0;
  private pedalDown = false;
  /** The next samples of a struck note or a sweep. */
  private block = new Float64Array(0);
  private attack: number;
  private release: number;
  private steal: number;
  private lowPassA: number;

  constructor(
    private voice: SynthVoice,
    private readonly rate = OUTPUT_RATE,
  ) {
    const shape = voiceShape(voice);
    this.attack = Math.max(1, Math.round(shape.attack * rate));
    this.release = Math.max(1, Math.round(shape.release * rate));
    this.steal = Math.max(1, Math.round(STEAL_RELEASE * rate));
    this.lowPassA = shape.lowPass > 0 ? 1 - Math.exp((-2 * Math.PI * shape.lowPass) / rate) : 0;
  }

  /** The voice notes play on. Notes already sounding finish on the old one's wave. */
  setVoice(voice: SynthVoice): void {
    if (voice === this.voice) return;
    const shape = voiceShape(voice);
    this.voice = voice;
    this.attack = Math.max(1, Math.round(shape.attack * this.rate));
    this.release = Math.max(1, Math.round(shape.release * this.rate));
    this.lowPassA = shape.lowPass > 0 ? 1 - Math.exp((-2 * Math.PI * shape.lowPass) / this.rate) : 0;
  }

  /** How many notes are sounding, held or falling away, not counting one whose place another note took. */
  get sounding(): number {
    return this.voices.filter((v) => !v.stolen).length;
  }

  /** The pitches sounding, as `sounding` counts them, lowest first. */
  get pitches(): number[] {
    return this.voices
      .filter((v) => !v.stolen)
      .map((v) => v.pitch)
      .sort((a, b) => a - b);
  }

  /**
   * Starts `pitch` (a MIDI number) at `velocity` (1 to 127). The same pitch already sounding is let go
   * first, pedal or not, as a piano's key struck again.
   */
  noteOn(pitch: number, velocity: number): void {
    this.letGo((v) => v.pitch === pitch);
    const playing = this.voices.filter((v) => !v.stolen);
    if (playing.length >= MAX_VOICES) {
      // The one let go longest ago, or else the oldest held only by the pedal, or else the oldest key down.
      const taken = oldest(playing.filter((v) => v.from !== null)) ?? oldest(playing.filter((v) => v.sustained)) ?? oldest(playing)!;
      taken.from = this.levelNow(taken);
      taken.r = 0;
      taken.sustained = false;
      taken.stolen = true;
      // At most MAX_VOICES falling away after being taken over (Synth.swift's storage): past that, the oldest stops.
      const fading = this.voices.filter((v) => v.stolen);
      if (fading.length > MAX_VOICES) this.voices.splice(this.voices.indexOf(oldest(fading)!), 1);
    }
    const frequency = noteFrequency(pitch);
    const dt = frequency / this.rate;
    const warm = warmSteps(dt);
    this.voices.push({
      pitch,
      voice: this.voice,
      made: isStruck(this.voice) ? new Struck(this.voice, frequency, velocity, this.rate) : isSweep(this.voice) ? new Sweep(this.voice, pitch, Math.round(LIVE_SWEEP * this.rate), this.rate) : null,
      gain: PER_NOTE * velocityGain(velocity),
      dt,
      dtLow: warm.low,
      dtHigh: warm.high,
      p0: WARM_PHASES[0],
      p1: WARM_PHASES[1],
      p2: WARM_PHASES[2],
      k: 0,
      from: null,
      r: 0,
      order: this.started++,
      sustained: false,
      stolen: false,
    });
  }

  /** Lets `pitch` go: it falls away over the voice's release, or once the sustain pedal comes up while it's down. */
  noteOff(pitch: number): void {
    if (this.pedalDown) {
      for (const v of this.voices) if (v.pitch === pitch && v.from === null) v.sustained = true;
    } else this.letGo((v) => v.pitch === pitch);
  }

  /** The sustain pedal (MIDI controller 64): down holds every note let go until it comes up. */
  pedal(down: boolean): void {
    this.pedalDown = down;
    if (!down) this.letGo((v) => v.sustained);
  }

  /** Lets every note go and the pedal up, as when the keyboard is closed or the app goes to the background. */
  allOff(): void {
    this.pedalDown = false;
    this.letGo(() => true);
  }

  private letGo(which: (v: Voice) => boolean): void {
    for (const v of this.voices) {
      if (v.from === null && which(v)) {
        v.from = this.level(v);
        v.sustained = false;
      }
    }
  }

  /** A held note's level now: up the attack, then full. */
  private level(v: Voice): number {
    return v.k < this.attack ? v.k / this.attack : 1;
  }

  /** Any note's level now: held, or partway through falling away. */
  private levelNow(v: Voice): number {
    if (v.from === null) return this.level(v);
    return v.from * (1 - v.r / (v.stolen ? this.steal : this.release));
  }

  /** Writes the next `frames` samples into `out` from `offset`, replacing what was there. */
  render(out: Float32Array, offset = 0, frames = out.length - offset): void {
    out.fill(0, offset, offset + frames);
    if (this.block.length < frames) this.block = new Float64Array(frames);
    const block = this.block;
    const attack = this.attack;
    const release = this.release;
    for (let i = this.voices.length - 1; i >= 0; i--) {
      const v = this.voices[i];
      const voice = v.voice;
      v.made?.fill(block, frames);
      const fall = v.stolen ? this.steal : release;
      let { p0, p1, p2, k, r } = v;
      let done = false;
      for (let s = offset; s < offset + frames; s++) {
        let env: number;
        if (v.from === null) env = k < attack ? k / attack : 1;
        else {
          if (r >= fall) {
            done = true;
            break;
          }
          env = v.from * (1 - r / fall);
          r++;
        }
        out[s] += (isStruck(voice) || isSweep(voice) ? block[s - offset] : voiceWave(voice, p0, p1, p2, v.dt, v.dtLow, v.dtHigh)) * env * v.gain;
        p0 += v.dt;
        if (p0 >= 1) p0 -= 1;
        if (voice === 'warm') {
          p1 += v.dtLow;
          if (p1 >= 1) p1 -= 1;
          p2 += v.dtHigh;
          if (p2 >= 1) p2 -= 1;
        }
        k++;
      }
      if (done || (v.from !== null && r >= fall)) {
        this.voices.splice(i, 1);
        continue;
      }
      v.p0 = p0;
      v.p1 = p1;
      v.p2 = p2;
      v.k = k;
      v.r = r;
    }
    if (this.lowPassA > 0) {
      const a = this.lowPassA;
      let y = this.y;
      for (let s = offset; s < offset + frames; s++) {
        y += (out[s] - y) * a;
        out[s] = y;
      }
      this.y = y;
    }
    for (let s = offset; s < offset + frames; s++) out[s] = softClip(out[s]);
  }
}
