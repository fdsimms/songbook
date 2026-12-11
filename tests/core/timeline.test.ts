import { describe, expect, it } from 'vitest';
import {
  barBeat,
  clicksFor,
  formatTenths,
  formatTime,
  rulerStep,
  mixOf,
  moveClip,
  placeRecording,
  recordingDelay,
  scheduleOf,
  shouldMonitor,
  songLength,
  splitClip,
  trimEnd,
  trimStart,
} from '../../src/core/timeline';
import { newSong } from '../../src/core/song';
import type { Clip, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);

function take(id: string, duration: number): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}
function track(id: string, clips: Clip[], extra: Partial<Track> = {}): Track {
  return { id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra };
}
function clip(id: string, takeId: string, start: number, offset: number, length: number): Clip {
  return { id, takeId, start, offset, length };
}
function song(tracks: Track[], takes: Take[]): Song {
  return { ...newSong('T', NOW), tracks, takes };
}

describe('songLength and scheduleOf', () => {
  it('is where the last clip ends', () => {
    const s = song([track('a', [clip('1', 'x', 2, 0, 3)]), track('b', [clip('2', 'y', 0, 1, 7)])], [take('x', 5), take('y', 10)]);
    expect(songLength(s)).toBe(7);
    expect(scheduleOf(s)).toEqual([
      { trackId: 'a', file: 'audio/x.m4a', start: 2, offset: 0, length: 3 },
      { trackId: 'b', file: 'audio/y.m4a', start: 0, offset: 1, length: 7 },
    ]);
  });

  it('leaves out a clip whose take is gone', () => {
    const s = song([track('a', [clip('1', 'gone', 0, 0, 3)])], []);
    expect(scheduleOf(s)).toEqual([]);
  });
});

describe('mixOf', () => {
  it('silences muted tracks, and unsoloed ones while any is soloed', () => {
    const s = song([track('a', [], { volume: 0.5 }), track('b', [], { muted: true }), track('c', [], { solo: true, pan: -1 })], []);
    expect(mixOf(s)).toEqual([
      { trackId: 'a', gain: 0, pan: 0 },
      { trackId: 'b', gain: 0, pan: 0 },
      { trackId: 'c', gain: 1, pan: -1 },
    ]);
    const noSolo = song([track('a', [], { volume: 0.5 })], []);
    expect(mixOf(noSolo)[0].gain).toBe(0.5);
  });
});

describe('placing a recording', () => {
  const report = { inputLatency: 0.005, outputLatency: 0.01, output: 'bluetooth' as const };

  it('adds what iOS reports to the extra delay for that output', () => {
    const extra = { speaker: 0, wired: 0, bluetooth: 0.2, other: 0 };
    expect(recordingDelay(report, { extraDelay: extra })).toBeCloseTo(0.215);
    expect(recordingDelay({ ...report, output: 'speaker' }, { extraDelay: { ...extra, speaker: -1 } })).toBe(0);
  });

  it('moves the recording back by the delay and trims the count-in off the front', () => {
    // Playback began at 6 (a 4 s count-in before 10); the first sample arrived at 6.02.
    const placed = placeRecording({ firstSampleAt: 6.02, duration: 9, from: 10, delay: 0.1 });
    expect(placed!.start).toBeCloseTo(10);
    expect(placed!.offset).toBeCloseTo(4.08);
    expect(placed!.length).toBeCloseTo(4.92);
  });

  it('never starts before the song does', () => {
    const placed = placeRecording({ firstSampleAt: 0.01, duration: 5, from: 0, delay: 0.2 });
    expect(placed!.start).toBeCloseTo(0);
    expect(placed!.offset).toBeCloseTo(0.19);
  });

  it('is null when nothing is left after the count-in', () => {
    expect(placeRecording({ firstSampleAt: 6, duration: 3.99, from: 10, delay: 0 })).toBeNull();
  });
});

