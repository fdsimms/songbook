/**
 * Loudness checks on what the microphone heard. A sample at (or a hair under) full scale means the
 * sound was louder than the recording could hold, and that part distorts: worth knowing while
 * recording, so the singer can back off, and afterward on the take, since it can't be fixed later.
 */

/** A peak this close to full scale counts as too loud. */
export const CLIP_LEVEL = 0.99;

/** Whether a level the engine reported (0 to 1, the loudest sample lately) hit the top. */
export function tooLoud(level: number): boolean {
  return level >= CLIP_LEVEL;
}

/**
 * Where a recording was too loud, in seconds into it, from its waveform (`peaks`, one per `bucket`
 * seconds): the start of each run of loud buckets, runs closer than `gap` seconds counted as one place.
 */
export function loudPlaces(peaks: readonly number[], bucket: number, gap = 1): number[] {
  const out: number[] = [];
  let lastLoud = -Infinity;
  peaks.forEach((p, i) => {
    if (!tooLoud(p)) return;
    const t = i * bucket;
    if (t - lastLoud > gap) out.push(t);
    lastLoud = t;
  });
  return out;
}
