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

/** Seconds at the start of a recording whose loud sounds are ignored: the thump of tapping Record. */
export const LOUD_GRACE = 1.5;

/** Seconds the "too loud" warning stays up after the last loud moment. */
export const LOUD_HOLD = 3;

/** What a recording has heard so far, for the "too loud" warning: when it began, and the last loud moment. */
export interface LoudWatch {
  startedAt: number;
  lastLoudAt: number | null;
}

export function startLoudWatch(now: number): LoudWatch {
  return { startedAt: now, lastLoudAt: null };
}

/**
 * Takes in a level the engine reported at `now` (seconds, on any clock that doesn't jump), and says
 * whether the warning shows. It shows for `LOUD_HOLD` seconds after the last loud level, and a loud
 * level in the first `LOUD_GRACE` seconds doesn't count.
 */
export function heardLevel(watch: LoudWatch, level: number, now: number): { watch: LoudWatch; warn: boolean } {
  const loud = tooLoud(level) && now - watch.startedAt >= LOUD_GRACE;
  const next = loud ? { ...watch, lastLoudAt: now } : watch;
  return { watch: next, warn: next.lastLoudAt !== null && now - next.lastLoudAt < LOUD_HOLD };
}

/** One moving bar of the microphone's level: which tenth of a second it is, and the loudest that tenth has been. */
export type LevelBar = { tenth: number; level: number };

/**
 * The newest `count` bars of the microphone's level once `level` is heard at `at` seconds into the recording: a bar a
 * tenth of a second, so the bars move at one speed however often the engine reports.
 */
export function levelBars(was: readonly LevelBar[], at: number, level: number, count: number): LevelBar[] {
  const tenth = Math.floor(at * 10);
  const last = was[was.length - 1];
  // Behind the last bar: another recording has started.
  if (last && tenth < last.tenth) return [{ tenth, level }];
  if (last?.tenth === tenth) return level > last.level ? [...was.slice(0, -1), { tenth, level }] : [...was];
  return [...was, { tenth, level }].slice(-Math.max(1, count));
}
