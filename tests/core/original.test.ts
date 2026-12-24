import { describe, expect, it } from 'vitest';
import { artworkAt, parseOriginal, parseSearch, searchTermFor, searchUrl } from '../../src/core/original';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/library';
import { editSong, newSong, parseSong } from '../../src/core/song';

const now = new Date(2026, 11, 15, 12);

const reply = {
  resultCount: 4,
  results: [
    { wrapperType: 'track', kind: 'song', trackId: 1440853433, trackName: 'Through My Sails', artistName: 'Neil Young & Crazy Horse', collectionName: 'Zuma', artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/abc/100x100bb.jpg', trackViewUrl: 'https://music.apple.com/us/album/x/1?i=2' },
    { wrapperType: 'track', kind: 'music-video', trackId: 5, trackName: 'A video', artistName: 'Someone' },
    { wrapperType: 'track', kind: 'song', trackName: 'No id', artistName: 'Someone' },
    { wrapperType: 'track', kind: 'song', trackId: 7, trackName: ' Bare ', artistName: '' },
  ],
};

describe('searching Apple Music for the original', () => {
  it('asks with the title and, for a cover, the artist', () => {
    const cover = editSong(newSong('Through My Sails', now), { kind: 'cover', artist: ' Neil Young ' }, now);
    expect(searchTermFor(cover)).toBe('Through My Sails Neil Young');
    expect(searchTermFor(newSong('Through My Sails', now))).toBe('Through My Sails');
  });

  it('puts the term in the address, encoded', () => {
    const url = searchUrl(' Rock & Roll ');
    expect(url).toContain('term=Rock%20%26%20Roll');
    expect(url).toContain('entity=song');
  });

  it('reads songs out of the reply and leaves out what is not a song or has no id', () => {
    const found = parseSearch(reply);
    expect(found.map((f) => f.id)).toEqual(['1440853433', '7']);
    expect(found[0]).toEqual({
      id: '1440853433',
      title: 'Through My Sails',
      artist: 'Neil Young & Crazy Horse',
      album: 'Zuma',
      artwork: 'https://is1-ssl.mzstatic.com/image/thumb/Music/abc/100x100bb.jpg',
      url: 'https://music.apple.com/us/album/x/1?i=2',
    });
    expect(found[1]).toEqual({ id: '7', title: 'Bare', artist: '' });
  });

  it('reads nothing from a reply that is not a list', () => {
    expect(parseSearch(null)).toEqual([]);
    expect(parseSearch({ results: 'no' })).toEqual([]);
  });

  it('asks for the album art at another size', () => {
    expect(artworkAt('https://x/y/100x100bb.jpg', 200, true)).toBe('https://x/y/200x200bb.jpg');
    expect(artworkAt('https://x/y/other.jpg', 200, true)).toBe('https://x/y/other.jpg');
    expect(artworkAt(undefined, 200, true)).toBeUndefined();
  });

  it('has no album art to load while Apple Music is off', () => {
    expect(artworkAt('https://x/y/100x100bb.jpg', 200, false)).toBeUndefined();
    expect(DEFAULT_SETTINGS.appleMusic).toBe(false);
  });
});

describe('the original kept on a song', () => {
  const original = { id: '1', title: 'Through My Sails', artist: 'Neil Young & Crazy Horse', album: 'Zuma' };

  it('is saved and read back from the song file', () => {
    const song = editSong(newSong('Through My Sails', now), { kind: 'cover', original }, now);
    const back = parseSong(JSON.stringify(song));
    expect(back?.original).toEqual(original);
  });

  it('is an absent field once removed', () => {
    const linked = editSong(newSong('Through My Sails', now), { original }, now);
    const removed = editSong(linked, { original: undefined }, now);
    expect('original' in removed).toBe(false);
    expect('original' in (parseSong(JSON.stringify(removed)) ?? {})).toBe(false);
  });

  it('is dropped when the saved link has no id or title', () => {
    expect(parseOriginal({ id: '', title: 'x' })).toBeUndefined();
    expect(parseOriginal({ id: '1', title: '  ' })).toBeUndefined();
    expect(parseOriginal('nope')).toBeUndefined();
    expect(parseOriginal({ id: 3, title: 'x', artist: 'y' })).toEqual({ id: '3', title: 'x', artist: 'y' });
  });
});

describe('the Apple Music setting', () => {
  it('starts off, so nothing is sent to Apple until it is turned on', () => {
    expect(DEFAULT_SETTINGS.appleMusic).toBe(false);
    expect(parseSettings(null).appleMusic).toBe(false);
    expect(parseSettings('{"version":1}').appleMusic).toBe(false);
  });

  it('reads back as saved', () => {
    expect(parseSettings('{"version":1,"appleMusic":true}').appleMusic).toBe(true);
    expect(parseSettings('{"version":1,"appleMusic":"yes"}').appleMusic).toBe(false);
  });
});
