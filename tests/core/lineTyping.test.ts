import { describe, expect, it } from 'vitest';
import { addAlternate } from '../../src/core/alternates';
import { letteredSections } from '../../src/core/chords';
import { addKeyChange, addSection, baseOf, caretBeside, caretIn, caretKept, chordAtCaret, chordOver, cursorOf, joinAbove, lineBelow, lineOf, lineParts, marksInWords, newSectionName, renameSection, typedLines, typeInto, withVersionsOf, type LineEdit } from '../../src/core/lineTyping';
import { newSong } from '../../src/core/song';

const now = new Date(2026, 11, 25, 12);
const wordsOf = (lyrics: string, line: number) => lineParts(lyrics.split('\n')[line], letteredSections(lyrics)).words;

/** Types on a line a key at a time, as a phone reports it: `<` is Delete. The caret starts at `at`. */
function typing(lyrics: string, line: number, at: number, keys: string): LineEdit {
  let now: LineEdit = { lyrics, line, at, kept: line };
  let run = at;
  for (const key of keys) {
    const text = wordsOf(now.lyrics, now.line);
    if (key === '<' && now.at === 0) {
      const joined = joinAbove(now.lyrics, now.line);
      if (joined) now = joined;
      run = now.at;
      continue;
    }
    const next = key === '<' ? text.slice(0, now.at - 1) + text.slice(now.at) : text.slice(0, now.at) + key + text.slice(now.at);
    const was = now;
    now = typeInto(now.lyrics, { line: now.line, text }, next, now.at, run);
    if (key === '<') run = Math.min(run, now.at);
    if (now.line !== was.line) run = now.at;
  }
  return now;
}
/** The lyrics with the caret drawn in them as `|`. */
const seen = (e: LineEdit) => {
  const at = cursorOf(e.lyrics, e);
  return `${e.lyrics.slice(0, at)}|${e.lyrics.slice(at)}`;
};

describe('lineParts and lineOf', () => {
  it('takes a line apart and puts it back as it was', () => {
    for (const raw of ['[G]Leave the porch light [Em]on for me', 'no chords', '[G] [Em] [C]', '  indented [ Am ]words', 'to[D]night', 'a [quiet] word', 'end[N.C.]', '']) {
      const parts = lineParts(raw, false);
      expect(lineOf(parts.words, parts.chords)).toBe(raw);
    }
  });
  it('gives the words alone, and where each chord falls in them', () => {
    expect(lineParts('[G]Leave the [Em]light', false)).toEqual({ kind: 'lyric', words: 'Leave the light', chords: [{ at: 0, mark: '[G]' }, { at: 10, mark: '[Em]' }] });
  });
  it("gives a section's name without its brackets", () => {
    expect(lineParts(' [Verse 2] ', false)).toEqual({ kind: 'section', words: 'Verse 2', chords: [] });
    expect(lineParts('{key: A}', false).kind).toBe('key');
  });
});

describe('caretIn and cursorOf', () => {
  const lyrics = '[Verse]\n[G]Leave the [Em]light\n[C]';
  it('counts a line in its words', () => {
    expect(caretIn(lyrics, 0)).toEqual({ line: 0, at: 0 });
    expect(caretIn(lyrics, 6)).toEqual({ line: 0, at: 5 });
    expect(caretIn(lyrics, 8)).toEqual({ line: 1, at: 0 });
    expect(caretIn(lyrics, 11)).toEqual({ line: 1, at: 0 });
    expect(caretIn(lyrics, 13)).toEqual({ line: 1, at: 2 });
    expect(caretIn(lyrics, 23)).toEqual({ line: 1, at: 10 });
  });
  it('is in front of a chord over a word, and after one with no word yet', () => {
    expect(cursorOf(lyrics, { line: 1, at: 10 })).toBe(21);
    expect(cursorOf(lyrics, { line: 1, at: 11 })).toBe(26);
    expect(cursorOf(lyrics, { line: 2, at: 0 })).toBe(lyrics.length);
  });
  it('comes back to the same place', () => {
    lyrics.split('\n').forEach((_, line) => {
      for (let at = 0; at <= wordsOf(lyrics, line).length; at++) expect(caretIn(lyrics, cursorOf(lyrics, { line, at }))).toEqual({ line, at });
    });
  });
});

