import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { EFFECT_STEPS, STEP_LABEL } from '../../src/core/effectOrder';
import { EFFECT_WORDS, controlMatches } from '../../src/core/effectSearch';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import type { Song } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const now = new Date(2026, 11, 15, 12);

function band(): Song {
  let song = newSong('Golden Amber Shimmer', now);
  song = addTrack(song, { ...newTrack('Vocals', now), id: 'vox', effects: { ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true, amount: 0.5 } } }, now);
  song = addTrack(song, { ...newTrack('Guitar', now), id: 'gtr' }, now);
  song = addTrack(song, { ...newTrack('Bass', now), id: 'bass' }, now);
  return song;
}

const ids = (query: string, picked: string | null = null) => controlMatches(query, band(), picked).map((m) => m.id);

describe('controlMatches', () => {
  it('finds compression on every track when none is picked, with what each is set to, Glue first so many tracks cannot push it off', () => {
    const found = controlMatches('compress', band(), null);
    expect(found.map((m) => m.id)).toEqual(['control:wholeMix:glue', 'control:vox:compression', 'control:gtr:compression', 'control:bass:compression']);
    expect(found[1]).toMatchObject({ title: 'Compression on Vocals', subtitle: 'Medium, starts at \u221218 dB' });
    expect(found[2].subtitle).toBe('Off');
    expect(found[0]).toMatchObject({ title: 'Glue on the whole mix', subtitle: 'Off', target: { kind: 'wholeMix' } });
  });

  it("puts the picked track's first, named only by the effect, under the track's name", () => {
    const [first, second] = controlMatches('compress', band(), 'gtr');
    expect(first).toMatchObject({ id: 'control:gtr:compression', title: 'Compression', context: 'Guitar' });
    expect(second.context).toBeUndefined();
    expect(second.id).toBe('control:wholeMix:glue');
  });

  it('takes a track named in the search', () => {
    expect(ids('bass eq')).toEqual(['control:bass:eq']);
    expect(ids('eq bass')).toEqual(['control:bass:eq']);
    // Named beats picked: the search says which.
    expect(ids('bass eq', 'vox')).toEqual(['control:bass:eq']);
  });

  it("doesn't take a track's name alone as its effects", () => {
    expect(ids('vocals')).toEqual([]);
    expect(ids('bass')).toEqual([]);
  });

  it('finds an effect by its other words, under one found by its name', () => {
    expect(ids('delay', 'vox')[0]).toBe('control:vox:echo');
    const byName = controlMatches('echo', band(), null)[0].tier;
    const byWord = controlMatches('delay', band(), null)[0].tier;
    expect(byName).toBeGreaterThan(byWord);
  });

  it("finds nothing for words that aren't an effect's or a track's", () => {
    expect(ids('zebra')).toEqual([]);
    expect(ids('compress zebra')).toEqual([]);
    expect(ids('')).toEqual([]);
  });

  it('leaves Glue out of a song with no tracks', () => {
    expect(controlMatches('glue', newSong('Empty', now), null)).toEqual([]);
  });

  it("doesn't use \"comp\", which is comping takes", () => {
    for (const effect of EFFECT_STEPS) expect(EFFECT_WORDS[effect]).not.toContain('comp');
    expect(Object.keys(EFFECT_WORDS).sort()).toEqual(Object.keys(STEP_LABEL).sort());
  });
});

describe('Real room', () => {
  it('is found on the picked track by its name and other words, with what it is set to', () => {
    const s = songInARoom();
    expect(controlMatches('real room', s, 'v')[0]).toMatchObject({ title: 'Real room', context: 'Vocal', subtitle: 'Stairwell, once through, 50%', target: { effect: 'room' } });
    expect(controlMatches('stairwell', s, 'v').map((m) => m.title)).toContain('Real room');
    expect(controlMatches('real room', songInARoom({ rooms: undefined, room: undefined }), 'v')[0].subtitle).toBe('No room recorded yet');
  });

  it('is not offered on a reference or a group', () => {
    expect(controlMatches('real room', songInARoom({ reference: true }), 'v')).toEqual([]);
    expect(controlMatches('real room', songInARoom({ isGroup: true, clips: [] }), 'v')).toEqual([]);
  });
});
