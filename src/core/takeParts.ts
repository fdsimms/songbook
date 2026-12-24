import type { Clip, MadeCopy, Take, TakePart } from './types';

/**
 * Tuning or cleaning a clip of a long take. A take's samples are all held at once while it's tuned
 * (src/core/tune.ts) or cleaned (src/core/clean.ts), so a take up to `LONGEST_HELD` is made whole, as
 * long as the recording. A longer one (a band's whole evening) is made only where the track's clips
 * play it: `playedParts` says which parts of the take, each held on its own, and the copy is those
 * parts one after another. `placeInParts` says where in that file a clip's audio is.
 *
 * Parts start and end on a grid (`PART_STEP`), a little outside the clips, so trimming or sliding a
 * clip a second or two doesn't make them again.
 */

/** The longest stretch of a take held at once while it's tuned or cleaned, in seconds. */
export const LONGEST_HELD = 300;

/** What parts start and end on, in seconds (about ten): a whole number of the pitch's frames (src/core/tune.ts `TUNE_HOP`), so a part's frames are the take's own. */
export const PART_STEP = (500 * 220) / 11025;
/** Seconds kept each side of what a clip plays at the least: what tuning and cleaning need to settle, a clip's edge moved a little, and a note moved in time. */
const AROUND = 2;
/** Sums of seconds are this close. */
const NEAR = 1e-6;

/** Whether a take is made only in the parts played, rather than whole. */
export function madeInParts(take: Pick<Take, 'duration'>): boolean {
  return take.duration > LONGEST_HELD;
}

/** Where `length` seconds from `offset` in the take are in a file of `parts` one after another; null when no part holds all of it. */
export function placeInParts(parts: readonly TakePart[], offset: number, length: number): number | null {
  let at = 0;
  for (const p of parts) {
    if (offset >= p.from - NEAR && offset + length <= p.to + NEAR) return at + offset - p.from;
    at += p.to - p.from;
  }
  return null;
}

/**
 * The parts of `take` that `clips` play, in order, for a take made in parts; null for one made whole
 * (or that no clip plays). Clips that come out touching share a part, unless it would be too long to
 * hold, so every clip is inside one part whole.
 */
export function playedParts(take: Pick<Take, 'id' | 'duration'>, clips: readonly Pick<Clip, 'takeId' | 'offset' | 'length'>[]): TakePart[] | null {
  if (!madeInParts(take)) return null;
  const played = clips.filter((c) => c.takeId === take.id && c.length > 0).sort((a, b) => a.offset - b.offset || a.length - b.length);
  const parts: TakePart[] = [];
  for (const c of played) {
    if (placeInParts(parts, c.offset, c.length) !== null) continue;
    const from = Math.max(0, Math.floor((c.offset - AROUND) / PART_STEP) * PART_STEP);
    const to = Math.max(c.offset + c.length, Math.min(take.duration, Math.ceil((c.offset + c.length + AROUND) / PART_STEP) * PART_STEP));
    const last = parts[parts.length - 1];
    if (last && from <= last.to + NEAR && to - last.from <= LONGEST_HELD) last.to = Math.max(last.to, to);
    else parts.push({ from, to });
  }
  return parts.length > 0 ? parts : null;
}

/** Whether a clip plays more of a take made in parts than can be held at once. */
export function clipTooLong(take: Pick<Take, 'id' | 'duration'>, clips: readonly Pick<Clip, 'takeId' | 'length'>[]): boolean {
  return madeInParts(take) && clips.some((c) => c.takeId === take.id && c.length > LONGEST_HELD);
}

/** Why a track's copy of a take can't be made: `most` is "the most pitch correction can tune". */
export function clipTooLongText(track: string, take: string, most: string): string {
  return `${track} has a clip that plays more than ${LONGEST_HELD / 60} minutes of ${take}, ${most}. Split the clip into shorter ones.`;
}

