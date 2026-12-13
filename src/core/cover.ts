import type { Song, Take } from './types';

/**
 * Covers: someone else's song, kept to practice. A cover is a song like any other (lyrics, chords, takes,
 * Layers), with an artist and the key the original is in.
 *
 * Any song can hold reference recordings: someone else's recording, the original of a cover to learn it
 * from, or a finished song to compare the mix with (src/core/reference.ts). A reference plays with speed
 * and key like a take. In Layers it goes on a reference track (`Track.reference`), which plays and loops
 * with the rest but is left out of Share mix and Merge tracks (`withoutReference`).
 */

export function isCover(song: Pick<Song, 'kind'>): boolean {
  return song.kind === 'cover';
}

/** The takes that are the person's own, in the order they're kept. Drums a Drums track made (src/core/drums.ts) aren't takes to them. */
export function ownTakes(song: Pick<Song, 'takes'>): Take[] {
  return song.takes.filter((t) => !t.reference && !t.drums);
}

/** The reference recordings, in the order they were added. */
export function referenceTakes(song: Pick<Song, 'takes'>): Take[] {
  return song.takes.filter((t) => !!t.reference);
}

/** The song without its reference tracks: what Share mix and Merge tracks work from, so the original recording never ends up in a mix. */
export function withoutReference(song: Song): Song {
  return song.tracks.some((t) => t.reference) ? { ...song, tracks: song.tracks.filter((t) => !t.reference) } : song;
}

/** A new reference take from an imported recording (`Library.importRecording`). */
export function asReference(take: Take): Take {
  return { ...take, reference: true };
}
