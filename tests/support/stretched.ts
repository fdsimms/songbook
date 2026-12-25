import { newSong, newTrack } from '../../src/core/song';
import { playStretched, recordedPart, stretchTo, stretchedTake } from '../../src/core/stretch';
import type { Clip, Song, Take, Track } from '../../src/core/types';

const T0 = new Date(2026, 11, 24, 12);

/** A 60 second recording, `vox`, with a mark at 6 seconds and three words heard, and `clip` `c`, 4 seconds of it from 5 seconds in, on the track `v` at 92 BPM. */
export const recording: Take = {
  id: 'vox',
  file: 'audio/vox.m4a',
  name: 'Melody idea',
  duration: 60,
  recordedAt: T0.toISOString(),
  starred: false,
  note: '',
  db: 6,
  marks: [{ id: 'm', at: 6, text: 'great line' }, { id: 'late', at: 20, text: '' }],
  words: [{ text: 'Before', at: 4.9, length: 0.2 }, { text: 'Porch', at: 5.5, length: 0.4 }, { text: 'light', at: 8, length: 0.5 }],
};
export const clip: Clip = { id: 'c', takeId: 'vox', start: 8, offset: 5, length: 4, fadeIn: 0.5, fadeInShape: 'steep', fadeOut: 1, db: -2 };

export function unstretched(more: Partial<Track> = {}, clips: Clip[] = [clip]): Song {
  return { ...newSong('Porch Light', T0), bpm: 92, takes: [recording], tracks: [{ ...newTrack('Vocal', T0), id: 'v', clips, ...more }] };
}

/** That song with the clip made `length` seconds long, its sound the take `id`. */
export function stretchedTo(length: number, id = 's1', song: Song = unstretched()): Song {
  const source = song.tracks[0].clips.find((c) => c.id === 'c')!;
  const part = recordedPart(song, source)!;
  const to = stretchTo(part, source, length);
  return playStretched(song, source, to, stretchedTake(id, `stretched/${id}.m4a`, part, to, T0), () => 'n', T0);
}
