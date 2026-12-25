/**
 * A reversed version of a clip: the stretch of the take the clip plays (its trim), played backward, as a
 * take of its own. The engine only reads the samples and writes the file (src/state/reverse.ts); which
 * stretch, the backward samples and the clip that plays the result are decided here.
 */

import { replaceClip } from './song';
import { fadeFields, withoutFades } from './timeline';
import type { Clip, Song, Take } from './types';

/** The longest clip a reversed version is made from. */
export const MAX_REVERSE_SECONDS = 600;

/** Why a reversed version can't be made of this clip, or null when it can. */
export function reverseRefusal(clip: Pick<Clip, 'length'>, take: Pick<Take, 'name'>): string | null {
  return clip.length > MAX_REVERSE_SECONDS ? `This clip of ${take.name} is longer than ${MAX_REVERSE_SECONDS / 60} minutes, the longest a reversed version can be made from.` : null;
}

/** The channels with their samples in the opposite order; the take's own arrays are left as they were. Each channel is reversed alike, so a stereo take stays stereo. */
export function reverseSamples(channels: readonly Float32Array[]): Float32Array[] {
  return channels.map((ch) => {
    const out = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = ch[ch.length - 1 - i];
    return out;
  });
}

export function reversedTakeName(source: Pick<Take, 'name'>): string {
  return `${source.name} (reversed)`;
}

export function reversedTakeNote(source: Pick<Take, 'name'>): string {
  return `Made from ${source.name}, played backward.`;
}

/**
 * The clip playing `reversed`, a take made from the clip's own stretch: it starts where the clip did and
 * plays all of the new take. What was the fade in is now at the end, and the fade out at the start, since
 * they stay with the sound they were on. Volume and the rest of the clip are kept.
 */
export function reversedClip(clip: Clip, reversed: Pick<Take, 'id' | 'duration'>): Clip {
  return { ...withoutFades(clip), takeId: reversed.id, offset: 0, length: reversed.duration, ...fadeFields(clip, 'out', 'in'), ...fadeFields(clip, 'in', 'out') };
}

/** Whether `clip` still plays the same stretch of the same take as `source`, the clip a reversed version was made from. */
export function sameStretch(clip: Pick<Clip, 'takeId' | 'offset' | 'length'>, source: Pick<Clip, 'takeId' | 'offset' | 'length'>): boolean {
  return clip.takeId === source.takeId && clip.offset === source.offset && clip.length === source.length;
}

/**
 * The clip `source.id` now playing `reversed`, in the song as it is now. Unchanged when the clip is gone or
 * has been trimmed or swapped since the version was made, since the reversed take no longer matches what
 * it plays.
 */
export function playReversed(song: Song, source: Clip, reversed: Pick<Take, 'id' | 'duration'>, now: Date): Song {
  const current = song.tracks.flatMap((t) => t.clips).find((c) => c.id === source.id);
  return current && sameStretch(current, source) ? replaceClip(song, reversedClip(current, reversed), now) : song;
}
