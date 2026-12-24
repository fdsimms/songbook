import { describe, expect, it } from 'vitest';
import { AMOUNT_RANGE, applyOffer, NUDGE, nudgedEffects, PAN_RANGE, songOffers, trackOffers, VOLUME_RANGE, type OfferSong } from '../../src/core/commands';
import { DEFAULT_EFFECTS, effectsOf } from '../../src/core/effects';
import { addTrack, editSong, newSong, newTrack } from '../../src/core/song';
import { TEMPO_RANGE } from '../../src/core/timeline';

const song: OfferSong = { bpm: 84, key: 'G', capo: undefined, beatsPerBar: 4, tracks: [] };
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

  it('refuses a tempo that would put a pickup note before the song starts, as Song details does', () => {
    // Bar 1 at 1 s with a Keys note at the start: two beats of pickup at 120, four at 60.
    const keys = { ...newTrack('Keys', new Date(2026, 0, 1)), notes: { notes: [{ id: 'n', pitch: 60, start: 0, length: 0.25, velocity: 100 }] } };
    const offer = one('tempo 60', { ...song, bpm: 120, barOne: 1, tracks: [keys] });
    expect(offer.changes).toBeNull();
    expect(offer.subtitle).toBe('That tempo would put 1 Keys note before the song starts. Move them first, or pick a faster tempo.');
    expect(one('tempo 240', { ...song, bpm: 120, barOne: 1, tracks: [keys] }).changes).toEqual({ bpm: 240 });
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
      const changed = applyOffer(start, offer.changes!, 'stay', now);
      const back = applyOffer(changed, offer.undo!, 'stay', now);
      expect({ bpm: back.bpm, key: back.key, capo: back.capo }, q).toEqual({ bpm: start.bpm, key: start.key, capo: start.capo });
    }
  });
});

describe('trackOffers', () => {
  const vocals = { id: 't1', name: 'Vocals', volume: 1, pan: 0 };

  it('sets the picked track\'s volume in dB', () => {
    const [offer] = trackOffers('volume -6', vocals);
    expect(offer.title).toBe('Set Vocals to −6.0 dB');
    expect(offer.subtitle).toBe('Now 0.0 dB');
    expect(offer.changes).toEqual({ track: 't1', volume: expect.closeTo(0.501, 3) });
    expect(offer.undo).toEqual({ track: 't1', volume: 1 });
    expect(trackOffers('vol +3 db', vocals)[0].changes).toEqual({ track: 't1', volume: expect.closeTo(1.413, 3) });
    expect(trackOffers('volume 0', { ...vocals, volume: 0.5 })[0].changes).toEqual({ track: 't1', volume: 1 });
  });

  it('refuses a level off the slider, and says what to type after the word alone', () => {
    expect(trackOffers('volume -70', vocals)[0]).toMatchObject({ changes: null, subtitle: VOLUME_RANGE });
    expect(trackOffers('volume', vocals)[0]).toMatchObject({ changes: null, subtitle: 'Type the dB after it, e.g. volume -6' });
    expect(trackOffers('volume 0', vocals)[0].changes).toBeNull();
  });

  it('leaves other words to the search', () => {
    expect(trackOffers('volume line', vocals)).toEqual([]);
    expect(trackOffers('tempo 92', vocals)).toEqual([]);
  });

  it('changes that track and puts it back', () => {
    const now = new Date(2026, 11, 15, 12);
    const track = { ...newTrack('Vocals', now), id: 't1' };
    const song = addTrack(newSong('Porch Light', now), track, now);
    const [offer] = trackOffers('volume -6', song.tracks[0]);
    const changed = applyOffer(song, offer.changes!, 'stay', now);
    expect(changed.tracks[0].volume).toBeCloseTo(0.501, 3);
    expect(applyOffer(changed, offer.undo!, 'stay', now).tracks[0].volume).toBe(1);
  });
});

