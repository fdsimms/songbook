import { describe, expect, it } from 'vitest';
import { chordProText, lyricsText } from '../../src/core/chordSheetText';
import { showChord } from '../../src/core/chords';
import { editSong, newSong } from '../../src/core/song';
import { readSongText, songFromText, writtenAsShapes } from '../../src/core/songText';
import type { Song } from '../../src/core/types';

const now = new Date(2026, 11, 23, 12);
const make = (changes: Parameters<typeof editSong>[1]): Song => editSong(newSong('Porch Light', now), { title: 'Porch Light', ...changes }, now);

const LYRICS = `[Verse 1]
[G]Leave the porch light [Em]on for me
[C]I'll be late but [D]I'll be home

[Chorus]
[C]All the roads I [G]know so far
[Am]Lead me back to [D]where you are

[Verse 2]
[G]Kettle's on

[Chorus]`;

describe('readSongText: ChordPro', () => {
  it('reads the details, the sections and the chords', () => {
    const read = readSongText(`{title: Wagon Wheel}
{artist: Old Crow Medicine Show}
{key: G}
{capo: 2}
{tempo: 76}
{time: 4/4}
{album: O.C.M.S.}
# learned in June

{start_of_verse: Verse 1}
[G]Headed down south to the [D]land of the pines
{end_of_verse}

{soc}
[G]Rock me mama
{eoc}
{comment: softly}
{c: Bridge}
[Em]Running from the cold
{chorus}
`);
    expect(read).toMatchObject({ title: 'Wagon Wheel', artist: 'Old Crow Medicine Show', key: 'G', capo: 2, bpm: 76, beatsPerBar: 4, beatUnit: 4, leftOut: [] });
    expect(read.notes).toEqual(['Album: O.C.M.S.', 'learned in June']);
    expect(read.lyrics).toBe(`[Verse 1]
[G]Headed down south to the [D]land of the pines

[Chorus]
[G]Rock me mama

(softly)

[Bridge]
[Em]Running from the cold

[Chorus]`);
  });

  it('puts a change of key on its own line, and says what it left out', () => {
    const read = readSongText(`{t:Last Train}
{key: G}
{define: G base-fret 1 frets 3 2 0 0 0 3}
{textsize: 14}
{sov}
[G]One
{eov}
{key: A}
{sot}
e|--0--3--|
B|--1--0--|
{eot}
[A]Two [*slow down]`);
    expect(read.lyrics).toBe('[Verse]\n[G]One\n\n{key: A}\n[A]Two (slow down)');
    expect(read.leftOut).toEqual(["2 lines of guitar tab. Paste tab, in a track's Tab, can bring it in.", '1 chord diagram.', 'Settings for how the page was laid out.']);
  });

  it('keeps a heading once when the block and its first line both name it', () => {
    expect(readSongText('{soc}\n{c: Chorus}\n[G]La\n{eoc}').lyrics).toBe('[Chorus]\n[G]La');
  });
});

describe('readSongText: chords over the words', () => {
  it('puts each chord before the letter it stood over', () => {
    const read = readSongText(`Porch Light
Key: G
Capo: 2nd fret

Verse 1:
G                     Em
Leave the porch light on for me
C                D              G
I'll be late but I'll be home

CHORUS (x2)
C G D  x2
`);
    expect(read).toMatchObject({ title: 'Porch Light', key: 'G', capo: 2 });
    expect(read.lyrics).toBe(`[Verse 1]
[G]Leave the porch light [Em]on for me
[C]I'll be late but [D]I'll be home [G]

[Chorus (x2)]
[C] [G] [D] (x2)`);
  });

  it('reads a chord site page: its marks, its title and its tab', () => {
    const read = readSongText('Wagon Wheel Chords by Old Crow Medicine Show\nTuning: E A D G B E\n\n[Intro]\n[ch]G[/ch] [ch]D[/ch]\n\n[Verse 1]\n[tab][ch]G[/ch]          [ch]D/F#[/ch]\nHeaded down south[/tab]\n\ne|--0--3--|\n');
    expect(read).toMatchObject({ title: 'Wagon Wheel', artist: 'Old Crow Medicine Show' });
    expect(read.lyrics).toBe('[Intro]\n[G] [D]\n\n[Verse 1]\n[G]Headed down [D/F#]south');
    expect(read.leftOut).toHaveLength(1);
  });

  it('leaves plain words, and words that look like chords, as they are', () => {
    const words = 'A morning in May\nGo easy on me\n\nI came to be\nA';
    expect(readSongText(words).lyrics).toBe(words.replace(/\nA$/, '\n[A]'));
    expect(readSongText('Just some words\nover two lines').title).toBe('Just some words');
    expect(readSongText('Just some words', 'My_new song.txt').title).toBe('My new song');
    expect(readSongText('').lyrics).toBe('');
  });

  it("doesn't take the first line of the words for a title when nothing says it is", () => {
    const read = readSongText('Leave the light on\n\nCome home soon');
    expect(read.lyrics).toBe('Leave the light on\n\nCome home soon');
  });

  it('reads lyrics already in the app’s form unchanged', () => {
    expect(readSongText(LYRICS).lyrics).toBe(LYRICS);
  });
});

