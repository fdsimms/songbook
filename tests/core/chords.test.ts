import { describe, expect, it } from 'vitest';
import { CHORD_KINDS, chordRoots, insertChord, keyChords, offeredChords, usedChords, insertSection, capoOf, chordNumber, chordViews, firstLyricLine, isChord, isMinorKey, keyTonic, letteredSections, lyricsHaveChords, parseLine, showChord, stripChords, transposeChord, transposeKey, transposeLyrics, typedKey, plainAccidentals, prettyAccidentals, keySpelling, pickedKey, keyChoice, usableView } from '../../src/core/chords';

describe('isChord', () => {
  it('knows chords from words', () => {
    for (const c of ['G', 'F#m', 'Bb', 'Cmaj7', 'Dsus4', 'A7/C#', 'Em7b5', 'Gadd9', 'C/G']) expect(isChord(c), c).toBe(true);
    for (const w of ['Chorus', 'Verse 1', 'Bridge', 'H', 'x2', '']) expect(isChord(w), w).toBe(false);
  });
});

describe('parseLine', () => {
  it('splits a line at its chords', () => {
    expect(parseLine('[G]Hello [C]there', false)).toEqual({
      kind: 'lyric',
      segments: [
        { chord: 'G', text: 'Hello ' },
        { chord: 'C', text: 'there' },
      ],
    });
  });

  it('keeps words before the first chord', () => {
    expect(parseLine('Oh [Am]my', false)).toEqual({ kind: 'lyric', segments: [{ chord: null, text: 'Oh ' }, { chord: 'Am', text: 'my' }] });
  });

  it('keeps two chords in a row and a chord at the end', () => {
    expect(parseLine('[G][D]go[C]', false)).toEqual({
      kind: 'lyric',
      segments: [
        { chord: 'G', text: '' },
        { chord: 'D', text: 'go' },
        { chord: 'C', text: '' },
      ],
    });
  });

  it('reads a bracketed word on its own line as a section', () => {
    expect(parseLine('  [Chorus] ', false)).toEqual({ kind: 'section', name: 'Chorus' });
    expect(parseLine('[G]', false)).toEqual({ kind: 'lyric', segments: [{ chord: 'G', text: '' }] });
    expect(parseLine('   ', false)).toEqual({ kind: 'blank' });
  });

  it('leaves a bracketed word inside a line as text', () => {
    expect(parseLine('say [softly] [G]now', false)).toEqual({ kind: 'lyric', segments: [{ chord: null, text: 'say [softly] ' }, { chord: 'G', text: 'now' }] });
  });
});

describe('stripChords and firstLyricLine', () => {
  it('takes chords out but leaves sections', () => {
    expect(stripChords('[Verse]\n[G]Hello [C]there')).toBe('[Verse]\nHello there');
  });
  it('finds the first sung line', () => {
    expect(firstLyricLine('[Verse 1]\n\n[G] \n[G]Hello  [C]there\nsecond')).toBe('Hello there');
    expect(firstLyricLine('')).toBe('');
  });
});

describe('transposing', () => {
  it('moves the root and the bass note, keeping flats as flats', () => {
    expect(transposeChord('F#m7/C#', 2)).toBe('G#m7/D#');
    expect(transposeChord('Bb', 2)).toBe('C');
    expect(transposeChord('Eb', -3)).toBe('C');
    expect(transposeChord('B', 1)).toBe('C');
    expect(transposeChord('C', -1)).toBe('B');
    expect(transposeChord('Chorus', 1)).toBe('Chorus');
  });
  it('moves every chord in the lyrics and nothing else', () => {
    expect(transposeLyrics('[Chorus]\n[G]Hello [Em]there [soft]', 2, 'A')).toBe('[Chorus]\n[A]Hello [F#m]there [soft]');
  });
  it('moves the key', () => {
    expect(transposeKey('G', 2)).toBe('A');
    expect(transposeKey('', 2)).toBe('');
  });
});

