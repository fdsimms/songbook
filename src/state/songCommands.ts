import { Platform } from 'react-native';
import { applyOffer, type CommandOffer } from '../core/commands';
import { reverse } from '../core/history';
import type { SongTarget } from '../core/songSearch';
import type { Song } from '../core/types';
import { askRecordings } from './askRecordings';
import { useCommands } from './commands';
import type { Change } from './useSong';

/**
 * What Spotlight offers while a song is open: the song screen's own buttons and keys, looping or playing
 * from each section, the song itself for "tempo 92" (src/core/commands.ts) and for searching inside it,
 * and `open`, which goes to a part of it (src/core/songSearch.ts). Every action is the screen's own
 * function, passed in, so a command does exactly what its button or key does.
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
  share,
  print,
  merge,
  playFrom,
  open,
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
  /** Opens the Share sheet. */
  share: () => void;
  print: () => void;
  /** Opens Merge into a song, which asks before merging. */
  merge: () => void;
  /** Plays the song from this time, letting go of any section looping. */
  playFrom: (at: number) => void;
  /** Goes to a part of the song: a tab, and what opens on it. */
  open: (target: SongTarget) => void;
}): void {
  // Looping goes round a section on the Tracks tab, where it's shown, so it opens there.
  const sections = (song?.sections ?? []).flatMap((section) => {
    const name = section.name.trim() || 'section';
    return [
      { id: `section-loop:${section.id}`, title: `Loop the ${name}`, subtitle: 'Plays it over and over', keywords: ['loop', 'repeat', 'practice', 'section'], run: () => open({ tab: 'layers', open: { kind: 'section', id: section.id, loop: true } }) },
      ...(playing ? [] : [{ id: `section-play:${section.id}`, title: `Play from the ${name}`, keywords: ['play', 'start', 'section'], run: () => playFrom(section.start) }]),
    ];
  });
  useCommands(
    [
      { id: 'song-play', title: playing ? 'Stop' : 'Play the song', keywords: ['play', 'listen', 'start', 'stop', 'pause'], key: { input: ' ', title: 'Play or stop' }, run: playOrStop },
      ...(playing ? [] : [{ id: 'song-record', title: 'Record a take', keywords: ['record', 'sing', 'take', 'new take'], key: { input: 'r', modifiers: ['command' as const], title: 'Record a take' }, run: recordTake }]),
      { id: 'song-practice', title: 'Speed and key', subtitle: 'Practice it slower or in another key', keywords: ['slow', 'slower', 'faster', 'transpose', 'pitch', 'practice'], run: openPractice },
      { id: 'song-tuner', title: 'Tuner', keywords: ['tune', 'guitar', 'pitch'], run: openTuner },
      { id: 'song-perform', title: 'Perform', keywords: ['stage', 'live', 'gig', 'teleprompter', 'full screen'], run: perform },
      { id: 'song-share', title: 'Share this song', keywords: ['share', 'send', 'export', 'chordpro', 'text', 'mix', 'message'], run: share },
      // The web preview's print would print the page itself.
      ...(Platform.OS === 'web' ? [] : [{ id: 'song-print', title: 'Print or save as PDF', keywords: ['pdf', 'chord sheet', 'paper'], run: print }]),
      { id: 'song-merge', title: 'Merge into another song', subtitle: 'Adds its lyrics, takes and tracks to another song', keywords: ['merge', 'combine', 'join', 'move'], run: merge },
      ...sections,
    ],
    {
      active: active && !!song,
      values: song ? { song, apply: (offer, applied) => runOffer(song, change, offer, applied), open } : null,
    },
  );
}

/**
 * Makes a typed change ("tempo 92") and says how to take it back. A tempo asks about the recordings first
 * (`askRecordings`), and its Undo reverses all it moved (`reverse`) rather than setting the old tempo, which
 * would leave a recording cut short where two came to overlap.
 */
function runOffer(song: Song, change: Change, { changes, undo }: CommandOffer, applied: (undo: () => void) => void) {
  if (!changes || !undo) return;
  if ('track' in changes || changes.bpm === undefined) {
    change((s) => applyOffer(s, changes, 'stay', new Date()));
    return applied(() => change((s) => applyOffer(s, undo, 'stay', new Date())));
  }
  askRecordings(song, changes.bpm, (recordings) => {
    let before = song;
    let after = song;
    change((s) => {
      before = s;
      after = applyOffer(s, changes, recordings, new Date());
      return after;
    });
    applied(() => change((s) => reverse(after, before, s, new Date())));
  });
}
