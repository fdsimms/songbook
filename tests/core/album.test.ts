import { describe, expect, it } from 'vitest';
import {
  addToAlbum,
  albumProgress,
  albumSongs,
  albumsWith,
  coverFile,
  editAlbum,
  mergeAlbum,
  moveInAlbum,
  newAlbum,
  parseAlbum,
  releaseLabel,
  removeFromAlbum,
  serializeAlbum,
  UNTITLED_ALBUM,
} from '../../src/core/album';
import type { Album, SongStatus, SongSummary } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);

function album(songIds: string[], changes: Partial<Album> = {}): Album {
  return { ...newAlbum(NOW), id: 'alb', songIds, ...changes };
}
function summary(id: string, status: SongStatus = 'writing'): SongSummary {
  return { id, title: id, status } as SongSummary;
}

describe('editing an album', () => {
  it('starts untitled, as an album with nothing on it', () => {
    expect(newAlbum(NOW)).toMatchObject({ name: UNTITLED_ALBUM, kind: 'album', songIds: [], notes: '', releaseDate: null, cover: null });
  });

  it('adds, removes and moves songs, and marks the change', () => {
    let a = addToAlbum(album(['a']), 'b', LATER);
    expect(a.songIds).toEqual(['a', 'b']);
    expect(a.updatedAt).toBe(LATER.toISOString());
    a = moveInAlbum(a, 1, 0, LATER);
    expect(a.songIds).toEqual(['b', 'a']);
    a = removeFromAlbum(a, 'b', LATER);
    expect(a.songIds).toEqual(['a']);
  });

  it('has each song once, and leaves it alone when nothing changes', () => {
    const a = album(['a', 'b']);
    expect(addToAlbum(a, 'a', LATER)).toBe(a);
    expect(removeFromAlbum(a, 'z', LATER)).toBe(a);
    expect(moveInAlbum(a, 0, 5, LATER)).toBe(a);
  });

  it('changes its details', () => {
    expect(editAlbum(album([]), { name: 'Kitchen Tapes', kind: 'ep', releaseDate: '2027-05-01' }, LATER)).toMatchObject({
      name: 'Kitchen Tapes',
      kind: 'ep',
      releaseDate: '2027-05-01',
      updatedAt: LATER.toISOString(),
    });
  });
});

describe('the songs on an album', () => {
  const songs = [summary('a', 'done'), summary('b'), summary('c', 'done')];

  it('skips a song deleted since', () => {
    expect(albumSongs(album(['a', 'gone', 'b']), songs).map(({ index, song }) => [index, song.id])).toEqual([
      [0, 'a'],
      [2, 'b'],
    ]);
  });

  it('says how many are done', () => {
    expect(albumProgress(album(['a', 'b', 'gone']), songs)).toBe('1 of 2 songs done');
    expect(albumProgress(album(['c']), songs)).toBe('1 of 1 song done');
    expect(albumProgress(album(['gone']), songs)).toBe('No songs yet');
  });

  it('finds the albums a song is on, with its track number among the songs still there', () => {
    const ep = album(['gone', 'b', 'a'], { id: 'ep' });
    const lp = album(['a'], { id: 'lp' });
    const other = album(['c'], { id: 'other' });
    expect(albumsWith([ep, lp, other], 'a', songs).map(({ album: x, track }) => [x.id, track])).toEqual([
      ['ep', 2],
      ['lp', 1],
    ]);
  });
});

describe('releaseLabel', () => {
  it('says whether it has come out yet, by the calendar day', () => {
    const late = new Date(2026, 11, 11, 23, 30);
    expect(releaseLabel('2027-05-01', late)).toBe('Releases May 1, 2027');
    expect(releaseLabel('2026-12-11', late)).toBe('Releases today');
    expect(releaseLabel('2026-12-10', late)).toBe('Released December 10, 2026');
    expect(releaseLabel(null, late)).toBeNull();
  });
});

describe('coverFile', () => {
  it('names a new file each time, with a plain extension', () => {
    expect(coverFile('alb', NOW, 'JPEG')).toBe(`alb-cover-${NOW.getTime()}.jpeg`);
    expect(coverFile('alb', LATER, '../x')).toBe(`alb-cover-${LATER.getTime()}.jpg`);
  });
});

describe('parseAlbum', () => {
  it('reads what serializeAlbum writes', () => {
    const a = album(['a', 'b'], { name: 'Kitchen Tapes', kind: 'ep', notes: 'Record at home', releaseDate: '2027-05-01', cover: 'alb-cover-1.jpg' });
    expect(parseAlbum(serializeAlbum(a))).toEqual(a);
  });

  it('copes with missing or odd parts and refuses one with no id', () => {
    const a = parseAlbum(JSON.stringify({ id: 'x', kind: 'lp', songIds: ['a', 2, 'a'], releaseDate: '2027-02-30', cover: '../../song.json' }));
    expect(a).toMatchObject({ name: UNTITLED_ALBUM, kind: 'album', songIds: ['a'], notes: '', releaseDate: null, cover: null });
    expect(() => parseAlbum('{}')).toThrow();
  });
});

describe('mergeAlbum', () => {
  const base = album(['a', 'b'], { name: 'Kitchen Tapes' });

  it('keeps our order, adds what they added and drops what they removed', () => {
    const ours = moveInAlbum(base, 1, 0, LATER);
    const theirs = removeFromAlbum(addToAlbum(base, 'c', LATER), 'a', LATER);
    expect(mergeAlbum(base, ours, theirs).songIds).toEqual(['b', 'c']);
  });

  it('adds a song once when both added it', () => {
    expect(mergeAlbum(base, addToAlbum(base, 'c', LATER), addToAlbum(base, 'c', LATER)).songIds).toEqual(['a', 'b', 'c']);
  });

  it('takes each detail from whichever side changed it, ours when both did', () => {
    const ours = editAlbum(base, { name: 'Kitchen Tapes Vol. 1', releaseDate: '2027-05-01' }, LATER);
    const theirs = editAlbum(base, { kind: 'ep', releaseDate: '2027-06-01', cover: 'alb-cover-2.jpg' }, NOW);
    expect(mergeAlbum(base, ours, theirs)).toMatchObject({
      name: 'Kitchen Tapes Vol. 1',
      kind: 'ep',
      releaseDate: '2027-05-01',
      cover: 'alb-cover-2.jpg',
      updatedAt: LATER.toISOString(),
    });
  });
});
