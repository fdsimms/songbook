import { Platform } from 'react-native';
import { editSong } from '../core/song';
import type { Song } from '../core/types';
import { useCommands } from './commands';
import type { Change } from './useSong';

/**
 * What Spotlight offers while a song is open: the song screen's own buttons and keys, and its tempo, key
 * and capo for "tempo 92" (src/core/commands.ts). Every action is the screen's own function, passed in,
 * so a command does exactly what its button or key does.
 */
export function useSongCommands({
  song,
  change,
  active,
  playing,
  playOrStop,
  recordTake,
  openPractice,
  openTuner,
  perform,
  print,
}: {
  song: Song | null;
  change: Change;
  /** The song screen is on top and nothing is being recorded or saved. */
  active: boolean;
  /** Playing or recording: Play becomes Stop, and Record a take isn't offered (its key stops instead). */
  playing: boolean;
  playOrStop: () => void;
  recordTake: () => void;
  openPractice: () => void;
  openTuner: () => void;
  perform: () => void;
  print: () => void;
}): void {
  useCommands(
    [
      { id: 'song-play', title: playing ? 'Stop' : 'Play the song', keywords: ['play', 'listen', 'start', 'stop', 'pause'], key: { input: ' ', title: 'Play or stop' }, run: playOrStop },
      ...(playing ? [] : [{ id: 'song-record', title: 'Record a take', keywords: ['record', 'sing', 'take', 'new take'], key: { input: 'r', modifiers: ['command' as const], title: 'Record a take' }, run: recordTake }]),
      { id: 'song-practice', title: 'Speed and key', subtitle: 'Practice it slower or in another key', keywords: ['slow', 'slower', 'faster', 'transpose', 'pitch', 'practice'], run: openPractice },
      { id: 'song-tuner', title: 'Tuner', keywords: ['tune', 'guitar', 'pitch'], run: openTuner },
      { id: 'song-perform', title: 'Perform', keywords: ['stage', 'live', 'gig', 'teleprompter', 'full screen'], run: perform },
      // The web preview's print would print the page itself.
      ...(Platform.OS === 'web' ? [] : [{ id: 'song-print', title: 'Print or save as PDF', keywords: ['pdf', 'chord sheet', 'paper'], run: print }]),
    ],
    {
      active: active && !!song,
      values: song ? { song: { bpm: song.bpm, key: song.key, capo: song.capo }, apply: (changes) => change((s) => editSong(s, changes, new Date())) } : null,
    },
  );
}
