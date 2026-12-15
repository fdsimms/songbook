import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SONG_ECHO,
  echoLowPass,
  echoSendOf,
  nativeSongEcho,
  parseEchoSend,
  parseSongEcho,
  songEchoHeard,
  songEchoLevelOf,
  songEchoOf,
  songEchoWithLevel,
  songEchoUsed,
} from '../../src/core/songEcho';
import { nativeSongReverb } from '../../src/core/songReverb';
import { mixOf } from '../../src/core/timeline';
import { editSong, parseSong } from '../../src/core/song';
import { mixChanged, saveMixVersion, switchMixVersion } from '../../src/core/mixVersions';
import type { Song, Track } from '../../src/core/types';

const now = new Date(2026, 11, 13, 12);
const track = (over: Partial<Track> = {}): Track => ({ id: 'g', name: 'Guitar', volume: 1, pan: 0, muted: false, solo: false, clips: [], ...over });
const song = (tracks: Track[], over: Partial<Song> = {}): Song =>
  ({
    id: 's',
    title: 'Porch Light',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    bpm: 120,
    beatsPerBar: 4,
    takes: [],
    tracks,
    sections: [],
    lyrics: [],
    ...over,
  }) as unknown as Song;

describe('the song echo', () => {
  it('starts as dotted eighths', () => {
    expect(songEchoOf({})).toEqual(DEFAULT_SONG_ECHO);
  });
  it('reads from a song file, putting back what is missing or out of range', () => {
    expect(parseSongEcho(undefined)).toBeUndefined();
    expect(parseSongEcho({ beats: 0.5, repeats: 3, tone: 'x' })).toEqual({ on: true, beats: 0.5, repeats: 1, tone: DEFAULT_SONG_ECHO.tone });
    expect(parseSongEcho({ beats: 0.3 })!.beats).toBe(DEFAULT_SONG_ECHO.beats);
  });
  it("keeps a track's send only when it's above 0", () => {
    expect(parseEchoSend(0)).toEqual({});
    expect(parseEchoSend(2)).toEqual({ songEchoSend: 1 });
    expect(echoSendOf({})).toBe(0);
  });
  it('is heard only when a track sends to it', () => {
    expect(songEchoUsed(song([track()]))).toBe(false);
    expect(songEchoUsed(song([track({ songEchoSend: 0.2 })]))).toBe(true);
  });
  it('goes from a dark tone to a bright one', () => {
    expect(echoLowPass(0)).toBe(2000);
    expect(echoLowPass(0.5)).toBe(6000);
    expect(echoLowPass(1)).toBe(18000);
    expect(echoLowPass(4)).toBe(18000);
  });
  it('hands the engine its time in seconds at the song tempo, beside the song reverb', () => {
    const s = song([track({ songEchoSend: 0.4 })], { songEcho: { on: true, beats: 1, repeats: 0, tone: 0 } });
    expect(nativeSongEcho(s)).toEqual({ echoOn: true, echoTime: 0.5, echoFeedback: 0, echoLowPass: 2000, echoLevel: 1 });
    expect(nativeSongReverb(s)).toMatchObject({ echoOn: true, echoTime: 0.5 });
    expect(nativeSongEcho(song([track()])).echoOn).toBe(false);
  });
  it("sends each track's echo send to the engine", () => {
    const [entry] = mixOf(song([track({ songEchoSend: 0.4 })]), {});
    expect(entry.echoSend).toBe(0.4);
    expect(entry.echoSendLine).toEqual([]);
  });
  it('keeps through a song file and a mix version', () => {
    const s = song([track({ songEchoSend: 0.4 })], { songEcho: { on: true, beats: 0.5, repeats: 0.6, tone: 0.2 } });
    const read = parseSong(JSON.stringify(s));
    expect(read.songEcho).toEqual({ on: true, beats: 0.5, repeats: 0.6, tone: 0.2 });
    expect(read.tracks[0].songEchoSend).toBe(0.4);
    const saved = saveMixVersion(s, 'Echoes', now);
    const changed: Song = { ...saved, songEcho: { on: true, beats: 1, repeats: 0.6, tone: 0.2 } };
    expect(mixChanged(changed, saved.mixVersions![0])).toBe(true);
    expect(switchMixVersion(changed, saved.mixVersions![0].id, now).songEcho).toEqual({ on: true, beats: 0.5, repeats: 0.6, tone: 0.2 });
  });
});

