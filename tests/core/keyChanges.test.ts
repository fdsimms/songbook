import { describe, expect, it } from 'vitest';
import { keyLineKey, lyricTextLines, parseLine, stripChords, transposeLyrics, lyricsHaveChords } from '../../src/core/chords';
import { repeatsIn } from '../../src/core/repeats';
import { chordUnder, hasKeyChanges, insertKeyChange, sectionKey, isKeyLine, keyAtCursor, keyAtLine, keyAtTime, keyChangeLine, keyChanges, lineKeys } from '../../src/core/keyChanges';
import { songPhrases } from '../../src/core/ear';
import { writtenLines } from '../../src/core/focus';
import { chordSheetHtml } from '../../src/core/printSheet';
import type { Section } from '../../src/core/types';

const LYRICS = ['[Verse]', '[G]Leave the [D]porch light on', '[Last Chorus]', '{key: A}', '[A]Leave the [E]porch light on'].join('\n');

describe('a key change line', () => {
  it('is read as one, however it is spaced or cased', () => {
    expect(keyLineKey('{key: A}')).toBe('A');
    expect(keyLineKey('  {KEY:Bb minor} ')).toBe('Bb minor');
    expect(parseLine('{key: A}', false)).toEqual({ kind: 'key', key: 'A' });
  });

  it('stays text when the key cannot be read, or the line has more in it', () => {
    expect(keyLineKey('{key: nope}')).toBeNull();
    expect(keyLineKey('{key: }')).toBeNull();
    expect(parseLine('{key: nope}', false).kind).toBe('lyric');
    expect(parseLine('sing {key: A}', false).kind).toBe('lyric');
  });

  it('is not a lyric, a chord or a written line', () => {
    expect(lyricTextLines(LYRICS)).toEqual(['Leave the porch light on', 'Leave the porch light on']);
    expect(lyricsHaveChords('{key: A}')).toBe(false);
    expect(stripChords(LYRICS)).toContain('{key: A}');
    expect(writtenLines('la\n{key: A}\n\nla')).toBe(2);
    expect(isKeyLine('{key: A}')).toBe(true);
  });
});

describe('the key at a line', () => {
  it('is the song key until a change, then the change', () => {
    expect(lineKeys(LYRICS, 'G')).toEqual(['G', 'G', 'G', 'A', 'A']);
    expect(keyAtLine(LYRICS, 'G', 4)).toBe('A');
    expect(keyAtLine(LYRICS, 'G', 99)).toBe('G');
    expect(keyChanges(LYRICS)).toEqual([{ index: 3, key: 'A' }]);
    expect(hasKeyChanges(LYRICS)).toBe(true);
    expect(hasKeyChanges('[G]la')).toBe(false);
  });

  it('is the key where the cursor is', () => {
    expect(keyAtCursor(LYRICS, 'G', 0)).toBe('G');
    expect(keyAtCursor(LYRICS, 'G', LYRICS.length)).toBe('A');
    expect(keyAtCursor(LYRICS, 'G', LYRICS.indexOf('{key') + 3)).toBe('A');
  });

  it('can change again, and go back', () => {
    const back = `${LYRICS}\n[Outro]\n{key: G}\n[G]la`;
    expect(lineKeys(back, 'G').slice(-1)).toEqual(['G']);
    expect(keyAtLine(`{key: Em}\n[Em]la`, '', 1)).toBe('Em');
  });
});

describe('the key at a time', () => {
  const sections: Section[] = [
    { id: 's1', name: 'Verse', start: 0, end: 10 },
    { id: 's2', name: 'Last Chorus', start: 10, end: 20 },
  ];
  const song = { key: 'G', lyrics: LYRICS, sections };

  it('follows the lyric heading linked to the section there', () => {
    expect(keyAtTime(song, 5)).toBe('G');
    expect(keyAtTime(song, 15)).toBe('A');
  });

  it('is the song key where no heading is linked, or the lyrics never change', () => {
    expect(keyAtTime({ ...song, sections: [{ id: 'x', name: 'Intro', start: 0, end: 5 }] }, 3)).toBe('G');
    expect(keyAtTime({ ...song, lyrics: '[Verse]\n[G]la' }, 15)).toBe('G');
  });

  it('takes effect at the section whose heading the change comes before', () => {
    const before = ['[Verse]', '[G]la', '{key: A}', '[Last Chorus]', '[A]la'].join('\n');
    expect(keyAtTime({ ...song, lyrics: before }, 5)).toBe('G');
    expect(keyAtTime({ ...song, lyrics: before }, 15)).toBe('A');
    const above = ['[Verse]', '[G]la', '{key: A}', '', '[Last Chorus]', '[A]la'].join('\n');
    expect(keyAtTime({ ...song, lyrics: above }, 15)).toBe('A');
    const inside = ['[Verse]', '[G]la', '[Last Chorus]', '[A]la', '{key: B}', '[B]la'].join('\n');
    expect(keyAtTime({ ...song, lyrics: inside }, 15)).toBe('G');
  });
});

