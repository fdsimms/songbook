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

/** The picture on a track's tile. */
export type TrackPicture = TrackKind | 'guitar' | 'voice' | 'voices' | 'keys' | 'reference';

/** What a recording is of, by the words people name one with, the more particular first: "Backing vocals" is voices, "Lead guitar" a guitar. */
const NAMED: readonly [TrackPicture, RegExp][] = [
  // Before the instruments: "Synth of Guitar" is what a track made from the guitar is called.
  ['keys', /\bsynths?\b/i],
  ['guitar', /\b(guitars?|acoustic|electric|strum(ming)?|riffs?|bass|banjo|ukulele|uke|mandolin)\b/i],
  ['keys', /\b(piano|keys|keyboard|organ|rhodes|wurli)\b/i],
  ['drums', /\b(drums?|beats?|percussion|shaker|tambourine|claps?|kick|snare)\b/i],
  ['voices', /\b(harmon(y|ies)|backing|bvs?|choir|doubles?|oohs?|aahs?)\b/i],
  ['voice', /\b(vocals?|vox|voice|sing(ing)?|melody|lead|topline)\b/i],
];

/**
 * The picture for a track: what the app makes it from when it does (beats, notes), and for a recording what its
 * name says it is. A name that says nothing is a plain waveform, which every recording is.
 */
export function trackPictureOf(track: Pick<Track, 'isGroup' | 'drums' | 'notes' | 'reference' | 'name'>): TrackPicture {
  const kind = trackKindOf(track);
  if (track.reference) return 'reference';
  if (kind !== 'audio') return kind;
  return NAMED.find(([, words]) => words.test(track.name))?.[0] ?? 'audio';
}