describe('capo shapes and numbers', () => {
  it('numbers chords by their step in the key', () => {
    expect(chordNumber('Em7', keyTonic('G')!)).toBe('6m7');
    expect(chordNumber('D/F#', keyTonic('G')!)).toBe('5/7');
    expect(chordNumber('Bb', keyTonic('F')!)).toBe('4');
    expect(chordNumber('F', keyTonic('G')!)).toBe('b7');
    expect(chordNumber('Am', keyTonic('Am')!)).toBe('1m');
    expect(keyTonic('')).toBeNull();
  });

  it('shows chords as played with a capo on', () => {
    const song = { key: 'A', capo: 2 };
    expect(showChord('A', 'shapes', song)).toBe('G');
    expect(showChord('F#m', 'shapes', song)).toBe('Em');
    expect(showChord('A', 'numbers', song)).toBe('1');
    expect(showChord('A', 'chords', song)).toBe('A');
  });

  it('offers only the views that make sense, and falls back to the chords', () => {
    expect(chordViews({ key: 'G', capo: 2 })).toEqual(['chords', 'shapes', 'numbers']);
    expect(chordViews({ key: '', capo: undefined })).toEqual(['chords']);
    expect(usableView('shapes', { key: 'G' })).toBe('chords');
    expect(showChord('G', 'numbers', { key: '' })).toBe('G');
    expect(capoOf(14)).toBe(11);
  });
});

describe('transposing into a key with flats', () => {
  const lyrics = '[G]Leave the [Em]porch light [C]on [D]for me [Bm/F#]';
  it('writes the key and chords the way the new key is written', () => {
    const key = transposeKey('G', 1);
    expect(key).toBe('Ab');
    expect(transposeLyrics(lyrics, 1, key)).toBe('[Ab]Leave the [Fm]porch light [Db]on [Eb]for me [Cm/G]');
    expect(transposeKey('G', 6)).toBe('Db');
    expect(transposeKey('Em', 1)).toBe('Fm');
    expect(transposeKey('Em', -1)).toBe('Ebm');
    expect(transposeKey('Am', 1)).toBe('Bbm');
    expect(transposeKey('Am', -1)).toBe('G#m');
  });

  it('uses sharps for a sharp key, and the writer\'s own spelling in C, Am or no key', () => {
    expect(transposeLyrics('[Bb]x [Eb]y', 2, 'E')).toBe('[C]x [F]y');
    expect(transposeLyrics('[Ab]x', 1, 'A')).toBe('[A]x');
    expect(transposeLyrics('[Db]x [F#]y', 0, 'C')).toBe('[Db]x [F#]y');
    expect(transposeLyrics('[Db]x [F#]y', 0, '')).toBe('[Db]x [F#]y');
    expect(keySpelling('D')).toBe('#');
    expect(keySpelling('Dm')).toBe('b');
    expect(keySpelling('Cmaj7')).toBeNull();
  });
});

describe('an unclosed bracket', () => {
  it("doesn't take the next chord with it", () => {
    expect(parseLine('[G Hello [C]there', false)).toEqual({ kind: 'lyric', segments: [{ chord: null, text: '[G Hello ' }, { chord: 'C', text: 'there' }] });
    expect(stripChords('[G Hello [C]there')).toBe('[G Hello there');
    expect(transposeLyrics('[G Hello [C]there', 2, 'A')).toBe('[G Hello [D]there');
  });

  it('never reaches past the end of its line', () => {
    expect(transposeLyrics('la [G\n]la [C]la', 2, '')).toBe('la [G\n]la [D]la');
    expect(stripChords('la [G\n]la')).toBe('la [G\n]la');
  });
});

describe('notes with their rarer names', () => {
  it('moves Cb, Fb, E# and B# like any other note', () => {
    expect(transposeLyrics('[Gb]one [Cb]two [Db]three', 1, 'G')).toBe('[G]one [C]two [D]three');
    expect(transposeChord('Fb', 1)).toBe('F');
    expect(transposeChord('E#m', 1)).toBe('F#m');
    expect(transposeChord('B#', 2)).toBe('D');
    expect(keyTonic('Cb')).toBe(11);
    expect(chordNumber('Cb', keyTonic('Gb')!)).toBe('4');
  });
});

