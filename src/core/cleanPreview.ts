import { loopPasses, loopSegments, type Loop, type Segment } from './loop';
import type { ScheduledClip } from './timeline';
import type { Clip } from './types';

/**
 * Hearing Clean up before making it: a few seconds of a recording played as it is and with the
 * settings applied, so the Hiss and Hum chips can be judged by ear. The excerpt is the take's loudest
 * stretch among the parts its clips play (`playedStretches`: audio trimmed or cut off the timeline,
 * a dropped phone say, is still in the file), cleaned with the hiss learned from the whole take (`learnNoise`), so it sounds as the made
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

/**
 * The parts of take `takeId` that `clips` play, in order, with parts that touch or overlap joined (a
 * split clip is still one stretch). Null when no clip plays it, for the whole recording.
 */
export function playedStretches(clips: readonly Pick<Clip, 'takeId' | 'offset' | 'length'>[], takeId: string): Stretch[] | null {
  const parts = clips
    .filter((c) => c.takeId === takeId && c.length > 0)
    .map((c) => ({ from: c.offset, to: c.offset + c.length }))
    .sort((a, b) => a.from - b.from);
  if (parts.length === 0) return null;
  const joined: Stretch[] = [parts[0]];
  for (const p of parts.slice(1)) {
    const last = joined[joined.length - 1];
    if (p.from <= last.to + 0.001) last.to = Math.max(last.to, p.to);
    else joined.push(p);
  }
  return joined;
}

/** How much sound is in each frame of a recording, for finding its loudest stretch without keeping its samples. */
export interface Energy {
  /** Seconds each frame is. */
  frame: number;
  frames: Float64Array;
}

export function energyOf(samples: Float32Array, rate: number): Energy {
  const size = Math.max(1, Math.round(FRAME * rate));
  const frames = new Float64Array(Math.floor(samples.length / size));
  for (let f = 0; f < frames.length; f++) {
    let e = 0;
    for (let i = f * size; i < (f + 1) * size; i++) e += samples[i] * samples[i];
    frames[f] = e;
  }
  return { frame: size / rate, frames };
}

/**
 * The loudest `seconds` of a recording that lie inside one of the stretches in `within` (all of it
 * when null). A stretch shorter than `seconds` is taken whole. Null when those parts are silent or empty.
 */
export function loudestStretch({ frame, frames }: Energy, seconds: number, within: readonly Stretch[] | null): Stretch | null {
  let best = 0;
  let found: Stretch | null = null;
  for (const part of within ?? [{ from: 0, to: frames.length * frame }]) {
    // Only frames wholly inside the part, so none of what's cut off next to it is heard.
    const first = Math.max(0, Math.ceil(part.from / frame - 1e-6));
    const end = Math.min(frames.length, Math.floor(part.to / frame + 1e-6));
    const want = Math.min(end - first, Math.max(1, Math.round(seconds / frame)));
    if (want <= 0) continue;
    let sum = 0;
    for (let f = first; f < end; f++) {
      sum += frames[f];
      if (f - first >= want) sum -= frames[f - want];
      if (f - first >= want - 1 && sum > best) {
        best = sum;
        found = { from: (f - want + 1) * frame, to: (f + 1) * frame };
      }
    }
  }
  return found;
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