describe('songFromText', () => {
  const read = readSongText('{title: Wagon Wheel}\n{artist: Old Crow Medicine Show}\n{key: G}\n{capo: 2}\n[G]Headed down [D]south [Em]to the [C]pines [G]');

  it('moves shapes up to the chords they sound', () => {
    expect(writtenAsShapes(read)).toBe(true);
    const song = songFromText(read, { title: read.title, cover: true, shapes: true }, now);
    expect(song).toMatchObject({ title: 'Wagon Wheel', kind: 'cover', artist: 'Old Crow Medicine Show', key: 'A', capo: 2 });
    expect(song.lyrics).toBe('[A]Headed down [E]south [F#m]to the [D]pines [A]');
  });

  it("keeps the key when it's already the one they sound in, and the chords when they're not shapes", () => {
    const site = readSongText('Key: A\nCapo: 2\n\n[Verse]\n[G]Headed down [D]south [Em]to the [C]pines [G]');
    expect(songFromText(site, { title: 'x', cover: false, shapes: true }, now)).toMatchObject({ key: 'A' });
    const plain = songFromText(read, { title: '', cover: false, shapes: false }, now);
    expect(plain).toMatchObject({ title: 'Wagon Wheel', key: 'G', capo: 2, lyrics: read.lyrics });
    expect(plain.kind).toBeUndefined();
  });

  it('counts a tempo in 6/8 in dotted quarters', () => {
    const song = songFromText(readSongText('{tempo: 60}\n{time: 6/8}\nLa'), { title: 'x', cover: false, shapes: false }, now);
    expect(song).toMatchObject({ bpm: 180, beatsPerBar: 6, beatUnit: 8 });
  });
});

describe('sharing a song as text', () => {
  const song = make({ lyrics: LYRICS, key: 'G', bpm: 92 });
  const plain = (chord: string) => chord;

  it('writes the chords over the words, and a repeated section in full', () => {
    expect(lyricsText(song, plain)).toBe(`Porch Light
Key of G
92 BPM

[Verse 1]
G                     Em
Leave the porch light on for me
C                D
I'll be late but I'll be home

[Chorus]
C               G
All the roads I know so far
Am              D
Lead me back to where you are

[Verse 2]
G
Kettle's on

[Chorus]
C               G
All the roads I know so far
Am              D
Lead me back to where you are
`);
  });

  it('spreads the words where a chord is wider than what is under it', () => {
    expect(lyricsText(make({ lyrics: '[Gmaj7]Oh [Am7]my\nEv[Cadd9]e[D]ry' }), plain).split('\n').slice(2)).toEqual(['Gmaj7 Am7', 'Oh    my', '  Cadd9 D', 'Eve-----ry', '']);
  });

  it('writes the chords the way the sheet shows them', () => {
    const capo = make({ lyrics: '[A]Hey [E]now', key: 'A', capo: 2 });
    expect(lyricsText(capo, (c, k) => showChord(c, 'shapes', { ...capo, key: k }))).toContain('G   D\nHey now');
  });

  it('writes ChordPro with the shapes played over the capo, and reads it back the same', () => {
    const capo = make({ lyrics: '[Verse 1]\n[A]Hey [E]now\n\n[Pre-Chorus]\n[D]Wait\n\n{key: B}\n[B]Up', key: 'A', capo: 2, bpm: 92, tuning: [2, 9, 2, 7, 11, 4], kind: 'cover', artist: 'Someone' });
    const text = chordProText(capo);
    expect(text).toBe(`{title: Porch Light}
{artist: Someone}
{key: G}
{capo: 2}
{tempo: 92}
{time: 4/4}
{comment: Drop D tuning}

{start_of_verse: Verse 1}
[G]Hey [D]now
{end_of_verse}

{comment: Pre-Chorus}
[C]Wait

{key: A}
[A]Up
`);
    const read = readSongText(text);
    const back = songFromText(read, { title: read.title, cover: true, shapes: writtenAsShapes(read) }, now);
    for (const field of ['title', 'lyrics', 'key', 'capo', 'bpm', 'beatsPerBar', 'tuning', 'kind', 'artist'] as const) expect(back[field], field).toEqual(capo[field]);
  });

  it('reads its own plain text back', () => {
    const back = readSongText(lyricsText(song, plain));
    expect(back).toMatchObject({ title: 'Porch Light', key: 'G', bpm: 92 });
    expect(back.lyrics.startsWith('[Verse 1]\n[G]Leave the porch light [Em]on for me\n[C]I\'ll be late but [D]I\'ll be home')).toBe(true);
  });
});