describe('typeInto', () => {
  it('leaves the chords over their words', () => {
    expect(seen(typing('[G]Leave the porch [Em]light', 0, 5, 's'))).toBe('[G]Leaves| the porch [Em]light');
    expect(seen(typing('[G]Leave the porch [Em]light', 0, 15, ' on'))).toBe('[G]Leave the porch on|[Em] light'.replace('|[Em] ', '| [Em]'));
  });
  it('pushes a chord along with its word when words are typed in front of it', () => {
    expect(typing('the [Em]light', 0, 4, 'old ').lyrics).toBe('the old [Em]light');
    expect(typing('[G]Leave it', 0, 0, 'Oh, ').lyrics).toBe('Oh, [G]Leave it');
  });
  it('keeps a chord over a word whose first letter is changed', () => {
    expect(typing('so [C]when I go', 0, 4, '<W').lyrics).toBe('so [C]When I go');
    expect(typing('the [Em]ight', 0, 4, 'l').lyrics).toBe('the [Em]light');
  });
  it('puts what is typed under a chord with no word yet', () => {
    expect(typing('the [Em]', 0, 4, 'light on').lyrics).toBe('the [Em]light on');
    expect(typing('[G]', 0, 0, 'Leave').lyrics).toBe('[G]Leave');
  });
  it('keeps a chord while its word is retyped, and drops it once the caret goes back past it', () => {
    expect(typing('the [Em]light', 0, 9, '<<<<<').lyrics).toBe('the [Em]');
    expect(typing('the [Em]light', 0, 9, '<<<<<lamp').lyrics).toBe('the [Em]lamp');
    expect(typing('the [Em]light', 0, 9, '<<<<<<').lyrics).toBe('the');
  });
  it('drops the chords of words selected and deleted, and keeps the next word\'s own', () => {
    const base = { line: 0, text: 'the light on me' };
    expect(typeInto('the [Em]light [G]on me', base, 'the on me', 10, 4).lyrics).toBe('the [G]on me');
    expect(typeInto('the [Em]light [G]on me', base, 'the  me', 12, 4).lyrics).toBe('the [Em] me');
    expect(typeInto('[C]the [Em]light [G]on me', base, '', 15, 0).lyrics).toBe('[C]');
  });
  it('joins two words without losing the chord between them', () => {
    expect(typing('the [Em]light', 0, 4, '<').lyrics).toBe('the[Em]light');
    expect(typing('the [Em]light', 0, 4, '< ').lyrics).toBe('the [Em]light');
  });
  it('takes the last chord off a line of only chords', () => {
    expect(typing('[G] [Em] [C]', 0, 2, '<').lyrics).toBe('[G] [Em]');
    expect(typing('[G] [Em] [C]', 0, 2, '<<<').lyrics).toBe('');
  });

  it('splits the line at Return, with the chords on the words that move', () => {
    expect(seen(typing('[G]Leave the porch [Em]light', 0, 15, '\n'))).toBe('[G]Leave the porch\n|[Em]light');
    expect(seen(typing('[G]Leave the porch [Em]light', 0, 16, '\n'))).toBe('[G]Leave the porch\n|[Em]light');
    expect(seen(typing('[G]Leave [Em]light', 0, 11, '\n'))).toBe('[G]Leave [Em]light\n|');
    expect(seen(typing('[G]Leave', 0, 0, '\n'))).toBe('\n|[G]Leave');
  });
  it('goes on typing after a few Returns', () => {
    expect(seen(typing('One\nFour', 0, 3, '\nTwo\nThree'))).toBe('One\nTwo\nThree|\nFour');
  });
  it('makes lines of what is pasted', () => {
    expect(seen(typeInto('a\n[G]b c\nd', { line: 1, text: 'b c' }, 'b one\ntwo c', 2, 2))).toBe('a\n[G]b one\ntwo |c\nd');
  });

  it('reads a chord or a heading typed in brackets', () => {
    expect(seen(typing('so ', 0, 3, '[G]long'))).toBe('so [G]long|');
    expect(seen(typing('', 0, 0, '[Bridge]'))).toBe('[Bridge|]');
  });

  it('works out a key pressed before the field showed the new line', () => {
    const first = typing('[G]Leave the [Em]light\nnext', 0, 10, '\n');
    expect(first).toMatchObject({ lyrics: '[G]Leave the\n[Em]light\nnext', line: 1, at: 0 });
    // The field still holds both lines when an "a" is typed.
    const behind = { line: 0, text: 'Leave the \nlight' };
    const bases = [{ line: 1, text: 'light' }, behind];
    expect(baseOf(bases, 'Leave the \nalight')).toBe(1);
    expect(baseOf(bases, 'alight')).toBe(0);
    expect(seen(typeInto(first.lyrics, behind, 'Leave the \na light', 11, 11))).toBe('[G]Leave the\na |[Em]light\nnext');
    // The other half had the space.
    const other = typing('[G]Leave the [Em]light', 0, 9, '\n');
    expect(seen(typeInto(other.lyrics, { line: 0, text: 'Leave the\n light' }, 'Leave the\nx light', 10, 10))).toBe('[G]Leave the\nx| [Em]light');
  });
});

