import { describe, expect, it } from 'vitest';
import { checkSong } from '../../mcp/src/check';
import { addAlternate } from '../../src/core/alternates';
import { editSong, newSong } from '../../src/core/song';
import { setSureness } from '../../src/core/sureness';

const NOW = new Date(2026, 11, 11, 12);
const song = (lyrics: string, key = '') => editSong(newSong('Test', NOW), { lyrics, key }, NOW);
const kinds = (lyrics: string, key = '') => checkSong(song(lyrics, key)).map((f) => f.kind);

describe('checkSong', () => {
  it('finds nothing in a tidy song', () => {
    const lyrics = '[Verse]\n[G]Walking down the [C]road tonight\n[G]Nothing but the [D]stars in sight\n\n[Chorus]\n[Em]Carry me [C]home';
    expect(checkSong(song(lyrics, 'G'))).toEqual([]);
  });

  it('finds a note written as both a sharp and a flat', () => {
    const f = checkSong(song('[C#]one line here\n[Db]another line here'));
    expect(f).toEqual([expect.objectContaining({ kind: 'chord-spelling', lines: [1, 2] })]);
  });

  it('leaves a sharp and an unrelated flat alone', () => {
    expect(kinds('[F#]one line here\n[Bb]another line here')).toEqual([]);
  });

  it('finds a section heading written two ways', () => {
    const f = checkSong(song('[Chorus]\nla\n\n[chorus]\nla'));
    expect(f).toEqual([expect.objectContaining({ kind: 'section-name', lines: [1, 4] })]);
  });

  it('finds two long lines a letter apart, and not identical or short ones', () => {
    expect(checkSong(song('[G]the river runs down to the sea\n\nthe river runs down to the se'))).toEqual([expect.objectContaining({ kind: 'near-repeat', lines: [1, 3] })]);
    expect(kinds('the river runs down to the sea\n\nthe river runs down to the sea')).toEqual([]);
    expect(kinds('go home now\n\ngo home nom')).toEqual([]);
  });

  it('finds a line with no chords between lines that have them', () => {
    const f = checkSong(song('[G]first line of the verse\nsecond line of the verse\n[C]third line of the verse'));
    expect(f).toEqual([expect.objectContaining({ kind: 'missing-chords', lines: [2] })]);
    expect(kinds('[G]first line of the verse\nsecond line of the verse\nthird line of the verse')).toEqual([]);
  });

  it('checks each line against the key it is in after a key change', () => {
    const lyrics = '[Verse]\n[G]one\n[Chorus]\n{key: A}\n[A]two\n[D]three\n[E]four';
    expect(checkSong(song(lyrics, 'G'))).toEqual([]);
    expect(kinds('[Verse]\n[G]one\n{key: A}\n[G]two', 'G')).toEqual(['outside-key']);
    expect(checkSong(song('{key: A}\n[G]two', 'G'))[0].detail).toBe("G is the b7 of A, which isn't in its scale.");
  });

  it('notes chords outside the key once each, for major and minor', () => {
    const f = checkSong(song('[G]one\n[Eb]two\n[Eb]three', 'G'));
    expect(f).toEqual([expect.objectContaining({ kind: 'outside-key', lines: [2], detail: "Eb is the b6 of G, which isn't in its scale." })]);
    expect(kinds('[Am]one\n[C]two\n[G]three\n[E]four', 'Am')).toEqual([]);
    expect(kinds('[Am]one\n[Bb]two', 'Am')).toEqual(['outside-key']);
  });

  it('reads a key in a mode by its own notes', () => {
    expect(kinds('[G]one\n[F]two\n[C]three', 'G mixolydian')).toEqual([]);
    expect(kinds('[G]one\n[F#m]two', 'G mixolydian')).toEqual(['outside-key']);
    expect(kinds('[Dm]one\n[G]two\n[C]three', 'D dorian')).toEqual([]);
  });

  it('skips the key checks when there is no key', () => {
    expect(kinds('[Eb]one')).toEqual([]);
  });

  it('finds other versions whose line was edited away', () => {
    const base = song('the first line\nthe second line');
    const withAlt = addAlternate(base, 'the first line', 'another first line', NOW);
    expect(checkSong(withAlt)).toEqual([]);
    const edited = { ...withAlt, lyrics: 'the first line changed\nthe second line' };
    expect(checkSong(edited)).toEqual([expect.objectContaining({ kind: 'stale-versions', lines: [] })]);
  });

  it('lists the lines marked placeholder or unsure, by number, and nothing for the rest', () => {
    let s = song('[Verse]\nfirst line of it\nsecond line of it\nthird line of it\nfourth line of it\n\n[D] [A]');
    s = setSureness(s, 1, 'placeholder', NOW);
    s = setSureness(s, 2, 'unsure', NOW);
    s = setSureness(s, 3, 'done', NOW);
    s = setSureness(s, 4, 'placeholder', NOW);
    expect(checkSong(s).filter((f) => f.kind === 'not-sure-yet')).toEqual([
      { kind: 'not-sure-yet', lines: [2, 5], detail: '2 lines are marked placeholder.' },
      { kind: 'not-sure-yet', lines: [3], detail: '1 line is marked unsure.' },
    ]);
  });

  it('never puts the lyrics in a finding', () => {
    const lyrics = '[G]the river runs down to the sea\n\nthe river runs down to the se';
    for (const f of checkSong(song(lyrics))) expect(f.detail).not.toMatch(/river|sea/);
  });
});
