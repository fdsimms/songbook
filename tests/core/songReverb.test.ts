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
  songReverbHeard,
  songReverbWithLevel,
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
    const plate = { on: true, ...reverbSpaceOf('plate') };
    expect(songReverbOf({ songReverb: plate })).toBe(plate);
  });

  it('is heard only once a track sends to it', () => {
    expect(songReverbUsed(withTracks([undefined, 0]))).toBe(false);
    expect(songReverbUsed(withTracks([undefined, 0.3]))).toBe(true);
    expect(nativeSongReverb(withTracks([0]))).toMatchObject({ on: false, ...reverbShape(DEFAULT_SONG_REVERB), echoOn: false });
    expect(nativeSongReverb({ ...withTracks([0.5]), songReverb: { on: true, ...reverbSpaceOf('room') } })).toMatchObject({ on: true, ...reverbShape(reverbSpaceOf('room')) });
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
    expect(parseSongReverb({ kind: 'plate' })).toEqual({ on: true, ...reverbSpaceOf('plate') });
    expect(parseSongReverb({ kind: 'organ', length: 99, wait: 0.05 })).toEqual({ ...DEFAULT_SONG_REVERB, length: 8, wait: 0.05 });
  });
});

describe('the song reverb turned off', () => {
  const sent = (on: boolean): Song => ({ ...withTracks([0.4]), songReverb: { on, ...reverbSpaceOf('plate'), length: 3.1 } });

  it('is silent in the mix', () => {
    expect(songReverbHeard(sent(false))).toBe(false);
    expect(nativeSongReverb(sent(false)).on).toBe(false);
  });

  it('keeps its space and every send, and turned back on sounds as it did', () => {
    const off = editSong(sent(true), { songReverb: { ...songReverbOf(sent(true)), on: false } }, now);
    expect(off.songReverb).toEqual({ on: false, ...reverbSpaceOf('plate'), length: 3.1 });
    expect(off.tracks[0].songReverbSend).toBe(0.4);
    expect(parseSong(serializeSong(off)).songReverb).toEqual(off.songReverb);
    const back = editSong(off, { songReverb: { ...songReverbOf(off), on: true } }, now);
    expect(nativeSongReverb(back)).toEqual(nativeSongReverb(sent(true)));
  });

  it('is on when the song file was saved before it could be turned off', () => {
    expect(parseSongReverb({ kind: 'room' })!.on).toBe(true);
    expect(parseSongReverb({ kind: 'room', on: 'no' })!.on).toBe(true);
    expect(parseSongReverb({ kind: 'room', on: false })!.on).toBe(false);
    expect(songReverbOf({}).on).toBe(true);
  });
});

describe('a song with a song reverb', () => {
  it('reads back what was saved', () => {
    let s = withTracks([undefined]);
    s = editTrack(s, 't0', { songReverbSend: 0.35 }, now);
    s = editSong(s, { songReverb: { on: true, kind: 'room', length: 1.2, wait: 0.04, tone: 0.6 } }, now);
    const back = parseSong(serializeSong(s));
    expect(back.tracks[0].songReverbSend).toBe(0.35);
    expect(back.songReverb).toEqual({ on: true, kind: 'room', length: 1.2, wait: 0.04, tone: 0.6 });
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
    expect(parseSongReverb({ ...reverbSpaceOf('room'), level: 0.3 })).toEqual({ on: true, ...reverbSpaceOf('room'), level: 0.3 });
    expect(parseSongReverb({ ...reverbSpaceOf('room'), level: 1 })).toEqual({ on: true, ...reverbSpaceOf('room') });
    expect(parseSongReverb({ ...reverbSpaceOf('room'), level: 2 })).toEqual({ on: true, ...reverbSpaceOf('room') });
  });
  it('leaves the space and the switch alone, and is left out at 0 dB', () => {
    const s = { songReverb: { on: false, ...reverbSpaceOf('room'), level: 0.4 } };
    expect(songReverbWithLevel(s, 1)).toEqual({ on: false, ...reverbSpaceOf('room') });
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

