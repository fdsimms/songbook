import { describe, expect, it } from 'vitest';
import { addAlternate, alternatesFor, chooseAlternate, moveAlternates, orphanAlternates, removeAlternate, withAlternateLines } from '../../src/core/alternates';
import { mergeSong } from '../../src/core/merge';
import { editSong, newSong, parseSong, serializeSong } from '../../src/core/song';

const NOW = new Date(2026, 11, 11, 12);

function song() {
  return editSong(newSong('A', NOW), { lyrics: '[Verse]\n[G]Leave the porch light on\nI am coming home' }, NOW);
}

describe('other versions of a line', () => {
  it('adds versions, ignoring blanks, repeats and the line itself', () => {
    let s = addAlternate(song(), '[G]Leave the porch light on', 'Keep the kitchen light on', NOW);
    s = addAlternate(s, '  [G]Leave the porch light on ', 'Keep the kitchen light on', NOW);
    s = addAlternate(s, '[G]Leave the porch light on', '  ', NOW);
    s = addAlternate(s, '[G]Leave the porch light on', '[G]Leave the porch light on', NOW);
    expect(alternatesFor(s, '[G]Leave the porch light on')?.options).toEqual(['Keep the kitchen light on']);
    expect(alternatesFor(s, 'I am coming home')).toBeNull();
    expect(parseSong(serializeSong(s))).toEqual(s);
  });

  it('swaps a version in and keeps the old line as a version', () => {
    let s = addAlternate(song(), '[G]Leave the porch light on', '[G]Keep the kitchen light on', NOW);
    s = chooseAlternate(s, 1, 0, NOW);
    expect(s.lyrics.split('\n')[1]).toBe('[G]Keep the kitchen light on');
    expect(alternatesFor(s, '[G]Keep the kitchen light on')?.options).toEqual(['[G]Leave the porch light on']);
    expect(chooseAlternate(s, 2, 0, NOW)).toBe(s);
  });

  it('removes a version, and the set with its last one', () => {
    let s = addAlternate(song(), 'I am coming home', 'I will be home', NOW);
    s = addAlternate(s, 'I am coming home', 'Coming home', NOW);
    const id = alternatesFor(s, 'I am coming home')!.id;
    s = removeAlternate(s, id, 0, NOW);
    expect(alternatesFor(s, 'I am coming home')?.options).toEqual(['Coming home']);
    s = removeAlternate(s, id, 0, NOW);
    expect(s.alternates).toBeUndefined();
  });

  it('lists versions whose line was edited away, and files them under another line', () => {
    let s = addAlternate(song(), 'I am coming home', 'I will be home', NOW);
    s = editSong(s, { lyrics: s.lyrics.replace('I am coming home', 'I am on my way home') }, NOW);
    const [orphan] = orphanAlternates(s);
    expect(orphan.options).toEqual(['I will be home']);
    s = moveAlternates(s, orphan.id, 'I am on my way home', NOW);
    expect(orphanAlternates(s)).toEqual([]);
    expect(alternatesFor(s, 'I am on my way home')?.options).toEqual(['I will be home']);
  });

  it('merges versions added on two devices', () => {
    const b = song();
    const ours = addAlternate(b, 'I am coming home', 'One', NOW);
    const theirs = addAlternate(b, '[G]Leave the porch light on', 'Two', NOW);
    expect(mergeSong(b, ours, theirs).alternates).toHaveLength(2);
  });
});

describe('a change made to every line at once', () => {
  const up = (text: string) => text.replace(/\[G\]/g, '[A]').replace(/\[C#\]|\[Db\]/g, '[D]');

  it('is made to the lines versions are filed under, and to the versions', () => {
    const s = addAlternate(song(), '[G]Leave the porch light on', '[G]Keep the kitchen light on', NOW);
    const moved = withAlternateLines({ ...s, lyrics: up(s.lyrics) }, up);
    expect(orphanAlternates(moved)).toEqual([]);
    expect(alternatesFor(moved, '[A]Leave the porch light on')?.options).toEqual(['[A]Keep the kitchen light on']);
    expect(alternatesFor(moved, '[A]Leave the porch light on')?.id).toBe(alternatesFor(s, '[G]Leave the porch light on')?.id);
  });

  it('puts together sets whose lines come out the same, and leaves a song with none alone', () => {
    let s = editSong(newSong('A', NOW), { lyrics: '[C#]la\n[Db]la' }, NOW);
    s = addAlternate(s, '[C#]la', 'one', NOW);
    s = addAlternate(s, '[Db]la', 'two', NOW);
    s = addAlternate(s, '[Db]la', '[C#]la', NOW);
    const moved = withAlternateLines({ ...s, lyrics: up(s.lyrics) }, up);
    expect(moved.alternates).toHaveLength(1);
    // The version that now reads the same as its line isn't another version of it.
    expect(moved.alternates![0]).toMatchObject({ line: '[D]la', options: ['one', 'two'] });
    const plain = song();
    expect(withAlternateLines(plain, up)).toBe(plain);
  });
});
