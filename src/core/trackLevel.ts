/**
 * A track's volume and pan as they're played, by an Audio Unit of the app's own at the end of its effects
 * (modules/song-audio/ios/TrackLevel.swift): `TrackLevel` here is what it runs, step for step, so it can be tested.
 * Change one, change the other. A clip's own volume is played by the same unit.
 *
 * Apple's units did this before, and measured on a Mac (issues 457 and 458) their pan only turns one side down, so
 * what a stereo track has only on the left was gone once it was panned right, and the EQ that made a track louder
 * than 0 dB jumps to each new volume, which is heard as a buzz along a volume line.
 */

/** How much of each side of a sound is heard on each side. */
export interface PanShares {
  leftToLeft: number;
  rightToLeft: number;
  leftToRight: number;
  rightToRight: number;
}

/**
 * What a pan of -1 (all the way left) to 1 (all the way right) does to a sound's two sides. The far side fades away
 * and comes in on the near one, half as loud at the very end, where both sides are heard as one. What's the same on
 * both sides (all of a recording from one microphone) isn't changed by that: the near side stays as loud as it was,
 * which is how every pan has sounded.
 */
export function panShares(pan: number): PanShares {
  const p = Math.min(1, Math.max(-1, pan));
  const far = 1 - Math.abs(p);
  const across = Math.abs(p) / 2;
  return p >= 0 ? { leftToLeft: far, rightToLeft: 0, leftToRight: across, rightToRight: 1 - across } : { leftToLeft: 1 - across, rightToLeft: across, leftToRight: 0, rightToRight: far };
}

/** How long a new volume or pan takes to be reached, in seconds: as often as a line moves one (`startSweeps`), so a line is followed without a step. */
export const LEVEL_GLIDE = 0.01;
/** The same for a clip's own volume, which has to be down by the end of a crossfade a few hundredths of a second long. */
export const CLIP_GLIDE = 0.002;
/** The loudest it plays: +24 dB, the most a track's volume and its line come to. */
export const MOST_GAIN = 10 ** (24 / 20);

export class TrackLevel {
  private wantedGain = 1;
  private wantedPan = 0;
  /** What's played now, and what it's gliding to. */
  private gain = 1;
  private pan = 0;
  private toGain = 1;
  private toPan = 0;
  private gainStep = 0;
  private panStep = 0;
  /** Samples of the glide left. */
  private left = 0;
  /** Nothing played yet, so what's set is where it starts, with no glide. */
  private fresh = true;

  constructor(
    private readonly rate: number,
    private readonly glide: number = LEVEL_GLIDE,
  ) {}

  set(gain: number, pan: number): void {
    this.wantedGain = Math.min(MOST_GAIN, Math.max(0, gain));
    this.wantedPan = Math.min(1, Math.max(-1, pan));
  }

  /** The next samples of the sound, changed in place. A pan needs two channels; any other number of them only gets the volume. */
  process(channels: readonly Float32Array[]): void {
    const gain = this.wantedGain;
    const pan = this.wantedPan;
    if (this.fresh) {
      this.gain = this.toGain = gain;
      this.pan = this.toPan = pan;
      this.left = 0;
      this.fresh = false;
    } else if (gain !== this.toGain || pan !== this.toPan) {
      this.toGain = gain;
      this.toPan = pan;
      this.left = Math.max(1, Math.round(this.glide * this.rate));
      this.gainStep = (gain - this.gain) / this.left;
      this.panStep = (pan - this.pan) / this.left;
    }
    let shares = panShares(this.pan);
    for (let n = 0; n < channels[0].length; n++) {
      if (this.left > 0) {
        this.left--;
        if (this.left === 0) {
          this.gain = this.toGain;
          this.pan = this.toPan;
        } else {
          this.gain += this.gainStep;
          this.pan += this.panStep;
        }
        shares = panShares(this.pan);
      }
      if (channels.length === 2) {
        const l = channels[0][n] * this.gain;
        const r = channels[1][n] * this.gain;
        channels[0][n] = l * shares.leftToLeft + r * shares.rightToLeft;
        channels[1][n] = l * shares.leftToRight + r * shares.rightToRight;
      } else {
        for (const channel of channels) channel[n] *= this.gain;
      }
    }
  }
}