describe('chords as they get typed', () => {
  it('reads the real flat and sharp signs', () => {
    expect(isChord('B♭')).toBe(true);
    expect(isChord('F♯m7')).toBe(true);
    expect(parseLine('[B♭]', false)).toEqual({ kind: 'lyric', segments: [{ chord: 'B♭', text: '' }] });
    expect(transposeLyrics('[B♭]la [F♯m]la', 2, '')).toBe('[C]la [G#m]la');
    expect(keyTonic('B♭')).toBe(10);
    expect(transposeKey('B♭', 2)).toBe('C');
    expect(chordNumber('B♭', keyTonic('F')!)).toBe('4');
  });

  it('knows a six-nine and alterations in brackets', () => {
    for (const c of ['C6/9', 'C6/9/E', 'C7(b9)', 'G7(#11)', 'C7(b9,#11)', 'Dm7(add11)', 'Cmaj7#11']) expect(isChord(c), c).toBe(true);
    for (const w of ['C()', 'C/9', 'C(', 'Coda', 'End', 'N.C.']) expect(isChord(w), w).toBe(false);
    expect(transposeChord('C6/9', 2)).toBe('D6/9');
    expect(transposeChord('C7(b9)/E', 2)).toBe('D7(b9)/F#');
  });
});

describe('keys written out', () => {
  it('knows a minor key however it is written', () => {
    for (const k of ['Am', 'F#m', 'Bbmin', 'A minor', 'A Minor', 'Amin', 'A min']) expect(isMinorKey(k), k).toBe(true);
    for (const k of ['A', 'A major', 'Amaj', 'A Major', 'AM', '']) expect(isMinorKey(k), k).toBe(false);
    expect(keySpelling('D minor')).toBe('b');
    expect(keySpelling('A minor')).toBeNull();
  });

  it('moves the tonic and keeps the rest as typed', () => {
    expect(transposeKey('G major', 2)).toBe('A major');
    expect(transposeKey('G major', 1)).toBe('Ab major');
    expect(transposeKey('A minor', 2)).toBe('B minor');
    expect(transposeKey('F# Minor', -1)).toBe('F Minor');
    expect(transposeKey('Gmaj', 2)).toBe('Amaj');
    expect(transposeKey('Bbmin', 2)).toBe('Cmin');
    expect(transposeKey('Am', -1)).toBe('G#m');
  });
});

describe('lyricsHaveChords', () => {
  it("doesn't take a section heading for a chord", () => {
    expect(lyricsHaveChords('[Chorus]\nHome again\n[Bridge]\n[Ending]')).toBe(false);
    expect(lyricsHaveChords('[Chorus]\n[G]Home again')).toBe(true);
    expect(lyricsHaveChords('')).toBe(false);
  });
});

describe('typedKey', () => {
  it("capitalizes the note's letter and leaves the rest as typed", () => {
    expect(typedKey('am')).toBe('Am');
    expect(typedKey('bb')).toBe('Bb');
    expect(typedKey('f#m')).toBe('F#m');
    expect(typedKey('g major')).toBe('G major');
    expect(typedKey('Eb')).toBe('Eb');
    expect(typedKey('')).toBe('');
  });
});

