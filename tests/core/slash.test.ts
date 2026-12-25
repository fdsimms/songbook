import { describe, expect, it } from 'vitest';
import { SLASH_COMMANDS, untypedSlash, commandWord, gutters, insertWord, lineAbove, slashAt, replaceWord, slashSubmitted, usedIn, wordChoices, withNote, withoutSlash } from '../../src/core/slash';
import type { SongSummary } from '../../src/core/types';

const verse = '[Verse]\nI have tumbled down\nEvery hill in town\n';

describe('slashAt', () => {
  it('opens on a "/" at the start of the caret line, with every command', () => {
    const lyrics = `${verse}/`;
    const s = slashAt(lyrics, lyrics.length)!;
    expect(s.query).toBe('');
    expect(s.matches.map((m) => m.name)).toEqual(['rhymes', 'count', 'scheme', 'stress', 'used', 'note', 'shape', 'sounds', 'deal', 'cut', 'timer']);
    expect([s.start, s.end]).toEqual([verse.length, verse.length + 1]);
  });

  it('narrows as the name is typed, and reads a word after it', () => {
    const lyrics = `${verse}/rhy down`;
    const s = slashAt(lyrics, lyrics.length)!;
    expect(s.matches.map((m) => m.name)).toEqual(['rhymes']);
    expect(s.arg).toBe('down');
  });

  it('matches whatever case it was typed in', () => {
    expect(slashAt('/RHYMES', 7)?.matches[0].name).toBe('rhymes');
  });

  it('stays out of the way of ordinary lyrics', () => {
    for (const line of ['and/or', ' /rhymes', 'love / hate', '/ I love you', '/xyz', '']) {
      expect(slashAt(line, line.length)).toBeNull();
    }
  });

  it('only reads the line the caret is on', () => {
    const lyrics = '/rhymes\nsecond line';
    expect(slashAt(lyrics, lyrics.length)).toBeNull();
    expect(slashAt(lyrics, 3)?.matches[0].name).toBe('rhymes');
  });
});

describe('withoutSlash', () => {
  it('takes the command out of its line and leaves the line break', () => {
    const lyrics = `${verse}/rhymes\nnext`;
    const s = slashAt(lyrics, verse.length + 3)!;
    expect(withoutSlash(lyrics, s)).toEqual({ lyrics: `${verse}\nnext`, cursor: verse.length });
  });
});

describe('slashSubmitted', () => {
  const typed = `${verse}/count`;
  it('reads a line break typed at the end of the command as Return', () => {
    expect(slashSubmitted(typed, `${typed}\n`, typed.length)?.matches[0].name).toBe('count');
  });
  it('ignores any other edit', () => {
    expect(slashSubmitted(typed, `${typed}s`, typed.length)).toBeNull();
    expect(slashSubmitted(typed, `${typed.slice(0, -1)}\nt`, typed.length)).toBeNull();
    expect(slashSubmitted(typed, `${typed}\n`, typed.length - 1)).toBeNull();
    expect(slashSubmitted(verse, `${verse}\n`, verse.length)).toBeNull();
  });
});

describe('commandWord and lineAbove', () => {
  it('uses the last word of the nearest line of words above', () => {
    const lyrics = `${verse}\n/rhymes`;
    const s = slashAt(lyrics, lyrics.length)!;
    expect(lineAbove(lyrics, s.start)).toBe('Every hill in town');
    expect(commandWord(lyrics, s)).toBe('town');
  });

  it('skips headings, and reads past chords', () => {
    const lyrics = '[G]Leave the porch [Em]light\n[Chorus]\n/rhymes';
    expect(commandWord(lyrics, slashAt(lyrics, lyrics.length)!)).toBe('light');
  });

  it('prefers a word typed after the command, and is empty with nothing to go on', () => {
    const lyrics = `${verse}/rhymes night`;
    expect(commandWord(lyrics, slashAt(lyrics, lyrics.length)!)).toBe('night');
    expect(commandWord('/rhymes', slashAt('/rhymes', 7)!)).toBe('');
  });
});

describe('insertWord', () => {
  it('starts a line without a space and follows a word with one', () => {
    expect(insertWord('a\n', 2, 'found')).toEqual({ lyrics: 'a\nfound', cursor: 7 });
    expect(insertWord('I stay on the', 13, 'ground')).toEqual({ lyrics: 'I stay on the ground', cursor: 20 });
    expect(insertWord('one ', 4, 'two').lyrics).toBe('one two');
  });
});

