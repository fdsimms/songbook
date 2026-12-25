import { findNotes } from '../core/notes';
import { TUNE_ANALYSIS_RATE, TUNE_HOP, notesToHear } from '../core/tune';
import { isPlayed } from '../core/stretchedTakes';
import type { PitchedNote } from '../core/tabFinger';
import type { Song, Track } from '../core/types';
import { readPitch } from './notePitch';
import type { Storage } from './storage';

/**
 * The notes a track plays, as pitches at times, for writing them as tab (src/core/tabFinger.ts): a Keys
 * track's own notes, or the notes heard in each recording on a track of recordings, found the way the Notes
 * editor finds them (src/core/notes.ts). Reading a recording follows one pitch at a time, so a chord or
 * several strings at once come out as a single line of notes, and that is said on the button that asks.
 */

const FRAME = TUNE_HOP / TUNE_ANALYSIS_RATE;

export async function pitchedNotesOf(song: Song, track: Track, storage: Storage | null): Promise<PitchedNote[]> {
  if (track.notes) return track.notes.notes.map((n) => ({ start: n.start, pitch: n.pitch }));
  if (!storage) return [];
  const out: PitchedNote[] = [];
  for (const clip of track.clips) {
    const take = song.takes.find((t) => t.id === clip.takeId);
    if (!take || !isPlayed(take)) continue;
    const hear = notesToHear(track, take);
    const pitch = await readPitch(storage.library.path(song.id, hear.file), take.duration, (p) => storage.ensureDownloaded(p), undefined, hear.reads);
    // The notes as played in the recording: a pitch-corrected track's moved notes aren't the ones played on the guitar.
    for (const n of findNotes(pitch, FRAME)) {
      // Where it's heard in the song, once the clip's offset and place are applied; notes outside the clip aren't played.
      if (n.end <= clip.offset || n.start >= clip.offset + clip.length) continue;
      out.push({ start: clip.start + Math.max(n.start, clip.offset) - clip.offset, pitch: Math.round(n.centre) });
    }
  }
  return out;
}
