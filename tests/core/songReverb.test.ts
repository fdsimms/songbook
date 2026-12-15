import { describe, expect, it } from 'vitest';
import { reverbShape, reverbSpaceOf } from '../../src/core/effects';
import {
  DEFAULT_SONG_REVERB,
  NO_SONG_REVERB,
  nativeSongReverb,
  parseSend,
  parseSongReverb,
  sendOf,
  songReverbLevelOf,
  songReverbOf,
  songReverbWithLevel,
  songReverbWithSpace,
  songReverbUsed,
} from '../../src/core/songReverb';
import { editSong, editTrack, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import type { Song } from '../../src/core/types';

const now = new Date(2026, 11, 12, 10);

function withTracks(sends: (number | undefined)[]): Song {
  const song = newSong('Porch Light', now);
  return {
    ...song,
    tracks: sends.map((send, i) => ({ ...newTrack(`Track ${i + 1}`, now), id: `t${i}`, ...(send !== undefined ? { songReverbSend: send } : {}) })),
  };
}

describe('the song reverb', () => {
  it('starts as a hall, and keeps the space picked', () => {
    expect(songReverbOf({})).toEqual(DEFAULT_SONG_REVERB);
    expect(DEFAULT_SONG_REVERB.kind).toBe('hall');
    const plate = reverbSpaceOf('plate');
    expect(songReverbOf({ songReverb: plate })).toBe(plate);
  });

  it('is heard only once a track sends to it', () => {
    expect(songReverbUsed(withTracks([undefined, 0]))).toBe(false);
    expect(songReverbUsed(withTracks([undefined, 0.3]))).toBe(true);
    expect(nativeSongReverb(withTracks([0]))).toMatchObject({ on: false, ...reverbShape(DEFAULT_SONG_REVERB), echoOn: false });
    expect(nativeSongReverb({ ...withTracks([0.5]), songReverb: reverbSpaceOf('room') })).toMatchObject({ on: true, ...reverbShape(reverbSpaceOf('room')) });
    expect(NO_SONG_REVERB.on).toBe(false);
    expect(NO_SONG_REVERB.echoOn).toBe(false);
  });


  it('reads a send between 0 and 1, and none as absent', () => {
    expect(sendOf({})).toBe(0);
    expect(sendOf({ songReverbSend: 3 })).toBe(1);
    expect(sendOf({ songReverbSend: NaN })).toBe(0);
    expect(parseSend(0.4)).toEqual({ songReverbSend: 0.4 });
    expect(parseSend(0)).toEqual({});
    expect(parseSend('loud')).toEqual({});
  });

  it('reads a space from a song file, the default where anything is missing, and none as absent', () => {
    expect(parseSongReverb(undefined)).toBeUndefined();
    expect(parseSongReverb({ kind: 'plate' })).toEqual(reverbSpaceOf('plate'));
    expect(parseSongReverb({ kind: 'organ', length: 99, wait: 0.05 })).toEqual({ ...DEFAULT_SONG_REVERB, length: 8, wait: 0.05 });
  });
});

describe('a song with a song reverb', () => {
  it('reads back what was saved', () => {
    let s = withTracks([undefined]);
    s = editTrack(s, 't0', { songReverbSend: 0.35 }, now);
    s = editSong(s, { songReverb: { kind: 'room', length: 1.2, wait: 0.04, tone: 0.6 } }, now);
    const back = parseSong(serializeSong(s));
    expect(back.tracks[0].songReverbSend).toBe(0.35);
    expect(back.songReverb).toEqual({ kind: 'room', length: 1.2, wait: 0.04, tone: 0.6 });
  });

  it('leaves no send on a track turned down to none', () => {
    const s = editTrack(editTrack(withTracks([undefined]), 't0', { songReverbSend: 0.5 }, now), 't0', { songReverbSend: 0 }, now);
    expect('songReverbSend' in s.tracks[0]).toBe(false);
    expect('songReverb' in parseSong(serializeSong(s))).toBe(false);
  });
});

describe("the song reverb's volume", () => {
  it('is 0 dB until turned down, and a file without one reads as before', () => {
    expect(songReverbLevelOf({})).toBe(1);
    expect(parseSongReverb({ ...reverbSpaceOf('room'), level: 0.3 })).toEqual({ ...reverbSpaceOf('room'), level: 0.3 });
    expect(parseSongReverb({ ...reverbSpaceOf('room'), level: 1 })).toEqual(reverbSpaceOf('room'));
    expect(parseSongReverb({ ...reverbSpaceOf('room'), level: 2 })).toEqual(reverbSpaceOf('room'));
  });
  it('is kept when the space changes, and the space is kept when it changes', () => {
    const s = { songReverb: { ...reverbSpaceOf('room'), level: 0.4 } };
    expect(songReverbWithSpace(s, reverbSpaceOf('plate'))).toEqual({ ...reverbSpaceOf('plate'), level: 0.4 });
    expect(songReverbWithSpace({}, reverbSpaceOf('plate'))).toEqual(reverbSpaceOf('plate'));
    expect(songReverbWithLevel(s, 1)).toEqual(reverbSpaceOf('room'));
    expect(songReverbWithLevel({}, 0.5)).toEqual({ ...DEFAULT_SONG_REVERB, level: 0.5 });
  });
  it('goes to the engine, and is saved with the song', () => {
    let s = withTracks([0.3]);
    expect(nativeSongReverb(s).level).toBe(1);
    expect(NO_SONG_REVERB).toMatchObject({ level: 1, echoLevel: 1 });
    s = editSong(s, { songReverb: songReverbWithLevel(s, 0.5) }, now);
    expect(nativeSongReverb(s).level).toBe(0.5);
    expect(parseSong(serializeSong(s)).songReverb).toEqual({ ...DEFAULT_SONG_REVERB, level: 0.5 });
  });
});