/** The parts as part of the text a made copy's key is worked out from; nothing for a take made whole. */
export function partsKeyPart(parts: readonly TakePart[] | null): string {
  return parts ? `;parts ${parts.map((p) => `${p.from.toFixed(3)}-${p.to.toFixed(3)}`).join(' ')}` : '';
}

/** A recording to read: the parts of the take it's wanted for, and where each starts in the file. */
export interface PartRead extends TakePart {
  at: number;
}

/** Where to read each of `parts` in a file that holds the whole take, or only the parts `laid` one after another. Null when the file is missing one. */
export function partReads(parts: readonly TakePart[], laid: readonly TakePart[] | null): PartRead[] | null {
  const reads: PartRead[] = [];
  for (const p of parts) {
    const at = laid ? placeInParts(laid, p.from, p.to - p.from) : p.from;
    if (at === null) return null;
    reads.push({ ...p, at });
  }
  return reads;
}

/** The frames each part has in the file made at `rate`, so its parts start where `placeInParts` says however many samples were read. */
export function partFrames(parts: readonly TakePart[], rate: number): number[] {
  let at = 0;
  return parts.map((p) => {
    const from = Math.round(at * rate);
    at += p.to - p.from;
    return Math.round(at * rate) - from;
  });
}

/** `samples` as exactly `frames` long: cut, or silent at the end. */
export function asLong(samples: Float32Array, frames: number): Float32Array {
  if (samples.length === frames) return samples;
  if (samples.length > frames) return samples.subarray(0, frames);
  const out = new Float32Array(frames);
  out.set(samples);
  return out;
}

/** One value a frame (`frameSeconds` each) for the whole take, from what was found in each of `parts`; NaN (nothing sung) between them. */
export function framesOfParts(duration: number, frameSeconds: number, parts: readonly TakePart[], found: readonly Float32Array[]): Float32Array {
  const out = new Float32Array(Math.ceil(duration / frameSeconds)).fill(NaN);
  parts.forEach((p, i) => {
    const first = Math.round(p.from / frameSeconds);
    out.set(found[i].subarray(0, Math.max(0, out.length - first)), first);
  });
  return out;
}

/** Parts as read from a song file; null when there are none or one isn't a stretch of a take. */
export function parseParts(raw: unknown): TakePart[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const parts: TakePart[] = [];
  for (const v of raw as unknown[]) {
    const { from, to } = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    if (typeof from !== 'number' || typeof to !== 'number' || !(from >= 0) || !(to > from) || !Number.isFinite(to)) return null;
    parts.push({ from, to });
  }
  return parts;
}

/**
 * A track's made copies (tuned or cleaned) as read from a song file: only well-formed ones in their
 * folder. A copy made in parts is in a folder of its own (`<folder>-parts`), which a Tinpan from before
 * there were any doesn't take for a copy as long as the take: it plays the take as recorded instead.
 */
export function parseMadeCopies(raw: unknown, folder: string): Record<string, MadeCopy> | null {
  const out: Record<string, MadeCopy> = {};
  for (const [id, v] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    if (typeof x.key !== 'string' || !x.key || typeof x.file !== 'string' || x.file.includes('..')) continue;
    if (x.file.startsWith(`${folder}/`)) out[id] = { key: x.key, file: x.file };
    else if (x.file.startsWith(`${folder}-parts/`)) {
      const parts = parseParts(x.parts);
      if (parts) out[id] = { key: x.key, file: x.file, parts };
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Where a copy made from `key` goes in the song's folder. */
export function madeCopyFile(folder: string, key: string, ext: string, parts: readonly TakePart[] | null): string {
  return `${folder}${parts ? '-parts' : ''}/${key}.${ext}`;
}

/** Where a clip's audio is in a made copy of its take; null when the copy doesn't hold it. */
export function placeInCopy(copy: MadeCopy, clip: Pick<Clip, 'offset' | 'length'>): number | null {
  return copy.parts ? placeInParts(copy.parts, clip.offset, clip.length) : clip.offset;
}
