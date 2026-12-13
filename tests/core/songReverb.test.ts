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

  it('says what it is on Layers, or that nothing is sent to it', () => {
    expect(songReverbSummary(withTracks([0.2]))).toBe('Hall');
    expect(songReverbSummary({ ...withTracks([0.2]), songReverb: reverbSpaceOf('plate') })).toBe('Plate');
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