describe('editing clips', () => {
  const c = clip('c', 't', 4, 1, 3);
  const t = take('t', 6);

  it('moves, but not before 0', () => {
    expect(moveClip(c, 1.5).start).toBe(5.5);
    expect(moveClip(c, -10).start).toBe(0);
  });

  it('trims the front, keeping the audio where it was', () => {
    expect(trimStart(c, 0.5)).toEqual({ ...c, start: 4.5, offset: 1.5, length: 2.5 });
    // Pulling the front back stops at the start of the take.
    expect(trimStart(c, -5)).toEqual({ ...c, start: 3, offset: 0, length: 4 });
    // And at the start of the song.
    expect(trimStart(clip('d', 't', 0.5, 2, 1), -5)).toEqual(clip('d', 't', 0, 1.5, 1.5));
    // And can't trim past its own end.
    expect(trimStart(c, 10).length).toBeCloseTo(0.05);
  });

  it('trims the end within the take', () => {
    expect(trimEnd(c, t, -1).length).toBe(2);
    expect(trimEnd(c, t, 10).length).toBe(5);
    expect(trimEnd(c, t, -10).length).toBe(0.05);
  });

  it('splits in two', () => {
    expect(splitClip(c, 5, 'c2')).toEqual([
      { ...c, length: 1 },
      { ...c, id: 'c2', start: 5, offset: 2, length: 2 },
    ]);
    expect(splitClip(c, 4, 'c2')).toBeNull();
    expect(splitClip(c, 8, 'c2')).toBeNull();
  });
});

describe('clicksFor', () => {
  it('counts in back from where recording starts, accenting each bar', () => {
    const { startAt, clicks } = clicksFor({ bpm: 120, beatsPerBar: 4, from: 4, until: 5, countInBars: 1, metronome: false });
    expect(startAt).toBe(2);
    expect(clicks).toEqual([
      { time: 2, accent: true },
      { time: 2.5, accent: false },
      { time: 3, accent: false },
      { time: 3.5, accent: false },
    ]);
  });

  it('follows the song bar grid once playing', () => {
    const { clicks } = clicksFor({ bpm: 60, beatsPerBar: 3, from: 2.5, until: 6, countInBars: 0, metronome: true });
    expect(clicks).toEqual([
      { time: 3, accent: true },
      { time: 4, accent: false },
      { time: 5, accent: false },
      { time: 6, accent: true },
    ]);
  });

  it('clicks on from when it is a beat', () => {
    const { clicks } = clicksFor({ bpm: 90, beatsPerBar: 4, from: 4 * (60 / 90), until: 3, countInBars: 0, metronome: true });
    expect(clicks[0].time).toBeCloseTo(4 * (60 / 90));
    expect(clicks[0].accent).toBe(true);
  });

  it('is silent without a tempo', () => {
    expect(clicksFor({ bpm: null, beatsPerBar: 4, from: 3, until: 10, countInBars: 2, metronome: true })).toEqual({ startAt: 3, clicks: [] });
  });
});

describe('formatting', () => {
  it('formats time', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(7.9)).toBe('0:07');
    expect(formatTime(222)).toBe('3:42');
    expect(formatTime(3725)).toBe('1:02:05');
  });
  it('gives bar and beat', () => {
    expect(barBeat(0, 120, 4)).toBe('1.1');
    expect(barBeat(2.5, 120, 4)).toBe('2.2');
    expect(barBeat(2.5, null, 4)).toBeNull();
  });
});

describe('formatTenths and rulerStep', () => {
  it('shows tenths', () => {
    expect(formatTenths(7.46)).toBe('0:07.4');
    expect(formatTenths(0)).toBe('0:00.0');
    expect(formatTenths(61.99)).toBe('1:01.9');
  });
  it('spaces ruler labels for the zoom', () => {
    expect(rulerStep(80)).toBe(1);
    expect(rulerStep(20)).toBe(5);
    expect(rulerStep(1)).toBe(60);
  });
});

describe('shouldMonitor', () => {
  it('sends the microphone only to wired headphones', () => {
    expect(shouldMonitor(true, 'wired')).toBe(true);
    expect(shouldMonitor(true, 'speaker')).toBe(false);
    expect(shouldMonitor(true, 'bluetooth')).toBe(false);
    expect(shouldMonitor(false, 'wired')).toBe(false);
  });
});