describe('joinAbove', () => {
  it('joins the line to the one above with a space, chords over their words', () => {
    expect(seen(joinAbove('[G]Leave the\n[Em]light', 1)!)).toBe('[G]Leave the |[Em]light');
    expect(seen(joinAbove('Leave \nlight', 1)!)).toBe('Leave |light');
  });
  it('takes out an empty line, and a blank line or key change above', () => {
    expect(seen(joinAbove('one\n\ntwo', 1)!)).toBe('one|\ntwo');
    expect(seen(joinAbove('one\n\ntwo', 2)!)).toBe('one\n|two');
    expect(seen(joinAbove('one\n{key: A}\ntwo', 2)!)).toBe('one\n|two');
  });
  it('goes up to the heading from an empty line, and leaves a full one alone', () => {
    expect(seen(joinAbove('[Verse]\n', 1)!)).toBe('[Verse|]');
    expect(joinAbove('[Verse]\nLeave', 1)).toBeNull();
    expect(joinAbove('one\n[Verse]', 1)).toBeNull();
    expect(joinAbove('one\n\n[Verse]', 2)).toBeNull();
    expect(joinAbove('one', 0)).toBeNull();
  });
  it('takes the chords off an empty line before the line', () => {
    expect(seen(joinAbove('one\n[G]', 1)!)).toBe('one\n|');
    expect(seen(joinAbove('[G] [Em]', 0)!)).toBe('[G]|');
  });
});

describe('chordAtCaret', () => {
  it('goes over the word the caret is in, or just after', () => {
    expect(chordAtCaret('Leave the light', { line: 0, at: 12 }, 'Em').lyrics).toBe('Leave the [Em]light');
    expect(chordAtCaret('Leave the light', { line: 0, at: 15 }, 'Em').lyrics).toBe('Leave the [Em]light');
    expect(chordAtCaret('Leave the light', { line: 0, at: 10 }, 'Em').lyrics).toBe('Leave the [Em]light');
  });
  it('waits after a space for the word typed next', () => {
    const put = chordAtCaret('Leave the ', { line: 0, at: 10 }, 'Em');
    expect(seen(put)).toBe('Leave the [Em]|');
    expect(typing(put.lyrics, 0, put.at, 'light').lyrics).toBe('Leave the [Em]light');
  });
  it('replaces the chord that is there, and takes it off', () => {
    expect(chordAtCaret('the [Em]light', { line: 0, at: 6 }, 'G').lyrics).toBe('the [G]light');
    expect(chordAtCaret('the [Em]light', { line: 0, at: 6 }, null).lyrics).toBe('the light');
    expect(chordOver('the [Em]light', { line: 0, at: 6 })).toBe('Em');
    expect(chordOver('the [Em]light', { line: 0, at: 3 })).toBeNull();
  });
  it('adds to the end of a line of only chords', () => {
    const one = chordAtCaret('', { line: 0, at: 0 }, 'G');
    const two = chordAtCaret(one.lyrics, one, 'Em');
    expect(chordAtCaret(two.lyrics, two, 'C').lyrics).toBe('[G] [Em] [C]');
  });
  it("leaves a section's name alone", () => {
    expect(chordAtCaret('[Verse]', { line: 0, at: 2 }, 'G').lyrics).toBe('[Verse]');
  });
});