describe("trackOffers for the picked track's effects and left and right", () => {
  const now = new Date(2026, 11, 15, 12);
  const vocals = { id: 't1', name: 'Vocals', volume: 1, pan: 0 };
  const withComp = (on: boolean) => ({ ...newTrack('Vocals', now), id: 't1', effects: { ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on, amount: 0.45, threshold: -30 } } });

  it('sets an amount, turning the effect on, and puts back only that effect', () => {
    const track = withComp(false);
    const song = addTrack(newSong('Porch Light', now), track, now);
    const [offer] = trackOffers('comp 60', song.tracks[0]);
    expect(offer).toMatchObject({ id: 'effect', title: 'Turn on Compression at 60%', subtitle: 'Now off', done: { title: 'Compression set to 60%', subtitle: 'It was off' } });
    const changed = applyOffer(song, offer.changes!, 'stay', now);
    // A new Amount takes over where it starts, as moving the slider does.
    expect(effectsOf(changed.tracks[0]).compression).toEqual({ on: true, amount: 0.6, attack: 'medium', release: 'medium' });
    // Reverb turned on meanwhile stays on through the undo.
    const meanwhile = applyOffer(changed, trackOffers('reverb on', changed.tracks[0])[0].changes!, 'stay', now);
    const undone = applyOffer(meanwhile, offer.undo!, 'stay', now);
    expect(effectsOf(undone.tracks[0]).compression.on).toBe(false);
    expect(effectsOf(undone.tracks[0]).reverb.on).toBe(true);
  });

  it('says what it is now when the effect is on, and refuses the same amount', () => {
    expect(trackOffers('compression 60%', withComp(true))[0]).toMatchObject({ title: 'Set Compression to 60%', subtitle: 'Now 45%' });
    expect(trackOffers('compress 45', withComp(true))[0]).toMatchObject({ changes: null, title: 'Compression is already at 45%' });
  });

  it('turns an effect on or off by its name or other words', () => {
    expect(trackOffers('delay on', withComp(false))[0]).toMatchObject({ title: 'Turn on Echo', subtitle: 'On Vocals' });
    expect(trackOffers('de-esser on', withComp(false))[0].title).toBe('Turn on De-esser');
    expect(trackOffers('compression on', withComp(true))[0]).toMatchObject({ changes: null, title: 'Compression is already on', subtitle: 'Type off to turn it off' });
  });

  it('refuses an amount off the slider, for an effect with no one amount, or one that follows its line', () => {
    expect(trackOffers('reverb 140', withComp(false))[0]).toMatchObject({ changes: null, subtitle: AMOUNT_RANGE });
    expect(trackOffers('eq 40', withComp(false))[0]).toMatchObject({ changes: null });
    const lined = { ...withComp(false), effectLines: { reverb: { on: true, points: [{ at: 0, value: 0.5 }] } } };
    expect(trackOffers('reverb 40', lined)[0]).toMatchObject({ changes: null, subtitle: 'Its amount follows its line on the Tracks tab.' });
  });

  it('turns the low cut on and off in the EQ, where it starts off, turning the EQ on with it', () => {
    const [offer] = trackOffers('low cut on', withComp(false));
    expect(offer).toMatchObject({ title: 'Turn on Cut low rumble', subtitle: 'In the EQ on Vocals' });
    expect((offer.changes as { effects: { eq: { lowCut: boolean; on: boolean } } }).effects.eq).toMatchObject({ lowCut: true, on: true });
    expect(trackOffers('low cut off', withComp(false))[0]).toMatchObject({ changes: null, title: 'Cut low rumble is already off' });
    const cut = { ...withComp(false), effects: { ...DEFAULT_EFFECTS, eq: { ...DEFAULT_EFFECTS.eq, lowCut: true } } };
    const [off] = trackOffers('low cut off', cut);
    expect((off.changes as { effects: { eq: { lowCut: boolean; on: boolean } } }).effects.eq).toMatchObject({ lowCut: false, on: false });
  });

  it('sets left and right', () => {
    expect(trackOffers('pan left 20', vocals)[0]).toMatchObject({ title: 'Set Vocals to 20% left', subtitle: 'Now Center', changes: { track: 't1', pan: -0.2 } });
    expect(trackOffers('pan 30% right', vocals)[0].changes).toEqual({ track: 't1', pan: 0.3 });
    expect(trackOffers('pan center', { ...vocals, pan: 0.5 })[0].changes).toEqual({ track: 't1', pan: 0 });
    expect(trackOffers('pan center', vocals)[0].changes).toBeNull();
    expect(trackOffers('pan left 120', vocals)[0]).toMatchObject({ changes: null, subtitle: PAN_RANGE });
    expect(trackOffers('pan', vocals)[0]).toMatchObject({ changes: null, subtitle: 'Type the side after it, e.g. pan left 20' });
  });

  it('leaves other words to the search', () => {
    expect(trackOffers('compression', withComp(false))).toEqual([]);
    expect(trackOffers('chorus idea', withComp(false))).toEqual([]);
    expect(trackOffers('panning', vocals)).toEqual([]);
  });
});

describe('nudgedEffects', () => {
  const now = new Date(2026, 11, 15, 12);
  const track = (on: boolean) => ({ ...newTrack('Vocals', now), effects: { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on, amount: 0.98 }, compression: { ...DEFAULT_EFFECTS.compression, on, threshold: -30 } } });

  it('moves the amount and stops at the ends', () => {
    expect(nudgedEffects(track(true), 'reverb', NUDGE)?.reverb.amount).toBe(1);
    expect(nudgedEffects({ ...track(true), effects: { ...track(true).effects, reverb: { ...track(true).effects.reverb, amount: 1 } } }, 'reverb', NUDGE)).toBeNull();
    // Compression's Amount takes back where it starts, as its slider does.
    expect(nudgedEffects(track(true), 'compression', -NUDGE)?.compression).toEqual({ on: true, amount: 0.45, attack: 'medium', release: 'medium' });
  });

  it("doesn't move an effect that's off, has no one amount, or follows its line", () => {
    expect(nudgedEffects(track(false), 'reverb', NUDGE)).toBeNull();
    expect(nudgedEffects(track(true), 'eq', NUDGE)).toBeNull();
    expect(nudgedEffects({ ...track(true), effectLines: { reverb: { on: true, points: [{ at: 0, value: 0.5 }] } } }, 'reverb', -NUDGE)).toBeNull();
  });
});
