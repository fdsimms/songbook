import type { Track } from './types';

/**
 * What a track is made of, as the Tracks tab names it: recordings and imported files are audio, a Keys track is a
 * synth track played from notes, and Drums are played from beats. A group only holds other tracks.
 */
export type TrackKind = 'group' | 'drums' | 'synth' | 'audio';

export function trackKindOf(track: Pick<Track, 'isGroup' | 'drums' | 'notes'>): TrackKind {
  if (track.isGroup) return 'group';
  if (track.drums) return 'drums';
  if (track.notes) return 'synth';
  return 'audio';
}

/** The kind as the person reads it, for a track's accessibility label. */
export const TRACK_KIND_WORDS: Record<TrackKind, string> = { group: 'group', drums: 'drums', synth: 'synth track', audio: 'audio track' };
