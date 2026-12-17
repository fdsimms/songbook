import { describe, expect, it } from 'vitest';
import { addAlternate, alternatesFor, chooseAlternate, editAlternate, endWith, hasEndingVersion, moveAlternates, orphanAlternates, removeAlternate, rhymeTarget, toggleEndingVersion, versionRows, withAlternateLines } from '../../src/core/alternates';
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

  it('lists the versions in the same order whichever one is in the lyrics', () => {
    const line = 'Golden amber river';
    let s = editSong(newSong('A', NOW), { lyrics: line }, NOW);
    for (const v of ['Golden amber shimmer', 'Golden amber glow']) s = addAlternate(s, line, v, NOW);
    const order = (x: typeof s) => versionRows(alternatesFor(x, x.lyrics)!).map((r) => r.text);
    expect(order(s)).toEqual([line, 'Golden amber shimmer', 'Golden amber glow']);
    s = chooseAlternate(s, 0, 1, NOW);
    expect(s.lyrics).toBe('Golden amber glow');
    expect(order(s)).toEqual([line, 'Golden amber shimmer', 'Golden amber glow']);
    s = chooseAlternate(s, 0, 0, NOW);
    expect(s.lyrics).toBe(line);
    expect(order(s)).toEqual([line, 'Golden amber shimmer', 'Golden amber glow']);
    s = chooseAlternate(s, 0, 0, NOW);
    expect(s.lyrics).toBe('Golden amber shimmer');
    expect(order(s)).toEqual([line, 'Golden amber shimmer', 'Golden amber glow']);
    // Removing a version above the line keeps the line in its row; a new one goes last.
    s = removeAlternate(s, alternatesFor(s, s.lyrics)!.id, 0, NOW);
    expect(order(s)).toEqual(['Golden amber shimmer', 'Golden amber glow']);
    s = addAlternate(s, s.lyrics, 'Golden amber stream', NOW);
    expect(order(s)).toEqual(['Golden amber shimmer', 'Golden amber glow', 'Golden amber stream']);
    expect(parseSong(serializeSong(s))).toEqual(s);
  });

  it('retitles a song named from its first line when that line is swapped', () => {
    let s = addAlternate(song(), '[G]Leave the porch light on', '[G]Keep the kitchen light on', NOW);
    expect(s.title).toBe('A');
    s = editSong(newSong('', NOW), { lyrics: '[G]Leave the porch light on\nI am coming home' }, NOW);
    s = addAlternate(s, '[G]Leave the porch light on', '[G]Keep the kitchen light on', NOW);
    expect(s.title).toBe('Leave the porch light on');
    expect(chooseAlternate(s, 0, 0, NOW).title).toBe('Keep the kitchen light on');
  });

  it('rewrites a version in place, dropping one that comes out the same as another', () => {
    let s = addAlternate(song(), 'I am coming home', 'I will be hom', NOW);
    s = addAlternate(s, 'I am coming home', 'Coming home', NOW);
    const id = alternatesFor(s, 'I am coming home')!.id;
    const fixed = editAlternate(s, id, 0, ' I will be home ', NOW);
    expect(alternatesFor(fixed, 'I am coming home')?.options).toEqual(['I will be home', 'Coming home']);
    expect(editAlternate(s, id, 0, '  ', NOW)).toBe(s);
    expect(editAlternate(s, id, 5, 'x', NOW)).toBe(s);
    expect(alternatesFor(editAlternate(s, id, 0, 'Coming home', NOW), 'I am coming home')?.options).toEqual(['Coming home']);
    expect(alternatesFor(editAlternate(s, id, 0, 'I am coming home', NOW), 'I am coming home')?.options).toEqual(['Coming home']);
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

describe('rhyme versions of a line', () => {
  it('replaces the last word, keeping chords and punctuation', () => {
    expect(endWith('[G]Leave the porch [Em]light,', 'night')).toBe('[G]Leave the porch [Em]night,');
    expect(endWith('Leave the porch light [Em]', 'night')).toBe('Leave the porch night [Em]');
    expect(endWith("I'm on fire (yeah)", 'higher')).toBe("I'm on higher (yeah)");
    expect(endWith("Don't stop", "won't")).toBe("Don't won't");
    expect(endWith('[Verse]', 'night')).toBe('[Verse]');
    expect(endWith('Hold on', ' ')).toBe('Hold on');
  });

  it('rhymes with the sung line before, skipping headings and blanks', () => {
    const lyrics = '[Verse]\n[G]Leave the kitchen light on tonight\n\nI am coming home';
    expect(rhymeTarget(lyrics, 3)).toBe('tonight');
    expect(rhymeTarget(lyrics, 1)).toBe('');
  });

  it('toggles a version ending in a rhyme on and off', () => {
    const raw = '[G]Leave the porch light';
    let s = toggleEndingVersion(song(), raw, 'night', NOW);
    expect(alternatesFor(s, raw)?.options).toEqual(['[G]Leave the porch night']);
    expect(hasEndingVersion(s, raw, 'night')).toBe(true);
    s = toggleEndingVersion(s, raw, 'night', NOW);
    expect(s.alternates).toBeUndefined();
    expect(hasEndingVersion(s, raw, 'night')).toBe(false);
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
