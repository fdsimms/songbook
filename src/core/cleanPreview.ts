import { loopPasses, loopSegments, type Loop, type Segment } from './loop';
import type { ScheduledClip } from './timeline';

/**
 * Hearing Clean up before making it: a few seconds of a recording played as it is and with the
 * settings applied, so the Hiss and Hum chips can be judged by ear. The excerpt is the take's loudest
 * stretch, cleaned with the hiss learned from the whole take (`learnNoise`), so it sounds as the made
 * version will. It plays round and round with no gap: every pass is unrolled into segments up front, as
 * a section loop is (src/core/loop.ts), and the engine only plays them. Which stretch, how it's faded
 * and how it repeats is decided here; src/state/useCleanPreview.ts reads it, cleans it and plays the two.
 */

/** Seconds of the loudest stretch played. */
export const PREVIEW_SECONDS = 5;

/** Seconds per frame when finding the loudest stretch. */
const FRAME = 0.1;
/** Seconds faded at each end of the excerpt, so the repeat doesn't click. */
export const JOIN_FADE = 0.01;

/** A stretch of a recording, in seconds from its start. */
export interface Stretch {
  from: number;
  to: number;
}

/** The loudest `seconds` of `samples` (the whole when it's shorter), or null when it's silent or empty. */
export function loudestStretch(samples: Float32Array, rate: number, seconds: number): Stretch | null {
  const frame = Math.max(1, Math.round(FRAME * rate));
  const count = Math.floor(samples.length / frame);
  if (count === 0) return null;
  const energy = new Float64Array(count);
  for (let f = 0; f < count; f++) {
    let e = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) e += samples[i] * samples[i];
    energy[f] = e;
  }
  const want = Math.min(count, Math.max(1, Math.round(seconds / FRAME)));
  let sum = 0;
  for (let f = 0; f < want; f++) sum += energy[f];
  let best = sum;
  let at = 0;
  for (let f = want; f < count; f++) {
    sum += energy[f] - energy[f - want];
    if (sum > best) {
      best = sum;
      at = f - want + 1;
    }
  }
  if (!(best > 0)) return null;
  return { from: (at * frame) / rate, to: ((at + want) * frame) / rate };
}

/** `channels` with the first and last `fade` seconds ramped, as copies. */
function faded(channels: readonly Float32Array[], rate: number, start: boolean, end: boolean): Float32Array[] {
  const n = Math.round(JOIN_FADE * rate);
  return channels.map((c) => {
    const out = c.slice();
    const ramp = Math.min(n, out.length >> 1);
    for (let i = 0; i < ramp; i++) {
      const g = i / ramp;
      if (start) out[i] *= g;
      if (end) out[out.length - 1 - i] *= g;
    }
    return out;
  });
}

/** The excerpt to play: `channels` (the loudest stretch, one array per channel) with both ends faded, as copies. */
export function fadedExcerpt(channels: readonly Float32Array[], rate: number): Float32Array[] {
  return faded(channels, rate, true, true);
}

/** The segments that play clip 0, an excerpt of `seconds` long, round and round with no gap. */
export function previewSegments(seconds: number): Segment[] {
  const clip: ScheduledClip = { trackId: 'take', file: '', start: 0, offset: 0, length: seconds, fadeIn: 0, fadeOut: 0 };
  const loop: Loop = { start: 0, end: seconds };
  return loopSegments([clip], loop, loopPasses(loop));
}

/** Where in the excerpt the engine's `position` is, for starting the other copy from the same moment. */
export function passPosition(position: number, seconds: number): number {
  return seconds > 0 ? Math.max(0, position) % seconds : 0;
}

/** What the screen says about the excerpt before it's played. */
export const PREVIEW_ABOUT = 'Plays the loudest few seconds of the recording over and over. Switch between Before and After to hear the difference.';

/** What the screen says when the recording is silent. */
export function previewSilentText(name: string): string {
  return `${name} is silent, so there's nothing to hear.`;
}