describe('the key picker', () => {
  it('writes the short form with the usual spelling for the tonic', () => {
    expect(pickedKey(7, false)).toBe('G');
    expect(pickedKey(9, true)).toBe('Am');
    expect(pickedKey(10, false)).toBe('Bb');
    expect(pickedKey(6, true)).toBe('F#m');
    expect(pickedKey(1, true)).toBe('C#m');
  });

  it('reads back every key it writes', () => {
    for (const minor of [false, true]) {
      for (let tonic = 0; tonic < 12; tonic++) expect(keyChoice(pickedKey(tonic, minor))).toEqual({ tonic, minor });
    }
  });

  it('recognizes a key typed another way, and nothing it cannot place', () => {
    expect(keyChoice('G major')).toEqual({ tonic: 7, minor: false });
    expect(keyChoice('Bbmin')).toEqual({ tonic: 10, minor: true });
    expect(keyChoice('A minor')).toEqual({ tonic: 9, minor: true });
    expect(keyChoice('AM')).toEqual({ tonic: 9, minor: false });
    expect(keyChoice('F#m7')).toBeNull();
    expect(keyChoice('')).toBeNull();
  });
});

describe('sections named by letters', () => {
  it('are told from a chord alone on its line by the lyrics around them', () => {
    expect(letteredSections('[A]\nHello\n\n[B]\nAgain\n\n[A]\nHello')).toBe(true);
    expect(letteredSections('[A]\nx\n[B]\ny\n[C]\nz')).toBe(true);
    // One letter alone, or letters that don't run from A, are chords over a bar with no words.
    expect(letteredSections('[A]\nHello')).toBe(false);
    expect(letteredSections('[G]\nHello\n[C]\nAgain')).toBe(false);
    expect(letteredSections('[B]\nHello\n[A]\nAgain')).toBe(false);
    expect(letteredSections('[G]Hello [C]there')).toBe(false);
  });

  it('are headings, and a chord anywhere else on a line', () => {
    expect(parseLine('[A]', true)).toEqual({ kind: 'section', name: 'A' });
    expect(parseLine('  [B] ', true)).toEqual({ kind: 'section', name: 'B' });
    expect(parseLine('[A] [D]', true)).toEqual({ kind: 'lyric', segments: [{ chord: 'A', text: ' ' }, { chord: 'D', text: '' }] });
    expect(parseLine('[G]Hello', true)).toEqual({ kind: 'lyric', segments: [{ chord: 'G', text: 'Hello' }] });
    // More than the letter is a chord, alone or not.
    expect(parseLine('[Am]', true).kind).toBe('lyric');
    expect(parseLine('[Bb]', true).kind).toBe('lyric');
  });

  it('are left alone by Transpose and stay when the chords are taken out', () => {
    const lyrics = '[A]\n[G]Hello [C]there\n\n[B]\n[Am]Again';
    expect(transposeLyrics(lyrics, 2, '')).toBe('[A]\n[A]Hello [D]there\n\n[B]\n[Bm]Again');
    expect(stripChords(lyrics)).toBe('[A]\nHello there\n\n[B]\nAgain');
    expect(lyricsHaveChords('[A]\nHello\n[B]\nAgain')).toBe(false);
    // A chord alone on its line still moves.
    expect(transposeLyrics('[G]\n[C]Hello', 2, '')).toBe('[A]\n[D]Hello');
  });
});

describe('insertSection', () => {
  it('adds a heading line at the end, with the cursor on the line below', () => {
    expect(insertSection('abc', 3, 'Verse')).toEqual({ lyrics: 'abc\n[Verse]\n', cursor: 12 });
  });
  it('starts the heading on its own line when the cursor is mid-line', () => {
    expect(insertSection('abcdef', 3, 'Chorus')).toEqual({ lyrics: 'abc\n[Chorus]\ndef', cursor: 13 });
  });
  it('puts it above the line when the cursor is at the start of one', () => {
    expect(insertSection('abc\ndef', 4, 'Bridge')).toEqual({ lyrics: 'abc\n[Bridge]\ndef', cursor: 13 });
  });
  it('at the end of a line, does not leave a blank line behind', () => {
    expect(insertSection('abc\ndef', 3, 'Verse')).toEqual({ lyrics: 'abc\n[Verse]\ndef', cursor: 12 });
  });
  it('works on empty lyrics and a cursor past the end', () => {
    expect(insertSection('', 0, 'Intro')).toEqual({ lyrics: '[Intro]\n', cursor: 8 });
    expect(insertSection('ab', 99, 'Outro')).toEqual({ lyrics: 'ab\n[Outro]\n', cursor: 11 });
  });
  it('is read back as a section heading', () => {
    const r = insertSection('abc', 3, 'Pre-chorus');
    expect(parseLine(r.lyrics.split('\n')[1], false)).toEqual({ kind: 'section', name: 'Pre-chorus' });
  });
});

