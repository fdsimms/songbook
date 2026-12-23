import { describe, expect, it } from 'vitest';
import {
  addToSetlist,
  gigLines,
  gigOf,
  gigSong,
  mergeSetlist,
  moveInSetlist,
  newSetlist,
  nextSetlistName,
  parseSetlist,
  removeFromSetlist,
  serializeSetlist,
  setGig,
  setSetlistNotes,
  setlistSongs,
  setlistStep,
} from '../../src/core/setlist';
import type { Setlist, SongSummary } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);

function list(songIds: string[], name = 'Friday'): Setlist {
  return { ...newSetlist(name, NOW), id: 'set', songIds };
}
function summary(id: string): SongSummary {
  return { id, title: id } as SongSummary;
}

describe('editing a setlist', () => {
  it('adds, removes and moves songs, and marks the change', () => {
    let s = list(['a', 'b', 'c']);
    s = addToSetlist(s, 'd', LATER);
    expect(s.songIds).toEqual(['a', 'b', 'c', 'd']);
    expect(s.updatedAt).toBe(LATER.toISOString());
    expect(moveInSetlist(s, 3, 0, LATER).songIds).toEqual(['d', 'a', 'b', 'c']);
    expect(moveInSetlist(s, 0, 2, LATER).songIds).toEqual(['b', 'c', 'a', 'd']);
    expect(moveInSetlist(s, 0, 9, LATER)).toBe(s);
    expect(removeFromSetlist(s, 1, LATER).songIds).toEqual(['a', 'c', 'd']);
  });

  it('names a new one past the highest number', () => {
    expect(nextSetlistName([])).toBe('Setlist 1');
    expect(nextSetlistName([{ name: 'Setlist 3' }, { name: 'Friday' }])).toBe('Setlist 4');
  });
});

describe('setlistSongs and setlistStep', () => {
  const songs = ['a', 'c', 'd'].map(summary);
  const s = list(['a', 'gone', 'c', 'd']);

  it('skips a song deleted since', () => {
    expect(setlistSongs(s, songs).map((x) => [x.index, x.song.id])).toEqual([
      [0, 'a'],
      [2, 'c'],
      [3, 'd'],
    ]);
  });

  it('steps over it', () => {
    expect(setlistStep(s, 0, songs)).toEqual({ previous: null, next: 2, place: 1, count: 3 });
    expect(setlistStep(s, 2, songs)).toEqual({ previous: 0, next: 3, place: 2, count: 3 });
    expect(setlistStep(s, 3, songs)).toEqual({ previous: 2, next: null, place: 3, count: 3 });
  });
});

describe('parseSetlist', () => {
  it('reads what serializeSetlist writes', () => {
    const s = setSetlistNotes(list(['a', 'b']), 'Ran long. Cut a song.', LATER);
    expect(s.updatedAt).toBe(LATER.toISOString());
    expect(parseSetlist(serializeSetlist(s))).toEqual(s);
  });

  it('copes with missing parts and refuses one with no id', () => {
    expect(parseSetlist('{"id":"x","songIds":["a",3]}')).toMatchObject({ id: 'x', name: 'Setlist', songIds: ['a'], notes: '' });
    expect(() => parseSetlist('{"name":"x"}')).toThrow();
  });
});

describe('mergeSetlist', () => {
  const base = list(['a', 'b', 'c']);

  it('keeps our order, adds what they added and drops what they removed', () => {
    const ours = { ...moveInSetlist(base, 2, 0, NOW), updatedAt: LATER.toISOString() };
    const theirs = { ...base, songIds: ['a', 'c', 'x'], updatedAt: NOW.toISOString() };
    expect(mergeSetlist(base, ours, theirs).songIds).toEqual(['c', 'a', 'x']);
  });

  it('adds a song once when both added it', () => {
    const ours = addToSetlist(base, 'x', LATER);
    const theirs = addToSetlist(base, 'x', LATER);
    expect(mergeSetlist(base, ours, theirs).songIds).toEqual(['a', 'b', 'c', 'x']);
  });

  it('takes the name from whichever side changed it', () => {
    expect(mergeSetlist(base, base, { ...base, name: 'Saturday' }).name).toBe('Saturday');
    expect(mergeSetlist(base, { ...base, name: 'Ours' }, { ...base, name: 'Theirs' }).name).toBe('Ours');
  });

  it('takes the notes from whichever side changed them, and both when both wrote some', () => {
    expect(mergeSetlist(base, { ...base, name: 'Ours' }, setSetlistNotes(base, 'Ran long', LATER))).toMatchObject({ name: 'Ours', notes: 'Ran long' });
    expect(mergeSetlist(base, setSetlistNotes(base, 'Ours', LATER), setSetlistNotes(base, 'Theirs', LATER)).notes).toBe('Theirs\nOurs');
  });

  it('keeps a song twice when it was there twice', () => {
    const twice = list(['a', 'b', 'a']);
    expect(mergeSetlist(twice, twice, { ...twice, songIds: ['a', 'b'] }).songIds).toEqual(['a', 'b']);
    expect(mergeSetlist(twice, twice, twice).songIds).toEqual(['a', 'b', 'a']);
  });
});