describe('the song echo turned off', () => {
  const sent = (on: boolean) => song([track({ songEchoSend: 0.4 })], { songEcho: { on, beats: 0.5, repeats: 0.6, tone: 0.2 } });

  it('is silent in the mix', () => {
    expect(songEchoHeard(sent(false))).toBe(false);
    expect(nativeSongEcho(sent(false)).echoOn).toBe(false);
    expect(nativeSongReverb(sent(false)).echoOn).toBe(false);
  });

  it('keeps its time, repeats, tone and every send, and turned back on sounds as it did', () => {
    const off = editSong(sent(true), { songEcho: { ...songEchoOf(sent(true)), on: false } }, now);
    expect(off.songEcho).toEqual({ on: false, beats: 0.5, repeats: 0.6, tone: 0.2 });
    expect(echoSendOf(off.tracks[0])).toBe(0.4);
    expect(parseSong(JSON.stringify(off)).songEcho).toEqual(off.songEcho);
    const back = editSong(off, { songEcho: { ...songEchoOf(off), on: true } }, now);
    expect(nativeSongEcho(back)).toEqual(nativeSongEcho(sent(true)));
  });

  it('is on when the song file was saved before it could be turned off', () => {
    expect(parseSongEcho({ beats: 0.5, repeats: 0.6, tone: 0.2 })!.on).toBe(true);
    expect(parseSongEcho({ on: 0 })!.on).toBe(true);
    expect(parseSongEcho({ on: false })!.on).toBe(false);
    expect(songEchoOf({}).on).toBe(true);
  });
});

describe("the song echo's volume", () => {
  it('is 0 dB until turned down, and a file without one reads as before', () => {
    expect(songEchoLevelOf({})).toBe(1);
    expect(parseSongEcho({ beats: 1, repeats: 0.2, tone: 0.5 })).toEqual({ on: true, beats: 1, repeats: 0.2, tone: 0.5 });
    expect(parseSongEcho({ beats: 1, repeats: 0.2, tone: 0.5, level: 0.5 })).toEqual({ on: true, beats: 1, repeats: 0.2, tone: 0.5, level: 0.5 });
    // Past 0 dB, or not a number: 0 dB, left out.
    expect(parseSongEcho({ beats: 1, repeats: 0.2, tone: 0.5, level: 3 })).toEqual({ on: true, beats: 1, repeats: 0.2, tone: 0.5 });
    expect(parseSongEcho({ beats: 1, repeats: 0.2, tone: 0.5, level: 'loud' })).toEqual({ on: true, beats: 1, repeats: 0.2, tone: 0.5 });
    expect(parseSongEcho({ beats: 1, repeats: 0.2, tone: 0.5, level: -1 })).toEqual({ on: true, beats: 1, repeats: 0.2, tone: 0.5, level: 0 });
  });
  it('is set without touching the rest, and 0 dB leaves it out', () => {
    const s = song([track({ songEchoSend: 0.4 })], { songEcho: { on: true, beats: 1, repeats: 0.2, tone: 0.5 } });
    const down = songEchoWithLevel(s, 0.25);
    expect(down).toEqual({ on: true, beats: 1, repeats: 0.2, tone: 0.5, level: 0.25 });
    expect(songEchoWithLevel({ songEcho: down }, 1)).toEqual({ on: true, beats: 1, repeats: 0.2, tone: 0.5 });
    expect(songEchoWithLevel({}, 0.5)).toEqual({ ...DEFAULT_SONG_ECHO, level: 0.5 });
  });
  it('goes to the engine', () => {
    const s = song([track({ songEchoSend: 0.4 })], { songEcho: { on: true, beats: 1, repeats: 0, tone: 0, level: 0.5 } });
    expect(nativeSongEcho(s).echoLevel).toBe(0.5);
    expect(nativeSongReverb(s)).toMatchObject({ echoLevel: 0.5, level: 1 });
  });
});
