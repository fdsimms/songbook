import { newSong } from '../core/song';
import type { Song } from '../core/types';

/**
 * The song the web preview starts with, so its screens have something in them. It has takes and
 * tracks with no audio behind them: the web preview can't play or record.
 */
export function demoSong(now: Date): Song {
  const song = newSong('Porch Light', now);
  const at = now.toISOString();
  const take = (id: string, name: string, duration: number, starred = false) => ({
    id,
    file: `audio/${id}.m4a`,
    name,
    duration,
    recordedAt: at,
    starred,
    note: '',
  });
  return {
    ...song,
    status: 'writing',
    key: 'G',
    bpm: 92,
    lyrics: [
      '[Verse 1]',
      '[G]Leave the porch light [Em]on for me',
      "[C]I'll be late but [D]I'll be home",
      '',
      '[Chorus]',
      '[C]All the roads I [G]know by heart',
      '[Am]Lead me back to [D]where you are',
    ].join('\n'),
    notes: 'Try the chorus a step higher.',
    tags: ['folk'],
    takes: [take('guitar', 'Guitar, verse and chorus', 48, true), take('vox', 'Melody idea', 31), take('harm', 'Harmony', 22)],
    tracks: [
      { id: 't1', name: 'Guitar', volume: 0.9, pan: -0.2, muted: false, solo: false, clips: [{ id: 'c1', takeId: 'guitar', start: 0, offset: 0, length: 48 }] },
      { id: 't2', name: 'Vocal', volume: 1, pan: 0, muted: false, solo: false, clips: [{ id: 'c2', takeId: 'vox', start: 5.2, offset: 0.4, length: 30 }] },
      { id: 't3', name: 'Harmony', volume: 0.7, pan: 0.3, muted: true, solo: false, clips: [{ id: 'c3', takeId: 'harm', start: 26, offset: 0, length: 20 }] },
    ],
  };
}