describe("a setlist's key and capo for a song", () => {
  const song = { key: 'G', capo: 2, lyrics: '[G]Hello [C]there [Em]you' };
  const base = list(['a', 'b']);

  it('sets them, marks the change and keeps the song as it is', () => {
    const s = setGig(base, song, 'a', { key: 'A', capo: 0 }, LATER);
    expect(gigOf(s, 'a')).toEqual({ key: 'A', capo: 0 });
    expect(s.updatedAt).toBe(LATER.toISOString());
    expect(gigOf(s, 'b')).toEqual({});
    expect(song).toEqual({ key: 'G', capo: 2, lyrics: '[G]Hello [C]there [Em]you' });
  });

  it('takes one back with null, and leaves out what the song already has', () => {
    const s = setGig(base, song, 'a', { key: 'A', capo: 0 }, NOW);
    expect(gigOf(setGig(s, song, 'a', { key: null }, LATER), 'a')).toEqual({ capo: 0 });
    expect(gigOf(setGig(s, song, 'a', { capo: 2 }, LATER), 'a')).toEqual({ key: 'A' });
    expect(setGig(setGig(s, song, 'a', { key: 'G' }, LATER), song, 'a', { capo: null }, LATER)).not.toHaveProperty('gigs');
    expect(setGig(base, song, 'a', { key: 'G', capo: 2 }, LATER)).not.toHaveProperty('gigs');
  });

  it('keeps only a key the song can move from, and a capo within the neck', () => {
    expect(gigOf(setGig(base, { key: '', capo: 0 }, 'a', { key: 'D' }, LATER), 'a')).toEqual({});
    expect(gigOf(setGig(base, song, 'a', { key: 'nope' }, LATER), 'a')).toEqual({});
    expect(gigOf(setGig(base, song, 'a', { capo: 40 }, LATER), 'a')).toEqual({ capo: 11 });
    expect(gigOf(setGig(base, song, 'a', { capo: -3 }, LATER), 'a')).toEqual({ capo: 0 });
  });

  it('goes with the last copy of the song', () => {
    const s = setGig(addToSetlist(base, 'a', NOW), song, 'a', { capo: 5 }, NOW);
    expect(s.songIds).toEqual(['a', 'b', 'a']);
    expect(gigOf(removeFromSetlist(s, 0, LATER), 'a')).toEqual({ capo: 5 });
    expect(removeFromSetlist(removeFromSetlist(s, 0, LATER), 1, LATER)).not.toHaveProperty('gigs');
  });

  it('plays the song in the gig key and capo', () => {
    expect(gigSong(song, {})).toEqual(song);
    expect(gigSong(song, { key: 'A' })).toEqual({ key: 'A', capo: 2, lyrics: '[A]Hello [D]there [F#m]you' });
    expect(gigSong(song, { key: 'Eb', capo: 0 })).toEqual({ key: 'Eb', capo: 0, lyrics: '[Eb]Hello [Ab]there [Cm]you' });
    expect(gigSong(song, { capo: 4 })).toEqual({ ...song, capo: 4 });
    expect(gigSong({ ...song, key: '' }, { key: 'A' }).lyrics).toBe(song.lyrics);
  });

  it('says what it changes, a line each', () => {
    expect(gigLines({})).toEqual([]);
    expect(gigLines({ key: 'D', capo: 2 })).toEqual(['Key of D', 'Capo 2']);
    expect(gigLines({ capo: 0 })).toEqual(['No capo']);
  });

  it('is saved and read back, and a hand-edited file is cleaned up', () => {
    const s = setGig(base, song, 'a', { key: 'A', capo: 0 }, LATER);
    expect(parseSetlist(serializeSetlist(s))).toEqual(s);
    expect(parseSetlist(serializeSetlist(base))).not.toHaveProperty('gigs');
    expect(parseSetlist('{"id":"x","gigs":{"a":{"key":" D ","capo":99},"b":{"key":3},"c":7}}').gigs).toEqual({ a: { key: 'D', capo: 11 } });
  });

  it("merges each song's gig from whoever changed it", () => {
    const start = setGig(base, song, 'a', { capo: 3 }, NOW);
    const ours = setGig(start, song, 'a', { capo: 4 }, LATER);
    const theirs = setGig(start, song, 'b', { key: 'D' }, LATER);
    const merged = mergeSetlist(start, ours, theirs);
    expect(merged.gigs).toEqual({ a: { capo: 4 }, b: { key: 'D' } });
    const both = mergeSetlist(start, ours, setGig(start, song, 'a', { capo: 6 }, LATER));
    expect(both.gigs).toEqual({ a: { capo: 4 } });
    const mine = setGig(start, { key: 'G', capo: 2 }, 'b', { capo: 1 }, LATER);
    expect(mergeSetlist(start, mine, start).gigs).toEqual({ a: { capo: 3 }, b: { capo: 1 } });
    expect(mergeSetlist(start, start, setGig(start, song, 'a', { capo: null }, LATER))).not.toHaveProperty('gigs');
  });
});
