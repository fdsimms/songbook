import type { Song, Take } from './types';

/**
 * Covers: someone else's song, kept to practice. A cover is a song like any other (lyrics, chords, takes,
 * Layers), with an artist and the key the original is in, and it can hold reference recordings: the
 * original, brought in to learn from. A reference plays with speed and key like a take, and is never
 * put in Layers, so it can't end up in Share mix.
 */

export function isCover(song: Pick<Song, 'kind'>): boolean {
  return song.kind === 'cover';
}

/** The takes that are the person's own, in the order they're kept. */
export function ownTakes(song: Pick<Song, 'takes'>): Take[] {
  return song.takes.filter((t) => !t.reference);
}

/** The reference recordings, in the order they were added. */
export function referenceTakes(song: Pick<Song, 'takes'>): Take[] {
  return song.takes.filter((t) => !!t.reference);
}

/** Whether a take may go in Layers: a reference never does. */
export function canLayer(take: Pick<Take, 'reference'>): boolean {
  return !take.reference;
}

/** A new reference take from an imported recording (`Library.importRecording`). */
export function asReference(take: Take): Take {
  return { ...take, reference: true };
}
