import { parseOriginal } from './original';
import type { StreamReference } from './types';

/**
 * A reference on Apple Music: a finished song to compare the mix with that the person has no file of.
 * The audio stays at Apple and plays through Apple's player, so comparing is taking turns: one player
 * stops and the other starts at the matching place (src/state/useStreamReference.ts). Nothing of it
 * can be measured, so there's no Same loudness, spectrum or matching EQ, unlike a reference track
 * (src/core/reference.ts).
 */

/** Where the reference is when the mix is at `mine` seconds. Before its start is its start. */
export function theirTime(ref: Pick<StreamReference, 'mineAt' | 'theirsAt'>, mine: number): number {
  return Math.max(0, mine - ref.mineAt + ref.theirsAt);
}

/** Where the mix is when the reference is at `theirs` seconds. Before the song's start is its start. */
export function myTime(ref: Pick<StreamReference, 'mineAt' | 'theirsAt'>, theirs: number): number {
  return Math.max(0, theirs - ref.theirsAt + ref.mineAt);
}

function seconds(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

/** A song's saved Apple Music reference read back from its file, or undefined when it isn't usable. */
export function parseStreamReference(raw: unknown): StreamReference | undefined {
  const song = parseOriginal(raw);
  if (!song) return undefined;
  const r = raw as Record<string, unknown>;
  return { ...song, mineAt: seconds(r.mineAt), theirsAt: seconds(r.theirsAt) };
}
