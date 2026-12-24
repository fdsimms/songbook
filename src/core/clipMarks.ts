import { isOwnSound, soundsIn } from './drumRows';
import { drumHits, drumsRefusal } from './drums';
import type { Clip, DrumSound, Song, Track } from './types';

/**
 * What a Drums or note track's clip shows in place of a waveform: its beats as rows of dots, or its notes as
 * lines, so the timeline shows what the track plays. A clip is a window onto the one sound the track makes
 * (src/core/madeClips.ts), so it shows what falls inside it, in seconds from its own start.
 */
export interface ClipMark {
  /** Seconds from the clip's start. */
  at: number;
  /** Seconds it lasts: 0 for a drum hit, which is drawn as a dot. */
  length: number;
  /** How far up the clip it's drawn, 0 (the bottom) to 1. */
  height: number;
}

/** Low drums at the bottom, as they're heard: the kick, then the snare and what's hit with it, then the cymbals and shakers. */
export const FROM_THE_BOTTOM: readonly DrumSound[] = ['kick', 'tom', 'snare', 'clap', 'tambourine', 'sleighBells', 'shaker', 'hat', 'openHat', 'crash'];

/** Notes closer together than this many semitones in all are drawn as if they covered it, so a two-note riff doesn't jump from top to bottom. */
const LEAST_SPAN = 12;

export function clipMarks(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>, track: Track, clip: Pick<Clip, 'start' | 'length'>): ClipMark[] {
  const end = clip.start + clip.length;
  if (track.drums) {
    if (drumsRefusal(song)) return [];
    const hits = drumHits(song, track.drums);
    // Rows for the sounds the whole track uses, so every clip of it has the kick at one height.
    // The person's own sounds go above Tinpan's.
    const used = [...FROM_THE_BOTTOM, ...soundsIn(track.drums).filter(isOwnSound)].filter((s) => hits.some((h) => h.sound === s));
    return hits
      .filter((h) => h.at >= clip.start - 1e-6 && h.at < end)
      .map((h) => ({ at: Math.max(0, h.at - clip.start), length: 0, height: used.length > 1 ? used.indexOf(h.sound) / (used.length - 1) : 0.5 }));
  }
  const notes = track.notes?.notes ?? [];
  if (notes.length === 0) return [];
  const pitches = notes.map((n) => n.pitch);
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);
  const span = Math.max(LEAST_SPAN, high - low);
  const base = (low + high - span) / 2;
  return notes
    .filter((n) => n.start < end && n.start + n.length > clip.start)
    .map((n) => {
      const from = Math.max(clip.start, n.start);
      return { at: from - clip.start, length: Math.min(end, n.start + n.length) - from, height: (n.pitch - base) / span };
    });
}
