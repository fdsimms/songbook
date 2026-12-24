import { isOwnSound } from './drumRows';
import type { DrumRow, DrumSample, DrumSound, Drums } from './types';

/**
 * The person's own sounds on a Drums track, as a drum sampler plays them: where one starts and ends, tuned
 * up or down (which plays it faster or slower), faded out at its end, sat left or right, and cut off by
 * another row's hit. The file is never changed: what's heard is worked out here each time the drums are made.
 * How a sample is kept in the song is `cleanSample` (src/core/drumRows.ts); saved sets of them are
 * src/core/drumKits.ts.
 */

/** What `renderDrums` needs beside the hits: the rows' settings, and each sample as it's to be heard (`shapeSample`), one channel or two. */
export interface DrumVoicing {
  rows: NonNullable<Drums['rows']>;
  samples: ReadonlyMap<DrumSound, readonly Float32Array[]>;
}

export const NO_VOICING: DrumVoicing = { rows: {}, samples: new Map() };

/** Where in the file a sample starts and ends, in seconds. */
export function trimOf(s: DrumSample): { start: number; end: number } {
  return { start: s.start ?? 0, end: s.end ?? s.duration };
}

/** How much faster than recorded a tune plays: a half step is a twelfth of an octave. */
function speedOf(s: DrumSample): number {
  return Math.pow(2, (s.tune ?? 0) / 12);
}

/** How long a sample sounds, trimmed and tuned. */
export function shapedSeconds(s: DrumSample): number {
  const { start, end } = trimOf(s);
  return (end - start) / speedOf(s);
}

/** Faded over this wherever a trim cuts into the sound, so it doesn't click. */
const EDGE_SECONDS = 0.003;

/** `channels` (the whole file at `rate`) as the sample is to be heard: trimmed, tuned and faded. */
export function shapeSample(channels: readonly Float32Array[], rate: number, s: DrumSample): Float32Array[] {
  const { start, end } = trimOf(s);
  const speed = speedOf(s);
  const from = start * rate;
  return channels.map((all) => {
    const to = Math.min(all.length, end * rate);
    const length = Math.max(1, Math.floor((to - from) / speed));
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const at = from + i * speed;
      const k = Math.floor(at);
      const a = all[k] ?? 0;
      out[i] = a + ((all[k + 1] ?? a) - a) * (at - k);
    }
    const edge = Math.min(length, Math.round(EDGE_SECONDS * rate));
    if (s.start) for (let i = 0; i < edge; i++) out[i] *= i / edge;
    const fade = Math.min(length, Math.round(Math.max(s.fade ?? 0, s.end ? EDGE_SECONDS : 0) * rate));
    for (let i = 0; i < fade; i++) out[length - 1 - i] *= i / fade;
    return out;
  });
}

/** How loud channel `channel` (0 left, 1 right) is for a pan of -1 to 1: the middle is as it was, and a side fades the other away. */
export function panGain(pan: number, channel: number): number {
  return channel === 0 ? Math.min(1, 1 - pan) : Math.min(1, 1 + pan);
}

/** `channels` sat at `pan`, as two: what a row sounds like on its own. The middle is left as it is. */
export function panned(channels: readonly Float32Array[], pan: number): readonly Float32Array[] {
  if (pan === 0) return channels;
  return [0, 1].map((c) => channels[Math.min(c, channels.length - 1)].map((v) => v * panGain(pan, c)));
}

/**
 * When each hit is cut off, in seconds, or Infinity. Tinpan's open hat stops at the next hat. A sound of the
 * person's own stops at the next hit of the row chosen for it, or of its own row, and otherwise rings on.
 */
export function chokeTimes(hits: readonly { at: number; sound: DrumSound }[], rows: NonNullable<Drums['rows']>): number[] {
  const next = new Map<DrumSound, number>();
  const out = new Array<number>(hits.length).fill(Infinity);
  for (let h = hits.length - 1; h >= 0; h--) {
    const { sound, at } = hits[h];
    const sample = rows[sound]?.sample;
    const by: DrumSound[] = sample ? (sample.chokedBy ? [sample.chokedBy, sound] : []) : sound === 'openHat' ? ['hat', 'openHat'] : [];
    out[h] = Math.min(Infinity, ...by.map((s) => next.get(s) ?? Infinity));
    next.set(sound, at);
  }
  return out;
}

/** A short name for exactly how a sample sounds, for the drums' key (`drumsKey`). */
export function sampleKey(s: DrumSample): string {
  const { start, end } = trimOf(s);
  return [s.file, start, end, s.tune ?? 0, s.fade ?? 0, s.chokedBy ?? ''].join(',');
}

/** Where a sample is kept in the song's folder. */
export function sampleFile(id: string, ext: string): string {
  return `samples/${id}.${ext.toLowerCase()}`;
}

/** Every sample file a Drums track's rows name. */
export function sampleFiles(rows: Partial<Record<DrumSound, DrumRow>> | undefined): string[] {
  return Object.values(rows ?? {}).flatMap((r) => (r?.sample ? [r.sample.file] : []));
}

/** The rows whose sound can be cut off by another: every other row in the grid. */
export function chokersFor(sound: DrumSound, shown: readonly DrumSound[]): DrumSound[] {
  return shown.filter((s) => s !== sound);
}

export function tuneLabel(tune: number): string {
  if (tune === 0) return 'As recorded';
  return `${tune > 0 ? '+' : ''}${tune} half step${Math.abs(tune) === 1 ? '' : 's'}`;
}

export function panLabel(pan: number): string {
  if (pan === 0) return 'Center';
  return `${Math.round(Math.abs(pan) * 100)}% ${pan < 0 ? 'left' : 'right'}`;
}

export function secondsLabel(seconds: number): string {
  return `${seconds.toFixed(2)} s`;
}

/** Whether a row can only be silent: one of the person's own with no sample, which another device's change can leave behind. */
export function silentRow(drums: Pick<Drums, 'rows'>, sound: DrumSound): boolean {
  return isOwnSound(sound) && !drums.rows?.[sound]?.sample;
}
