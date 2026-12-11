import { DEFAULT_EFFECTS } from '../core/effects';
import { lineKey } from '../core/alternates';
import { newSetlist } from '../core/setlist';
import { newSong } from '../core/song';
import type { Setlist, Song } from '../core/types';

/**
 * What the web preview starts with, so its screens have something in them: a song with takes and
 * tracks (no audio behind them: the web preview can't play or record), an old idea and a setlist.
 */
/** One bar at the demo's 92 BPM in 4/4. */
const BAR = (4 * 60) / 92;
const CHORUS = { id: 's2', name: 'Chorus', start: 8 * BAR, end: 16 * BAR };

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
    note: id === 'guitar' ? 'The keeper. Capo on 2.' : '',
  });
  return {
    ...song,
    status: 'writing',
    key: 'G',
    bpm: 92,
    capo: 2,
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
    takes: [
      take('guitar', 'Guitar, verse and chorus', 48, true),
      // Moments marked while it recorded (src/core/marks.ts).
      {
        ...take('vox', 'Melody idea', 31),
        marks: [
          { id: 'm1', at: 9.5, text: 'Great line, keep this' },
          { id: 'm2', at: 22, text: '' },
        ],
      },
      // Two passes of a harmony recorded over the looping chorus (src/core/loop.ts).
      { ...take('harm1', 'Chorus, pass 1', 23.5), loop: { id: 'demo-loop', pass: 1, at: BAR } },
      { ...take('harm2', 'Chorus, pass 2', CHORUS.end - CHORUS.start), loop: { id: 'demo-loop', pass: 2, at: 0 } },
    ],
    tracks: [
      { id: 't1', name: 'Guitar', volume: 0.9, pan: -0.2, muted: false, solo: false, clips: [{ id: 'c1', takeId: 'guitar', start: 0, offset: 0, length: 48, fadeIn: 1.5, fadeOut: 4 }] },
      {
        id: 't2',
        name: 'Vocal',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        effects: { ...DEFAULT_EFFECTS, reverb: { on: true, kind: 'plate', amount: 0.3 }, compression: { on: true, amount: 0.5 } },
        clips: [{ id: 'c2', takeId: 'vox', start: 5.2, offset: 0.4, length: 30 }] },
      { id: 't3', name: 'Harmony', volume: 0.7, pan: 0.3, muted: true, solo: false, clips: [{ id: 'c3', takeId: 'harm2', start: CHORUS.start, offset: 0, length: CHORUS.end - CHORUS.start }] },
    ],
    sections: [{ id: 's1', name: 'Verse', start: 0, end: 8 * BAR }, CHORUS],
    // Another way the first line could go (src/core/alternates.ts).
    alternates: [{ id: 'alt1', line: lineKey('[G]Leave the porch light [Em]on for me'), options: ['Keep the porch light burning low'] }],
  };
}

/** An idea left alone for six weeks, so the song list has one to offer again (src/core/search.ts `isStale`). */
export function demoIdea(now: Date): Song {
  const then = new Date(now.getTime() - 42 * 24 * 60 * 60 * 1000);
  return { ...newSong('Late Train', then), status: 'idea', lyrics: 'The [Am]late train knows my name' };
}

/** A setlist with both songs in it. */
export function demoSetlist(now: Date, songIds: string[]): Setlist {
  return { ...newSetlist('Friday at the cafe', now), songIds };
}