describe('putting a key change in', () => {
  it('goes on a line of its own at the cursor and leaves the cursor below it', () => {
    expect(insertKeyChange('[G]la', 0, 'A')).toEqual({ lyrics: '{key: A}\n[G]la', cursor: 9 });
    expect(insertKeyChange('[G]la', 5, 'A')).toEqual({ lyrics: '[G]la\n{key: A}\n', cursor: 15 });
    expect(insertKeyChange('ab\ncd', 2, 'A')).toEqual({ lyrics: 'ab\n{key: A}\ncd', cursor: 12 });
    expect(insertKeyChange('ab\ncd', 1, 'A').lyrics).toBe('a\n{key: A}\nb\ncd');
    expect(keyChangeLine(' Bb ')).toBe('{key: Bb}');
  });
});

describe('moving the song', () => {
  it('moves each key change with the chords, spelled the way the new key is', () => {
    expect(transposeLyrics(LYRICS, 2, 'A')).toBe(['[Verse]', '[A]Leave the [E]porch light on', '[Last Chorus]', '{key: B}', '[B]Leave the [F#]porch light on'].join('\n'));
    expect(transposeLyrics(LYRICS, -2, 'F')).toContain('{key: G}');
    expect(transposeLyrics('{key: Em}', 1, 'Ab')).toBe('{key: Fm}');
  });
});

describe('what reads the lyrics', () => {
  it('counts the ear drill from the key each phrase is in', () => {
    const lyrics = ['[Verse]', '[G]la [C]la [D]la', '', '{key: A}', '[A]la [D]la [E]la'].join('\n');
    const phrases = songPhrases({ id: 's', title: 'T', key: 'G', lyrics }, false);
    expect(phrases.map((p) => p.numbers.join(' '))).toEqual(['1 4 5']);
    expect(songPhrases({ id: 's', title: 'T', key: 'G', lyrics: `[Verse]\n[G]la [C]la [D]la\n\n[A]la [D]la [E]la` }, false).map((p) => p.numbers.join(' '))).toEqual(['1 4 5', '2 5 6']);
  });

  it('prints a key change as a heading line and the chords in its key', () => {
    const html = chordSheetHtml({ title: 'T', key: 'G', bpm: null, beatsPerBar: 4, lyrics: LYRICS }, (chord, key) => `${key}:${chord}`);
    expect(html).toContain('<div class="key">Key of A</div>');
    expect(html).toContain('G:G');
    expect(html).toContain('A:A');
    expect(html).not.toContain('{key');
  });
});

describe('a repeated section after a key change', () => {
  const lyrics = ['[Chorus]', '[C]All the [G]roads', '[Am]Lead me [D]back', '', '{key: A}', '[Chorus]'].join('\n');
  const keys = lineKeys(lyrics, 'G');

  it('starts in the key under its heading, or the one above it', () => {
    expect(sectionKey(lyrics, 'G', 0)).toBe('G');
    expect(sectionKey(lyrics, 'G', 5)).toBe('A');
    expect(sectionKey(['[Verse]', '[G]la', '[Chorus]', '{key: A}', '', '[A]la'].join('\n'), 'G', 2)).toBe('A');
    expect(sectionKey('', 'G', 0)).toBe('G');
  });

  it('plays the chords as written moved to that key', () => {
    expect(chordUnder('C', keys, 1, 'A')).toBe('D');
    expect(chordUnder('Am', keys, 2, 'A')).toBe('Bm');
    expect(chordUnder('G', keys, 1, 'G')).toBe('G');
    expect(chordUnder('G', keys, 1, '')).toBe('G');
  });

  it('is still a repeat with a key change above or under its bare heading', () => {
    expect([...repeatsIn(lyrics).keys()]).toEqual([5]);
    expect([...repeatsIn(['[Chorus]', '[C]la', '', '[Chorus]', '{key: A}'].join('\n')).keys()]).toEqual([3]);
  });
});