describe('gutters', () => {
  const lyrics = '[Verse]\nI have tumbled down\nEvery hill in town\n\nBut i always stood back up';
  it('counts syllables for lines of words only', () => {
    expect(gutters(lyrics, [], { count: true, scheme: false }).map((g) => g.count)).toEqual([null, 5, 6, null, 7]);
  });
  it('gives rhyme letters, and none for a line that rhymes with nothing', () => {
    expect(gutters(lyrics, [], { count: false, scheme: true }).map((g) => g.letter)).toEqual([null, 'A', 'A', null, null]);
  });
  it('shows nothing that was not asked for', () => {
    expect(gutters(lyrics, [], { count: false, scheme: false }).every((g) => g.count === null && g.letter === null)).toBe(true);
  });
  it('has one entry per line', () => {
    expect(gutters('a\nb\n', [], { count: true, scheme: true })).toHaveLength(3);
  });
});

describe('usedIn', () => {
  const song = (id: string, title: string, lyricLines: string[]) => ({ id, title, lyricLines }) as SongSummary;
  const songs = [
    song('a', 'Slow Hill', ['Nothing on the ground but rain', 'Tumbled out of every door']),
    song('b', 'Paper Boats', ['I hit the ground and laughed', 'Underground river']),
    song('c', 'This one', ['Ground control']),
  ];

  it('finds whole words in other songs, and not in the song being written', () => {
    const r = usedIn(songs, 'ground', 'c');
    expect(r.hits.map((h) => [h.title, h.line])).toEqual([
      ['Slow Hill', 'Nothing on the ground but rain'],
      ['Paper Boats', 'I hit the ground and laughed'],
    ]);
    expect(r.more).toBe(0);
  });

  it('matches a phrase in order', () => {
    expect(usedIn(songs, 'the ground', 'x').hits).toHaveLength(2);
    expect(usedIn(songs, 'ground the', 'x').hits).toHaveLength(0);
  });

  it('counts what is past the limit', () => {
    expect(usedIn(songs, 'ground', 'x', 2)).toMatchObject({ hits: expect.any(Array), more: 1 });
  });

  it('finds nothing for no words', () => {
    expect(usedIn(songs, '  ', 'x')).toEqual({ hits: [], more: 0 });
  });
});

describe('/note', () => {
  it('is found by its name, with what follows it as the note', () => {
    const lyrics = '/note slow this verse down';
    const s = slashAt(lyrics, lyrics.length)!;
    expect(s.matches.map((m) => m.name)).toEqual(['note']);
    expect(s.arg).toBe('slow this verse down');
  });

  it('adds a note as a line of its own, after what is already there', () => {
    expect(withNote('', ' try it in D ')).toBe('try it in D');
    expect(withNote('first', 'second')).toBe('first\nsecond');
    expect(withNote('first\n\n', 'second')).toBe('first\nsecond');
  });

  it('leaves the notes alone when there is nothing to add', () => {
    expect(withNote('first', '   ')).toBe('first');
  });
});

describe('untypedSlash', () => {
  it('offers every command on the caret line, with nothing typed to take out', () => {
    const lyrics = `${verse}`;
    const m = untypedSlash(lyrics, lyrics.length);
    expect(m.matches).toHaveLength(SLASH_COMMANDS.length);
    expect(m.start).toBe(lyrics.length);
    expect(m.arg).toBe('');
    expect(commandWord(lyrics, m)).toBe('town');
  });
  it('reads the line above the caret line, not the caret line itself', () => {
    const lyrics = 'first line\nsecond line';
    expect(commandWord(lyrics, untypedSlash(lyrics, 15))).toBe('line');
    expect(lineAbove(lyrics, untypedSlash(lyrics, 15).start)).toBe('first line');
  });
});

describe('wordChoices', () => {
  it('gives the last words once each, in order', () => {
    expect(wordChoices('I stay on the ground')).toEqual(['stay', 'on', 'the', 'ground']);
    expect(wordChoices('la la la love')).toEqual(['la', 'love']);
    expect(wordChoices('[G]Leave the porch [Em]light')).toEqual(['leave', 'the', 'porch', 'light']);
  });
  it('is empty for no words', () => {
    expect(wordChoices('')).toEqual([]);
  });
});

describe('replaceWord', () => {
  it('replaces the word that was just put in', () => {
    expect(replaceWord('I stay on the found', 19, 'found', 'sound')).toEqual({ lyrics: 'I stay on the sound', cursor: 19 });
  });
  it('puts the word in as usual when the last one is no longer there', () => {
    expect(replaceWord('I stay on the', 13, 'found', 'sound').lyrics).toBe('I stay on the sound');
    expect(replaceWord('I stay on the', 13, '', 'sound').lyrics).toBe('I stay on the sound');
  });
});
