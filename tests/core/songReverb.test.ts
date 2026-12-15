import { describe, expect, it } from 'vitest';
import { reverbShape, reverbSpaceOf } from '../../src/core/effects';
import {
  DEFAULT_SONG_REVERB,
  NO_SONG_REVERB,
  nativeSongReverb,
  parseSend,
  parseSongReverb,
  sendOf,
  songReverbOf,
  songReverbHeard,
  songReverbSummary,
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

  it('says what it is on Layers, or that nothing is sent to it', () => {
    expect(songReverbSummary(withTracks([0.2]))).toBe('Hall');
    expect(songReverbSummary({ ...withTracks([0.2]), songReverb: { on: true, ...reverbSpaceOf('plate') } })).toBe('Plate');
    expect(songReverbSummary(withTracks([undefined]))).toBe('No tracks sent to it');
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

  it('is silent in the mix, and its row says Off', () => {
    expect(songReverbHeard(sent(false))).toBe(false);
    expect(nativeSongReverb(sent(false)).on).toBe(false);
    expect(songReverbSummary(sent(false))).toBe('Off');
    expect(songReverbSummary({ ...withTracks([undefined]), songReverb: { ...DEFAULT_SONG_REVERB, on: false } })).toBe('Off');
  });

  it('keeps its space and every send, and turned back on sounds as it did', () => {
    const off = editSong(sent(true), { songReverb: { ...songReverbOf(sent(true)), on: false } }, now);
    expect(off.songReverb).toEqual({ on: false, ...reverbSpaceOf('plate'), length: 3.1 });
    expect(off.tracks[0].songReverbSend).toBe(0.4);
    expect(parseSong(serializeSong(off)).songReverb).toEqual(off.songReverb);
    const back = editSong(off, { songReverb: { ...songReverbOf(off), on: true } }, now);
    expect(nativeSongReverb(back)).toEqual(nativeSongReverb(sent(true)));
    expect(songReverbSummary(back)).toBe('Plate');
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