describe('chord buttons', () => {
  it('lists the chords of a key, spelled the way the key is', () => {
    expect(keyChords('G')).toEqual(['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim']);
    expect(keyChords('C')).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
    expect(keyChords('Bb')).toEqual(['Bb', 'Cm', 'Dm', 'Eb', 'F', 'Gm', 'Adim']);
    expect(keyChords('Am')).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
    expect(keyChords('F#m')).toEqual(['F#m', 'G#dim', 'A', 'Bm', 'C#m', 'D', 'E']);
    expect(keyChords('')).toEqual([]);
    expect(keyChords('nonsense')).toEqual([]);
  });
  it('every chord it offers is a chord', () => {
    for (const key of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B', 'Am', 'Ebm', 'F#m'])
      for (const chord of keyChords(key)) expect(isChord(chord)).toBe(true);
    for (const root of chordRoots('G')) for (const kind of CHORD_KINDS) expect(isChord(root + kind)).toBe(true);
  });
  it('reads the chords used in the lyrics, most used first, leaving headings out', () => {
    expect(usedChords('[Verse]\n[G]a [C]b\n[C]c [Am]d [C]e\n[Chorus]')).toEqual(['C', 'G', 'Am']);
    expect(usedChords('')).toEqual([]);
  });
  it('offers the key, then other chords the song uses', () => {
    expect(offeredChords('G', '[G]a [Bb]b [C]c [Bb]d')).toEqual({ inKey: keyChords('G'), others: ['Bb'] });
  });
  it('without a key, offers what the song uses, or a few common chords', () => {
    expect(offeredChords('', '[Dm]a [F]b').inKey).toEqual(['Dm', 'F']);
    expect(offeredChords('', 'no chords yet').inKey).toEqual(['C', 'G', 'Am', 'F', 'D', 'Em']);
  });
  it('spells the roots with flats unless the key has sharps', () => {
    expect(chordRoots('C')).toContain('Bb');
    expect(chordRoots('G')).toContain('F#');
    expect(chordRoots('G')).not.toContain('Gb');
  });
  it('inserts a chord at the cursor with no line break', () => {
    expect(insertChord('Hello there', 6, 'G')).toEqual({ lyrics: 'Hello [G]there', cursor: 9 });
    expect(insertChord('', 0, 'F#m7')).toEqual({ lyrics: '[F#m7]', cursor: 6 });
    expect(insertChord('ab', 99, 'C')).toEqual({ lyrics: 'ab[C]', cursor: 5 });
  });
});

describe('prettyAccidentals', () => {
  it('writes the real signs for a key or note', () => {
    expect(prettyAccidentals('Ebm')).toBe('E♭m');
    expect(prettyAccidentals('F# minor')).toBe('F♯ minor');
    expect(prettyAccidentals('Bb')).toBe('B♭');
    expect(prettyAccidentals('Gb4')).toBe('G♭4');
    expect(prettyAccidentals('Pulls each note to the nearest of Bb major: Bb, C, D, Eb, F, G, A.')).toBe('Pulls each note to the nearest of B♭ major: B♭, C, D, E♭, F, G, A.');
  });
  it('leaves natural keys and ordinary words alone', () => {
    expect(prettyAccidentals('G')).toBe('G');
    expect(prettyAccidentals('Am')).toBe('Am');
    expect(prettyAccidentals('Abstract')).toBe('Abstract');
    expect(prettyAccidentals('Bad Bob')).toBe('Bad Bob');
  });
  it('is undone by plainAccidentals', () => {
    expect(plainAccidentals(prettyAccidentals('Ebm'))).toBe('Ebm');
  });
});
