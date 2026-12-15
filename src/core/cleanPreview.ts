import type { QuietMoment } from './clean';

/**
 * Hearing Clean up before making it: a few seconds of a recording played as it is and with the
 * settings applied, so the Hiss and Hum chips can be judged by ear. The excerpt is the take's loudest
 * stretch, with a second of its quietest moment put in front, because the hiss is learned from a quiet
 * moment (`cleanSamples`). A take with no quiet moment gets its loudest stretch alone, and its hiss
 * stays, the same as when it's cleaned for real. Which stretches to read and how they're joined is
 * decided here; src/state/useCleanPreview.ts only reads them, cleans them and plays the two.
 */

/** Seconds of the loudest stretch, and of the quiet moment in front of it. */
export const PREVIEW_PLAY_SECONDS = 4;
export const PREVIEW_QUIET_SECONDS = 1;

/** The shortest quiet moment worth learning from, in seconds: a few frames of the hiss's analysis. */
const SHORTEST_QUIET = 0.2;
/** Seconds per frame when finding the loudest stretch. */
const FRAME = 0.1;
/** Seconds faded at each join and end of the excerpt, so the cuts and the repeat don't click. */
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

/** The middle of the longest quiet moment, up to `seconds` of it, or null when none is long enough. */
export function quietStretch(quiet: readonly QuietMoment[], seconds: number): Stretch | null {
  let longest: QuietMoment | null = null;
  for (const m of quiet) if (m.to - m.from >= SHORTEST_QUIET && (!longest || m.to - m.from > longest.to - longest.from)) longest = m;
  if (!longest) return null;
  const length = Math.min(seconds, longest.to - longest.from);
  const middle = (longest.from + longest.to) / 2;
  return { from: middle - length / 2, to: middle + length / 2 };
}

/** What to read from the recording: the quiet stretch (if it has one) and the loud one. */
export interface PreviewPlan {
  quiet: Stretch | null;
  loud: Stretch;
}

/** The stretches to read for a recording, or null when it has nothing to hear (silent). */
export function previewPlan(loud: Stretch | null, quiet: readonly QuietMoment[]): PreviewPlan | null {
  return loud ? { quiet: quietStretch(quiet, PREVIEW_QUIET_SECONDS), loud } : null;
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

/**
 * The excerpt to clean and play: the quiet part (when there is one) and then the loud part, one array
 * per channel, with the quiet moment as it falls in the excerpt for the hiss to be learned from.
 */
export function joinPreview(quiet: readonly Float32Array[] | null, loud: readonly Float32Array[], rate: number): { channels: Float32Array[]; quiet: QuietMoment[] } {
  const body = faded(loud, rate, true, true);
  if (!quiet || quiet[0].length === 0) return { channels: body, quiet: [] };
  const lead = faded(quiet, rate, true, true);
  const channels = body.map((b, i) => {
    const out = new Float32Array(lead[i].length + b.length);
    out.set(lead[i]);
    out.set(b, lead[i].length);
    return out;
  });
  return { channels, quiet: [{ from: 0, to: lead[0].length / rate }] };
}

/** What the screen says about the excerpt before it's played. */
export const PREVIEW_ABOUT = 'Plays the loudest few seconds of the recording, with a quiet moment before them. Switch between Before and After to hear the difference.';

/** What the screen says when the recording is silent. */
export function previewSilentText(name: string): string {
  return `${name} is silent, so there's nothing to hear.`;
}