describe('moving between lines', () => {
  const lyrics = '[Verse]\nLeave the light\n\non\n\n[Chorus]\n{key: A}\nHome\n\n';
  it('passes over key changes and the blank lines that end a section', () => {
    expect(typedLines(lyrics)).toEqual([0, 1, 2, 3, 5, 7]);
  });
  it('goes as far along the next line as it can', () => {
    expect(caretBeside(lyrics, { line: 1, at: 9 }, -1)).toEqual({ line: 0, at: 5 });
    expect(caretBeside(lyrics, { line: 3, at: 2 }, 1)).toEqual({ line: 5, at: 2 });
    expect(caretBeside(lyrics, { line: 7, at: 2 }, 1)).toBeNull();
  });
});

describe('sections', () => {
  it('is renamed, or taken out when its name is emptied', () => {
    expect(renameSection('[Verse]\none', 0, 'Verse 2')).toBe('[Verse 2]\none');
    expect(renameSection('[Verse]\none', 0, '  ')).toBe('one');
    expect(renameSection('one', 0, 'Verse')).toBe('one');
  });
  it('stays a heading when its name reads as a chord', () => {
    const lyrics = renameSection('[Verse]\none', 0, 'C');
    expect(lineParts(lyrics.split('\n')[0], false)).toMatchObject({ kind: 'section', words: 'C:' });
  });
  it('gets an empty line under it', () => {
    expect(seen(lineBelow('[Verse]\none', 0))).toBe('[Verse]\n|\none');
    expect(lineBelow('[Verse]\n\n[Chorus]', 0).lyrics).toBe('[Verse]\n\n[Chorus]');
  });
});

