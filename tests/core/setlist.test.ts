import { describe, expect, it } from 'vitest';
import {
  addToSetlist,
  mergeSetlist,
  moveInSetlist,
  newSetlist,
  nextSetlistName,
  parseSetlist,
  removeFromSetlist,
  serializeSetlist,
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

  it('takes the notes from whichever side changed them', () => {
    expect(mergeSetlist(base, { ...base, name: 'Ours' }, setSetlistNotes(base, 'Ran long', LATER))).toMatchObject({ name: 'Ours', notes: 'Ran long' });
    expect(mergeSetlist(base, setSetlistNotes(base, 'Ours', LATER), setSetlistNotes(base, 'Theirs', LATER)).notes).toBe('Ours');
  });

  it('keeps a song twice when it was there twice', () => {
    const twice = list(['a', 'b', 'a']);
    expect(mergeSetlist(twice, twice, { ...twice, songIds: ['a', 'b'] }).songIds).toEqual(['a', 'b']);
    expect(mergeSetlist(twice, twice, twice).songIds).toEqual(['a', 'b', 'a']);
  });
});
