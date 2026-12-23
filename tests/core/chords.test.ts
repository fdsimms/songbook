import { describe, expect, it } from 'vitest';
import { SECTION_NAMES } from '../../src/core/loop';
import { borrowedChords, chordsKey, isNoChord, keyMode, CHORD_KINDS, chordRoots, insertChord, keyChords, offeredChords, usedChords, insertSection, capoOf, chordNumber, chordViews, firstLyricLine, isChord, isMinorKey, keyTonic, letteredSections, lyricsHaveChords, parseLine, showChord, stripChords, transposeChord, transposeKey, transposeLyrics, typedKey, plainAccidentals, keySpelling, pickedKey, keyChoice, usableView } from '../../src/core/chords';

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
  it("offers a minor key's major V ahead of the chords the song uses", () => {
    expect(borrowedChords('Am')).toEqual(['E']);
    expect(borrowedChords('F#m')).toEqual(['C#']);
    expect(borrowedChords('Dm')).toEqual(['A']);
    expect(offeredChords('Am', '[Am]a [E]b').others).toEqual(['E']);
    expect(offeredChords('Am', '[Am]a [Bb]b [Bb]c').others).toEqual(['E', 'Bb']);
    expect(offeredChords('Am', '').others).toEqual(['E']);
  });
  it('offers no borrowed chord in a major key, another mode, or no key', () => {
    for (const key of ['C', 'G', 'D dorian', '']) expect(borrowedChords(key), key).toEqual([]);
  });
  it('picks from the usual chord qualities', () => {
    for (const kind of ['9', '6', 'add9', 'sus2', '7sus4', 'm7b5']) expect(CHORD_KINDS).toContain(kind);
    expect(new Set(CHORD_KINDS).size).toBe(CHORD_KINDS.length);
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

describe('chords written the other common ways', () => {
  const SPELLINGS = ['Cmi7', 'CmMaj7', 'Cm(maj7)', 'CmM7', 'C7alt', 'Cma7', 'CΔ7', 'CΔ', 'C-7', 'C7b9', 'C7#9', 'C7#11', 'C7b13', 'C6/9', 'C69', 'Cadd9', 'Cadd11', 'Csus2', 'Csus4', 'Csus', 'C5', 'C°', 'C°7', 'Cø', 'Cø7', 'CMaj7', 'Cmin', 'Cmi', 'C9sus4', 'C7sus', 'C13', 'am', 'em7', 'f#m', 'bbm7', 'am/g'];

  it('reads each as a chord', () => {
    for (const c of SPELLINGS) expect(isChord(c), c).toBe(true);
  });

  it('never reads a section heading as a chord', () => {
    const headings = [...SECTION_NAMES, 'Verse 1', 'Verse 2', 'Chorus x2', 'Chorus ×2', 'Bridge', 'Outro', 'Coda', 'Break', 'Breakdown', 'Ending', 'End', 'Drop', 'Build', 'Hook', 'Tag', 'Interlude', 'Instrumental', 'Refrain', 'Fade out', 'Ad lib', 'Bass', 'Beat', 'Dance', 'Amen', 'Each', 'Echo', 'Fade', 'Game', 'Gang vocals', 'a', 'b', 'e', 'bb', 'dim', 'aug', 'add9', 'soft', 'x2'];
    for (const h of headings) {
      expect(isChord(h), h).toBe(false);
      expect(parseLine(`[${h}]`, false), h).toEqual({ kind: 'section', name: h });
    }
  });

  it('moves the root and keeps the rest as written', () => {
    expect(transposeLyrics('[Cmi7] [CmMaj7] [C7alt] [Cma7] [am] [CΔ7]', 2, 'D')).toBe('[Dmi7] [DmMaj7] [D7alt] [Dma7] [bm] [DΔ7]');
    expect(transposeChord('am/g', 2)).toBe('bm/a');
    expect(transposeChord('bbm', 2)).toBe('cm');
    expect(transposeChord('Cm(maj7)/Eb', 3)).toBe('Ebm(maj7)/Gb');
  });

  it('numbers them in the key', () => {
    expect(chordNumber('am', keyTonic('C')!)).toBe('6m');
    expect(chordNumber('Gmi7', keyTonic('C')!)).toBe('5mi7');
  });
});

describe('no chord', () => {
  it('stands where a chord does, inside a line and on its own', () => {
    for (const nc of ['N.C.', 'N.C', 'NC', 'N/C', 'n.c.']) expect(isNoChord(nc), nc).toBe(true);
    expect(isChord('N.C.')).toBe(false);
    expect(parseLine('[G]stop [N.C.]right there', false)).toEqual({ kind: 'lyric', segments: [{ chord: 'G', text: 'stop ' }, { chord: 'N.C.', text: 'right there' }] });
    expect(parseLine('[N.C.]', false)).toEqual({ kind: 'lyric', segments: [{ chord: 'N.C.', text: '' }] });
  });

  it("isn't a word, a chord button or a chord to move", () => {
    expect(firstLyricLine('[N.C.]Stop right there')).toBe('Stop right there');
    expect(stripChords('[G]go [N.C.]stop')).toBe('go stop');
    expect(usedChords('[G]go [N.C.]stop [G]go')).toEqual(['G']);
    expect(transposeLyrics('[G]go [N.C.]stop', 2, 'A')).toBe('[A]go [N.C.]stop');
    expect(lyricsHaveChords('[N.C.]Stop')).toBe(false);
  });
});

describe('transposing a song with no key', () => {
  it('spells the chords the way the key they are in is written', () => {
    // G, C, D and Em are G major; up 3 is Bb major, so flats.
    expect(transposeLyrics('[G]a [C]b [D]c [Em]d [G]e', 3, '')).toBe('[Bb]a [Eb]b [F]c [Gm]d [Bb]e');
    // Down 1 from D is Db major.
    expect(transposeLyrics('[D]a [G]b [A]c [D]d', -1, '')).toBe('[Db]a [Gb]b [Ab]c [Db]d');
    // Up 4 from D is F# major.
    expect(transposeLyrics('[D]a [G]b [A]c [D]d', 4, '')).toBe('[F#]a [B]b [C#]c [F#]d');
  });

  it('writes a plain note the usual way when the chords say no key', () => {
    expect(transposeChord('A', 1)).toBe('Bb');
    expect(transposeChord('D', 1)).toBe('Eb');
    expect(transposeChord('F', 1)).toBe('F#');
    expect(transposeChord('C', 1)).toBe('Db');
  });

  it('finds the key the chords are in', () => {
    expect(chordsKey('[G]a [C]b [D]c [Em]d [G]e')).toBe('G');
    expect(chordsKey('[Am]a [F]b [C]c [G]d [Am]e')).toBe('Am');
    expect(chordsKey('[Bb]la [F#m]la')).toBeNull();
    expect(chordsKey('no chords')).toBeNull();
  });
});

describe('keys in a mode', () => {
  it('reads the mode by name, and the minor ones as minor', () => {
    expect(isMinorKey('G mixolydian')).toBe(false);
    expect(isMinorKey('G Mixolydian')).toBe(false);
    expect(isMinorKey('Gmix')).toBe(false);
    expect(isMinorKey('F lydian')).toBe(false);
    for (const k of ['D dorian', 'E phrygian', 'A aeolian', 'B locrian']) expect(isMinorKey(k), k).toBe(true);
    expect(keyMode('G mixolydian')).toBe('mixolydian');
    expect(keyMode('Am')).toBe('minor');
    expect(keyMode('Eb')).toBe('major');
  });

  it('moves the tonic and keeps the mode', () => {
    expect(transposeKey('G mixolydian', 2)).toBe('A mixolydian');
    expect(transposeKey('G mixolydian', 1)).toBe('Ab mixolydian');
    expect(transposeKey('D dorian', -1)).toBe('C# dorian');
    expect(transposeKey('Gmix', 2)).toBe('Amix');
  });

  it("offers the mode's own chords, spelled as its notes are", () => {
    expect(keyChords('G mixolydian')).toEqual(['G', 'Am', 'Bdim', 'C', 'Dm', 'Em', 'F']);
    expect(keyChords('D dorian')).toEqual(['Dm', 'Em', 'F', 'G', 'Am', 'Bdim', 'C']);
    expect(keyChords('Am')).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
    expect(keySpelling('C mixolydian')).toBe('b');
    expect(keySpelling('A mixolydian')).toBe('#');
    expect(keySpelling('G mixolydian')).toBeNull();
  });

  it('shows a mode as written in the picker', () => {
    expect(keyChoice('G mixolydian')).toBeNull();
    expect(keyChoice('G major')).toEqual({ tonic: 7, minor: false });
  });
});

describe('capo shapes in a tuning moved as a whole', () => {
  const halfDown = [3, 8, 1, 6, 10, 3];
  it('counts the tuning with the capo', () => {
    // Capo 2 and a half step down: a sounding E is fingered as an Eb shape.
    expect(showChord('E', 'shapes', { key: 'E', capo: 2, tuning: halfDown })).toBe('Eb');
    // No capo: the shapes of a song tuned a half step down are a half step up.
    expect(chordViews({ key: 'Eb', tuning: halfDown })).toContain('shapes');
    expect(showChord('Eb', 'shapes', { key: 'Eb', tuning: halfDown })).toBe('E');
    // Capo 1 on a guitar a half step down is standard pitch: nothing to show.
    expect(chordViews({ key: 'E', capo: 1, tuning: halfDown })).not.toContain('shapes');
  });
  it('counts only the capo in Drop D', () => {
    expect(showChord('A', 'shapes', { key: 'A', capo: 2, tuning: [2, 9, 2, 7, 11, 4] })).toBe('G');
    expect(chordViews({ key: 'D', tuning: [2, 9, 2, 7, 11, 4] })).not.toContain('shapes');
  });
});

describe('capo shapes in the key the fingers are in', () => {
  it('are spelled as that key is', () => {
    // Em with a capo on 3 is fingered in C#m.
    expect(showChord('Em', 'shapes', { key: 'Em', capo: 3 })).toBe('C#m');
    expect(showChord('D', 'shapes', { key: 'Em', capo: 3 })).toBe('B');
    expect(showChord('G', 'shapes', { key: 'E', capo: 1 })).toBe('Gb');
    expect(showChord('B', 'shapes', { key: 'E', capo: 5 })).toBe('F#');
    // With no key there's nothing to go by but the usual names.
    expect(showChord('C', 'shapes', { key: '', capo: 2 })).toBe('Bb');
  });
});

describe('transposing lyrics that change key', () => {
  const LIFT = '[Verse]\n[E]one [C#m]two\n{key: F}\n[F]one [Bb]two';
  it('spells each part for its own key', () => {
    expect(transposeLyrics(LIFT, 3, 'G')).toBe('[Verse]\n[G]one [Em]two\n{key: Ab}\n[Ab]one [Db]two');
    expect(transposeLyrics('[Db]la\n{key: D}\n[D]la [Em]la', 2, 'Eb')).toBe('[Eb]la\n{key: E}\n[E]la [F#m]la');
  });

  it('comes back as it was written', () => {
    expect(transposeLyrics(transposeLyrics(LIFT, 3, 'G'), -3, 'E')).toBe(LIFT);
  });

  it('spells one line, or another version of it, as the line is where it stands', () => {
    const line = '[F]one [Bb]two';
    expect(transposeLyrics(line, 3, 'G', LIFT)).toBe('[Ab]one [Db]two');
    expect(transposeLyrics('[Bb]three', 3, 'G', LIFT, line)).toBe('[Db]three');
  });
});