describe('addSection', () => {
  it('goes after the section the caret is in, with a line to write on', () => {
    expect(seen(addSection('[Verse]\none\ntwo\n[Chorus]\nhome', { line: 1, at: 2 }, 'Bridge'))).toBe('[Verse]\none\ntwo\n[Bridge]\n|\n[Chorus]\nhome');
    expect(seen(addSection('[Verse]\none', { line: 1, at: 3 }, 'Chorus'))).toBe('[Verse]\none\n[Chorus]\n|');
    expect(seen(addSection('[Verse]\none', { line: 0, at: 5 }, 'Chorus'))).toBe('[Verse]\none\n[Chorus]\n|');
  });
  it('keeps the blank lines between sections as they are', () => {
    expect(addSection('[Verse]\none\n\n[Chorus]\nhome\n', { line: 1, at: 2 }, 'Bridge').lyrics).toBe('[Verse]\none\n\n[Bridge]\n\n\n[Chorus]\nhome\n');
    expect(seen(addSection('[Verse]\none\n\n[Chorus]\nhome\n', { line: 4, at: 4 }, 'Bridge'))).toBe('[Verse]\none\n\n[Chorus]\nhome\n\n[Bridge]\n|');
  });
  it('takes the empty line the caret is on', () => {
    expect(seen(addSection('', { line: 0, at: 0 }, 'Verse'))).toBe('[Verse]\n|');
    expect(seen(addSection('[Verse]\none\n', { line: 2, at: 0 }, 'Chorus'))).toBe('[Verse]\none\n[Chorus]\n|');
  });
  it('is put over words with no heading yet', () => {
    expect(seen(addSection('one\ntwo', { line: 0, at: 0 }, 'Verse'))).toBe('[Verse]\n|one\ntwo');
    expect(seen(addSection('one\n\n[G]two', { line: 1, at: 0 }, 'Chorus'))).toBe('one\n[Chorus]\n|[G]two');
  });
  it('leaves the caret on the name of one that repeats another', () => {
    const song = '[Chorus]\nhome\n[Verse]\none\ntwo';
    expect(seen(addSection(song, { line: 4, at: 0 }, 'Chorus', true))).toBe('[Chorus]\nhome\n[Verse]\none\ntwo\n[Chorus|]');
    expect(seen(addSection(`${song}\n`, { line: 5, at: 0 }, 'Chorus', true))).toBe('[Chorus]\nhome\n[Verse]\none\ntwo\n[Chorus|]');
    // Over words it would be a section with those words, not a repeat.
    expect(seen(addSection('[Chorus]\nhome\n[Verse]\none\n\ntwo', { line: 4, at: 0 }, 'Chorus', true))).toBe('[Chorus]\nhome\n[Verse]\none\n\ntwo\n[Chorus|]');
  });
  it('takes the next number when there is one already', () => {
    expect(newSectionName('[Verse]\none', 'Verse')).toBe('Verse 2');
    expect(newSectionName('[Verse 1]\none\n[verse 3:]\ntwo', 'Verse')).toBe('Verse 4');
    expect(newSectionName('[Verse]\none', 'Chorus')).toBe('Chorus');
  });
});

describe('addKeyChange', () => {
  it('goes over the line, or under a section name', () => {
    expect(seen(addKeyChange('[Verse]\none', { line: 1, at: 2 }, 'A'))).toBe('[Verse]\n{key: A}\non|e');
    expect(seen(addKeyChange('[Verse]\none', { line: 0, at: 2 }, 'A'))).toBe('[Ve|rse]\n{key: A}\none');
  });
});

describe('caretKept', () => {
  it('stays in its line when lines are put in above it', () => {
    expect(caretKept('one\n[G]two', 'new\none\n[G]two', { line: 1, at: 2 })).toEqual({ line: 2, at: 2 });
    expect(caretKept('one\ntwo', 'one', { line: 1, at: 2 }).line).toBe(0);
  });
});

describe('marksInWords', () => {
  it('counts without the chords', () => {
    const mark = { pieces: [{ from: 3, to: 5 }, { from: 9, to: 11 }], sound: 'AH', color: 0, rhymes: true };
    // "[G]lo[Em]ve me": the word is "lo" and "ve" either side of a chord.
    expect(marksInWords('[G]lo[Em]ve me', [mark], true)[0].pieces).toEqual([{ from: 0, to: 2 }, { from: 2, to: 4 }]);
  });
});

describe('withVersionsOf', () => {
  const song = addAlternate({ ...newSong('Song', now), lyrics: 'one\nLeave the light\ntwo' }, 'Leave the light', 'Keep the light', now);
  const id = song.alternates![0].id;
  const typed = (lyrics: string) => withVersionsOf({ ...song, lyrics }, id, 1);
  it("keeps a line's versions with it as it is typed in", () => {
    expect(typed('one\nLeave the lights\ntwo').alternates![0]).toMatchObject({ line: 'Leave the lights', options: ['Keep the light'] });
  });
  it('waits while the line is empty, then follows what is typed there', () => {
    const empty = typed('one\n\ntwo');
    expect(empty.alternates![0].line).toBe('Leave the light');
    expect(withVersionsOf({ ...empty, lyrics: 'one\nHold\ntwo' }, id, 1).alternates![0].line).toBe('Hold');
  });
  it('stays with another line that has the same words', () => {
    expect(typed('Leave the light\nLeave the lights\ntwo').alternates![0].line).toBe('Leave the light');
  });
});
