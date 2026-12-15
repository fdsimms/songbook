import { describe, expect, it } from 'vitest';
import { songOffers, type OfferSong } from '../../src/core/commands';
import { editSong } from '../../src/core/song';
import { newSong } from '../../src/core/song';
import { TEMPO_RANGE } from '../../src/core/timeline';

const song: OfferSong = { bpm: 84, key: 'G', capo: undefined };
const one = (query: string, s: OfferSong = song) => {
  const offers = songOffers(query, s);
  expect(offers).toHaveLength(1);
  return offers[0];
};

describe('songOffers: tempo', () => {
  it('reads the tempo however it is typed', () => {
    for (const q of ['tempo 92', 'Tempo 92', 'tempo to 92', 'tempo 92 bpm', 'bpm 92', '92 bpm', '92bpm', '  tempo   92 ']) {
      expect(one(q).changes, q).toEqual({ bpm: 92 });
    }
  });

  it('says what it is now, and once run what it was, with the change that puts it back', () => {
    const offer = one('tempo 92');
    expect(offer.title).toBe('Set the tempo to 92 BPM');
    expect(offer.subtitle).toBe('Now 84 BPM');
    expect(offer.done).toEqual({ title: 'Tempo set to 92 BPM', subtitle: 'Was 84 BPM' });
    expect(offer.undo).toEqual({ bpm: 84 });
    expect(one('tempo 92', { ...song, bpm: null }).undo).toEqual({ bpm: null });
  });

  it('refuses a tempo the metronome does not take, with the reason Song details gives', () => {
    const offer = one('tempo 400');
    expect(offer.changes).toBeNull();
    expect(offer.subtitle).toBe(TEMPO_RANGE);
  });

  it('does not offer the tempo it already is', () => {
    expect(one('tempo 84').changes).toBeNull();
    expect(one('tempo 84').title).toBe('The tempo is already 84 BPM');
  });

  it('says what to type after the word alone', () => {
    expect(one('tempo')).toMatchObject({ changes: null, subtitle: 'Type the BPM after it, e.g. tempo 92' });
  });

  it('leaves other words after it to the search', () => {
    expect(songOffers('tempo detection', song)).toEqual([]);
    expect(songOffers('tap tempo', song)).toEqual([]);
  });
});

describe('songOffers: key', () => {
  it('reads a key with its note capitalized, and sharps and flats', () => {
    expect(one('key am').changes).toEqual({ key: 'Am' });
    expect(one('key of F#m').changes).toEqual({ key: 'F#m' });
    expect(one('key bb').changes).toEqual({ key: 'Bb' });
    expect(one('Key E♭').changes).toEqual({ key: 'Eb' });
    expect(one('key A minor').changes).toEqual({ key: 'A minor' });
  });

  it('says what it was', () => {
    expect(one('key Am')).toMatchObject({ subtitle: 'Now in G', done: { title: 'Key set to Am', subtitle: 'Was G' }, undo: { key: 'G' } });
    expect(one('key Am', { ...song, key: '' })).toMatchObject({ subtitle: 'No key set yet', undo: { key: '' } });
  });

  it('refuses what is not a key, and leaves other words to the search', () => {
    expect(one('key Bm7')).toMatchObject({ changes: null, subtitle: '"Bm7" isn\'t a key. e.g. G, Am or Bb' });
    expect(songOffers('key commands', song)).toEqual([]);
    expect(songOffers('keyboard', song)).toEqual([]);
  });

  it('does not offer the key it already is', () => {
    expect(one('key g').changes).toBeNull();
  });
});

describe('songOffers: capo', () => {
  it('puts it on a fret and takes it off', () => {
    expect(one('capo 3').changes).toEqual({ capo: 3 });
    expect(one('capo on fret 3').changes).toEqual({ capo: 3 });
    expect(one('capo off', { ...song, capo: 2 })).toMatchObject({ title: 'Take the capo off', changes: { capo: undefined }, undo: { capo: 2 } });
    expect(one('no capo', { ...song, capo: 2 }).changes).toEqual({ capo: undefined });
    expect(one('capo 0', { ...song, capo: 2 }).changes).toEqual({ capo: undefined });
  });

  it('refuses a fret past 11, and does nothing with no capo to take off', () => {
    expect(one('capo 12')).toMatchObject({ changes: null, subtitle: 'A capo goes on frets 1 to 11' });
    expect(one('capo off').changes).toBeNull();
  });
});

describe('an offer and its undo', () => {
  it('puts the song back as it was', () => {
    const now = new Date(2026, 11, 15, 12);
    const start = editSong(newSong('Porch Light', now), { bpm: 84, key: 'G' }, now);
    for (const q of ['tempo 92', 'key Am', 'capo 3']) {
      const offer = one(q, start);
      const changed = editSong(start, offer.changes!, now);
      const back = editSong(changed, offer.undo!, now);
      expect({ bpm: back.bpm, key: back.key, capo: back.capo }, q).toEqual({ bpm: start.bpm, key: start.key, capo: start.capo });
    }
  });
});
