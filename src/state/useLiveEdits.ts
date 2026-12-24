import { useEffect } from 'react';
import type { SongAudio } from '../../modules/song-audio';
import { clickGridOf } from '../core/grid';
import { scheduleOf } from '../core/timeline';
import type { Song } from '../core/types';
import { followClicks, followEdits } from './runs';
import type { PlaybackSetup } from './songSound';

/**
 * Has what is playing follow the song as it's edited (src/state/runs.ts `followEdits`): a clip moved, trimmed,
 * split, pasted or deleted, a track added or removed, new drums or notes, a take tuned again, the tempo of the
 * clicks, the metronome turned on or off. A recording's clicks follow too. A clip's volume and the mix reach
 * the engine by shorter ways of their own (useTransport.ts), which a slider dragged needs.
 */
export function useLiveEdits(args: {
  engine: typeof SongAudio;
  owner: object;
  mode: 'stopped' | 'playing' | 'recording';
  /** The song on screen as it's heard (`heardRaw`, `heardAlone`), so Hear raw on a tuned track is an edit too. */
  song: Song | null;
  metronome: boolean;
  /** What the engine plays now, or null when that isn't the song. */
  setup: () => PlaybackSetup | null;
  /** The change couldn't be made while it plays: play again from where it is. */
  playAgain: () => void;
}): void {
  const { engine, owner, mode, song, metronome, setup, playAgain } = args;
  const grid = song ? JSON.stringify(clickGridOf(song)) : '';
  const plays = song ? JSON.stringify([scheduleOf(song).map(({ gain: _gain, ...clip }) => clip), song.tracks.map((t) => t.id)]) : '';
  // As it starts playing too, for an edit made while it was starting; when nothing differs, nothing is sent.
  useEffect(() => {
    if (!engine || mode !== 'playing') return;
    void followEdits(engine, owner, setup).then((made) => {
      if (made !== 'done' && made !== 'none') playAgain();
    });
    // Only what it plays and clicks matter here, not the rest of the song.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, owner, mode, plays, grid, metronome]);
  useEffect(() => {
    if (!engine || mode !== 'recording') return;
    // Too late for the next click, or stopped meanwhile: the clicks stay as they were.
    void followClicks(engine, owner, setup).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, owner, mode, grid, metronome]);
}
