import { OTHER_BARS, STARTER_BEATS, STARTER_FILL, newDrumTrack } from './drums';
import type { HintId } from './hints';
import { newNoteTrack, sortNotes } from './noteTrack';
import { newSong } from './song';
import type { SynthVoice } from './synth';
import type { Note, Song, Track } from './types';

/**
 * "Porch Light", the song a new device starts with (src/state/useSampleSong.ts): lyrics with chords, two
 * sections, and tracks the app's own drums and synths play, so there's a song to hear and change with
 * nothing recorded. It's an ordinary song: it can be changed, copied and deleted like any other. Its id
 * is fixed, so an iPhone and a Mac that both start with it share one, and a copy of it isn't the sample.
 */
export const SAMPLE_SONG_ID = 'sample-porch-light';
export const SAMPLE_TITLE = 'Porch Light';
export const SAMPLE_BADGE = 'Sample song';
/** The take made for it, from its Melody track's notes. */
export const SAMPLE_TAKE = 'Melody, played by the synth';

/** Under its name in the song list until it's been looked at (its Lyrics note put away). */
const SAMPLE_LINE = 'Open it to see what a song can hold';

export function sampleLine(song: { id: string }, hintsSeen: readonly HintId[]): string | null {
  return isSampleSong(song) && !hintsSeen.includes('sampleLyrics') ? SAMPLE_LINE : null;
}

export function isSampleSong(song: { id: string }): boolean {
  return song.id === SAMPLE_SONG_ID;
}

export const SAMPLE_VERSE = ['[Verse 1]', '[G]Leave the porch light [Em]on for me', "[C]I'll be late but [D]I'll be home"];
export const SAMPLE_CHORUS = ['[Chorus]', '[C]All the roads I [G]know so far', '[Am]Lead me back to [D]where you are'];

const BPM = 92;
const BEAT = 60 / BPM;
const BAR = 4 * BEAT;
const VERSE_BARS = 8;
const CHORUS_BARS = 8;

/** Each chord's notes, low to high, and its bass note. */
const CHORDS = {
  G: { notes: [55, 59, 62], bass: 43 },
  Em: { notes: [55, 59, 64], bass: 40 },
  C: { notes: [55, 60, 64], bass: 36 },
  D: { notes: [54, 57, 62], bass: 38 },
  Am: { notes: [57, 60, 64], bass: 45 },
} as const;
/** A chord a bar: the verse's four twice, then the chorus's four twice. */
const BARS: (keyof typeof CHORDS)[] = ['G', 'Em', 'C', 'D', 'G', 'Em', 'C', 'D', 'C', 'G', 'Am', 'D', 'C', 'G', 'Am', 'D'];

/** The melody, as [the beat it starts on in its two bars, how many beats, the pitch]: two bars a phrase, sung twice in each section. */
const VERSE_TUNE: [number, number, number][][] = [
  [[0, 0.5, 67], [0.5, 0.5, 67], [1, 1, 71], [2, 1.5, 69], [4, 1, 67], [5, 1, 64], [6, 1.5, 67]],
  [[0, 0.5, 64], [0.5, 0.5, 67], [1, 1.5, 67], [3, 0.5, 66], [4, 1, 66], [5, 0.5, 67], [5.5, 2, 69]],
];
const CHORUS_TUNE: [number, number, number][][] = [
  [[0, 1, 72], [1, 0.5, 72], [1.5, 1, 71], [3, 0.5, 69], [4, 1.5, 71], [5.5, 0.5, 69], [6, 1.5, 67]],
  [[0, 1, 69], [1, 0.5, 69], [1.5, 1, 72], [3, 0.5, 71], [4, 1.5, 69], [5.5, 2, 66]],
];

function tune(phrases: [number, number, number][][], fromBar: number, name: string): Note[] {
  return [0, 4].flatMap((again) =>
    phrases.flatMap((phrase, p) =>
      phrase.map(([at, beats, pitch], i) => ({ id: `${name}${again}${p}${i}`, pitch, start: (fromBar + again + p * 2) * BAR + at * BEAT, length: beats * BEAT * 0.95, velocity: at % 2 === 0 ? 100 : 86 })),
    ),
  );
}

/** The melody's notes, which the sample's take is made from too. */
export const SAMPLE_MELODY: readonly Note[] = sortNotes([...tune(VERSE_TUNE, 0, 'v'), ...tune(CHORUS_TUNE, VERSE_BARS, 'c')]);
export const SAMPLE_MELODY_VOICE: SynthVoice = 'soft';
/** How long the whole song runs, and its take: every bar, and a moment for the last note to fade. */
export const SAMPLE_SECONDS = (VERSE_BARS + CHORUS_BARS) * BAR + 1;

export function sampleSong(now: Date): Song {
  const song: Song = {
    ...newSong(SAMPLE_TITLE, now),
    id: SAMPLE_SONG_ID,
    status: 'writing',
    color: 'ember',
    key: 'G',
    bpm: BPM,
    lyrics: [...SAMPLE_VERSE, '', ...SAMPLE_CHORUS].join('\n'),
    sections: [
      { id: 's1', name: 'Verse', start: 0, end: VERSE_BARS * BAR },
      { id: 's2', name: 'Chorus', start: VERSE_BARS * BAR, end: (VERSE_BARS + CHORUS_BARS) * BAR },
    ],
  };
  const keys = BARS.flatMap((name, bar) => CHORDS[name].notes.map((pitch, i) => ({ id: `k${bar}${i}`, pitch, start: bar * BAR, length: BAR * 0.95, velocity: 84 - i * 6 })));
  const bass = BARS.flatMap((name, bar) => [0, 2.5].map((beat, i) => ({ id: `b${bar}${i}`, pitch: CHORDS[name].bass, start: bar * BAR + beat * BEAT, length: BEAT * (i === 0 ? 2.3 : 1.4), velocity: i === 0 ? 100 : 80 })));
  const played = (id: string, name: string, notes: readonly Note[], voice: SynthVoice, volume: number, pan = 0): Track => ({ ...newNoteTrack(name, now), id, volume, pan, notes: { notes: sortNotes([...notes]), voice } });
  const beat = (name: string) => STARTER_BEATS.find((b) => b.name === name)!;
  const drums: Track = {
    ...newDrumTrack(song, now),
    id: 'drums',
    volume: 0.6,
    drums: {
      beats: {
        s1: { steps: beat('Rock').steps, swing: 0, fill: STARTER_FILL },
        s2: { steps: beat('Pop').steps, swing: 0 },
        [OTHER_BARS]: { steps: beat('Rock').steps, swing: 0 },
      },
    },
  };
  return {
    ...song,
    tracks: [
      played('melody', 'Melody', SAMPLE_MELODY, SAMPLE_MELODY_VOICE, 0.8),
      played('keys', 'Keys', keys, 'electricPiano', 0.6, -0.2),
      played('bass', 'Bass', bass, 'warm', 0.6),
      drums,
    ],
  };
}

/**
 * Whether this launch puts the sample song in: a device's first, with the song list read and nothing in
 * it, deleted songs included. Someone who has been here before (`walkthroughSeen`, from versions that
 * opened a tour by themselves) or whose songs came from iCloud already has songs of their own.
 */
export function addsSample({ added, walkthroughSeen, listed, songs, unreadable, web }: { added: boolean; walkthroughSeen: boolean; listed: boolean; songs: number; unreadable: number; web: boolean }): boolean {
  return !added && !walkthroughSeen && listed && songs === 0 && unreadable === 0 && !web;
}
