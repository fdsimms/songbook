/**
 * How much of a track's echo, reverb or distortion is heard, as it's played: Apple's effects, with the sound going in
 * and the effect's own mixed by the app (modules/song-audio/ios/BlendedEffect.swift). `Blend` here is what that runs,
 * step for step, so it can be tested. Change one, change the other.
 *
 * Apple's own mix jumps to each new amount however it's asked (measured on a Mac, issue 458), which is a click when
 * the amount is changed and a buzz along its line over the song. The effects themselves are still Apple's.
 */

import { LEVEL_GLIDE } from './trackLevel';

/** How an effect's two sounds are mixed: keeping their power, or a straight share of each. */
export type BlendCurve = 'power' | 'straight';

/**
 * How each is mixed, as Apple mixes it, so a song sounds as it did (measured on a Mac; modules/song-audio/check holds
 * the engine to it). `colors`: Apple's distortion changes the sound a little even with none of it mixed in, so its dry
 * sound is what it passes then, not the one going in.
 */
export const BLENDS: Record<'echo' | 'reverb' | 'distortion', { curve: BlendCurve; colors: boolean }> = {
  echo: { curve: 'power', colors: false },
  reverb: { curve: 'straight', colors: false },
  distortion: { curve: 'power', colors: true },
};

/** The levels of the sound going in and of the effect's own, for an amount of 0 to 1. */
export function blendShares(amount: number, curve: BlendCurve): { dry: number; wet: number } {
  const a = Math.min(1, Math.max(0, amount));
  return curve === 'power' ? { dry: Math.sqrt(1 - a), wet: Math.sqrt(a) } : { dry: 1 - a, wet: a };
}

/** What each of the three sounds is played at: the one going in as it is, the one going in as the effect passes it, and the effect's. */
interface Levels {
  plain: number;
  dry: number;
  wet: number;
}

const OFF: Levels = { plain: 1, dry: 0, wet: 0 };

export class Blend {
  private on = false;
  private amount = 0;
  /** What's played now, and what it's gliding to. */
  private now = OFF;
  private to = OFF;
  private step: Levels = { plain: 0, dry: 0, wet: 0 };
  /** Samples of the glide left. */
  private left = 0;
  /** Nothing played yet, so what's set is where it starts, with no glide. */
  private fresh = true;

  constructor(
    private readonly rate: number,
    private readonly kind: keyof typeof BLENDS,
  ) {}

  set(on: boolean, amount: number): void {
    this.on = on;
    this.amount = amount;
  }

  private wanted(): Levels {
    if (!this.on) return OFF;
    const { curve, colors } = BLENDS[this.kind];
    const { dry, wet } = blendShares(this.amount, curve);
    return colors ? { plain: 0, dry, wet } : { plain: dry, dry: 0, wet };
  }

  /** Off and done fading out, so the effect needn't run and the sound goes through as it is. */
  get resting(): boolean {
    return !this.on && (this.fresh || (this.left === 0 && this.now.plain === 1 && this.now.dry === 0 && this.now.wet === 0));
  }

  /** The next samples of one channel: `plain` is changed in place. */
  process(plain: Float32Array, dry: Float32Array, wet: Float32Array): void {
    const wanted = this.wanted();
    if (this.fresh) {
      this.now = this.to = wanted;
      this.left = 0;
      this.fresh = false;
    } else if (wanted.plain !== this.to.plain || wanted.dry !== this.to.dry || wanted.wet !== this.to.wet) {
      this.to = wanted;
      this.left = Math.max(1, Math.round(LEVEL_GLIDE * this.rate));
      this.step = { plain: (wanted.plain - this.now.plain) / this.left, dry: (wanted.dry - this.now.dry) / this.left, wet: (wanted.wet - this.now.wet) / this.left };
    }
    for (let n = 0; n < plain.length; n++) {
      if (this.left > 0) {
        this.left--;
        this.now = this.left === 0 ? this.to : { plain: this.now.plain + this.step.plain, dry: this.now.dry + this.step.dry, wet: this.now.wet + this.step.wet };
      }
      plain[n] = plain[n] * this.now.plain + dry[n] * this.now.dry + wet[n] * this.now.wet;
    }
  }
}
