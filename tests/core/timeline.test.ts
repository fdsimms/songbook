import { describe, expect, it } from 'vitest';
import { clickGridOf, snapGridOf } from '../../src/core/grid';
import {
  pinchedPps,
  scrollToKeep,
  gridLines,
  gridEvery,
  barBeatLabel,
  snapBy,
  snapMove,
  playheadAt,
  stepPlayhead,
  meterTempo,
  barBeat,
  clicksFor,
  clipDbOf,
  clipGain,
  MOST_CLIP_STAGE_DB,
  mostClipDb,
  setClipDb,
  fadesOf,
  practiceClicks,
  setFade,
  slipClip,
  tapTempo,
  formatMillis,
  formatTenths,
  formatTime,
  rulerStep,
  mixLength,
  mixOf,
  moveClip,
  placeRecording,
  playbackEnd,
  recordingDelay,
  scheduleOf,
  shouldMonitor,
  songLength,
  splitClip,
  trimEnd,
  trimStart,
  typedTempo,
  tempoText,
  tempoLabel,
  tempoRangeText,
  TEMPO_RANGE,
  storedTempo,
  feltTempo,
} from '../../src/core/timeline';
import { DEFAULT_EFFECTS, reverbSpaceOf } from '../../src/core/effects';
import { newSong, newTrack } from '../../src/core/song';
import { fromDb } from '../../src/core/loudness';
import type { Clip, Song, Take, Track } from '../../src/core/types';

// 120 BPM in 4/4: a beat is half a second.
const beats = snapGridOf({ bpm: 120, beatsPerBar: 4 }, 'beat');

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
      { trackId: 'a', file: 'audio/x.m4a', start: 2, offset: 0, length: 3, fadeIn: 0, fadeOut: 0 },
      { trackId: 'b', file: 'audio/y.m4a', start: 0, offset: 1, length: 7, fadeIn: 0, fadeOut: 0 },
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
    expect(mixOf(s, {}).map(({ trackId, gain, pan }) => ({ trackId, gain, pan }))).toEqual([
      { trackId: 'a', gain: 0, pan: 0 },
      { trackId: 'b', gain: 0, pan: 0 },
      { trackId: 'c', gain: 1, pan: -1 },
    ]);
    const noSolo = song([track('a', [], { volume: 0.5 })], []);
    expect(mixOf(noSolo, {})[0].gain).toBe(0.5);
  });

  it('hands over each track\'s effects, all off for a track with none', () => {
    const fx = { ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.5, ...reverbSpaceOf('hall') } };
    const s = song([track('a', [], { effects: fx }), track('b', [])], []);
    expect(mixOf(s, {})[0]).toMatchObject({ reverbOn: true, reverbDecay: 2.4, echoOn: false });
    expect(mixOf(s, {})[1]).toMatchObject({ reverbOn: false, echoOn: false, eqOn: false, compOn: false });
  });

  it("hands over how much of each track goes to the song reverb", () => {
    const s = song([track('a', [], { songReverbSend: 0.3 }), track('b', [])], []);
    expect(mixOf(s, {}).map((m) => m.send)).toEqual([0.3, 0]);
  });

  it("hands over a track's volume line when it's on, and none when it's off", () => {
    const points = [{ at: 2, db: 0 }, { at: 6, db: -12 }];
    const s = song([track('a', [], { volume: 2, volumeLine: { on: true, points } }), track('b', [], { volumeLine: { on: false, points } })], []);
    expect(mixOf(s, {})[0]).toMatchObject({ gain: 2, volumeLine: [2, 0, 6, -12] });
    expect(mixOf(s, {})[1].volumeLine).toEqual([]);
  });
});

describe('mixLength', () => {
  it('runs on past the last clip for as long as an audible track\'s reverb rings', () => {
    const fx = { ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.5, ...reverbSpaceOf('hall') } };
    const wet = song([track('a', [clip('1', 'x', 0, 0, 5)], { effects: fx })], [take('x', 5)]);
    expect(mixLength(wet)).toBeCloseTo(7.42);
    // Nothing heard: nothing to mix.
    expect(mixLength({ ...wet, tracks: [{ ...wet.tracks[0], muted: true }] })).toBe(0);
  });

  it("ends with the last clip that's heard, not a muted or unsoloed track's", () => {
    const s = song([track('a', [clip('1', 'x', 0, 0, 5)]), track('b', [clip('2', 'x', 0, 0, 5), clip('3', 'x', 30, 0, 5)], { muted: true })], [take('x', 5)]);
    expect(songLength(s)).toBe(35);
    expect(mixLength(s)).toBe(5);
    const soloed = { ...s, tracks: [{ ...s.tracks[0], solo: true }, { ...s.tracks[1], muted: false }] };
    expect(mixLength(soloed)).toBe(5);
    expect(mixLength({ ...s, tracks: [s.tracks[0], { ...s.tracks[1], muted: false }] })).toBe(35);
  });

  it('counts a tail only from the track it belongs to', () => {
    const fx = { ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.5, ...reverbSpaceOf('room') } };
    const s = song([track('a', [clip('1', 'x', 0, 0, 2)], { effects: fx }), track('b', [clip('2', 'x', 0, 0, 5)])], [take('x', 5)]);
    expect(mixLength(s)).toBe(5);
  });
});

describe('playbackEnd', () => {
  it('plays an ending out as Share mix does, and a song with nothing ringing to its last clip', () => {
    const fx = { ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.5, ...reverbSpaceOf('hall') } };
    const wet = song([track('a', [clip('1', 'x', 0, 0, 5)], { effects: fx }), track('b', [clip('2', 'x', 0, 0, 5)])], [take('x', 5)]);
    expect(playbackEnd(wet)).toBe(mixLength(wet));
    expect(playbackEnd({ ...wet, tracks: [wet.tracks[1]] })).toBe(5);
  });

  it('goes on to the last clip of a muted track, where the timeline ends', () => {
    const s = song([track('a', [clip('1', 'x', 0, 0, 5)]), track('b', [clip('2', 'x', 30, 0, 5)], { muted: true })], [take('x', 5)]);
    expect(playbackEnd(s)).toBe(35);
  });
});

describe('placing a recording', () => {
  const report = { inputLatency: 0.005, outputLatency: 0.01, output: 'bluetooth' as const };

  it('adds what iOS reports to the extra delay for that output', () => {
    const extra = { speaker: 0, wired: 0, usb: 0, bluetooth: 0.2, airplay: 0, other: 0 };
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

describe('a clip\'s own volume', () => {
  const c = clip('c', 't', 4, 1, 3);

  it('is as recorded until set', () => {
    expect(clipDbOf(c)).toBe(0);
    expect(clipGain(c, undefined)).toBe(1);
  });

  it('steps to a tenth of a dB, within a track volume\'s range', () => {
    expect(setClipDb(c, 3)).toEqual({ ...c, db: 3 });
    expect(setClipDb(c, -2.34)).toEqual({ ...c, db: -2.3 });
    expect(setClipDb(c, 40).db).toBe(12);
    expect(setClipDb(c, -100).db).toBe(-60);
    expect(clipGain({ db: 6 }, undefined)).toBeCloseTo(1.995, 3);
    expect(clipDbOf({ db: Number.NaN })).toBe(0);
  });

  it("adds its take's own level, the boost a recording got, up to what the gain stage plays", () => {
    expect(clipGain(c, { db: 12 })).toBeCloseTo(fromDb(12), 6);
    expect(clipGain({ db: -3 }, { db: 9 })).toBeCloseTo(fromDb(6), 6);
    expect(clipGain({ db: 12 }, { db: 20 })).toBeCloseTo(fromDb(MOST_CLIP_STAGE_DB), 6);
    expect(clipGain(c, { db: Number.NaN })).toBe(1);
    expect(mostClipDb(undefined)).toBe(12);
    expect(mostClipDb({ db: 18 })).toBe(6);
  });

  it('plays every clip of a turned-up take louder, as scheduled for the engine', () => {
    const song = { ...newSong('S', new Date(2026, 11, 1)) };
    song.takes = [{ id: 'k', file: 'audio/k.m4a', name: 'Take 1', duration: 10, recordedAt: '', starred: false, note: '', db: 6 }];
    song.tracks = [{ ...newTrack('Track 1', new Date(2026, 11, 1)), clips: [{ id: 'c', takeId: 'k', start: 0, offset: 0, length: 5 }] }];
    expect(scheduleOf(song)[0].gain).toBeCloseTo(fromDb(6), 6);
  });

  it('leaves the field off at 0 dB, so the clip reads back as it was', () => {
    expect(setClipDb({ ...c, db: 3 }, 0)).toEqual(c);
    expect('db' in setClipDb({ ...c, db: 3 }, 0.02)).toBe(false);
  });

  it('is in the schedule as a gain, only when it isn\'t 1', () => {
    const s = song([track('a', [{ ...clip('1', 'x', 0, 0, 3), db: -6 }, clip('2', 'x', 3, 0, 3)])], [take('x', 5)]);
    const [turned, plain] = scheduleOf(s);
    expect(turned.gain).toBeCloseTo(0.501, 3);
    expect('gain' in plain).toBe(false);
  });

  it('goes with both parts of a split, and with moves and trims', () => {
    const loud = { ...c, db: 4 };
    const [a, b] = splitClip(loud, 5, 'c2')!;
    expect(a.db).toBe(4);
    expect(b.db).toBe(4);
    expect(moveClip(loud, 1).db).toBe(4);
    expect(trimStart(loud, 0.5).db).toBe(4);
    expect(trimEnd(loud, take('t', 6), -1).db).toBe(4);
  });
});

describe('clicksFor', () => {
  it('counts in back from where recording starts, accenting each bar', () => {
    const { startAt, clicks } = clicksFor({ grid: clickGridOf({ bpm: 120, beatsPerBar: 4 }), from: 4, until: 5, countInBars: 1, metronome: false });
    expect(startAt).toBe(2);
    expect(clicks).toEqual([
      { time: 2, accent: true },
      { time: 2.5, accent: false },
      { time: 3, accent: false },
      { time: 3.5, accent: false },
    ]);
  });

  it('follows the song bar grid once playing', () => {
    const { clicks } = clicksFor({ grid: clickGridOf({ bpm: 60, beatsPerBar: 3 }), from: 2.5, until: 6, countInBars: 0, metronome: true });
    expect(clicks).toEqual([
      { time: 3, accent: true },
      { time: 4, accent: false },
      { time: 5, accent: false },
      { time: 6, accent: true },
    ]);
  });

  it('clicks on from when it is a beat', () => {
    const { clicks } = clicksFor({ grid: clickGridOf({ bpm: 90, beatsPerBar: 4 }), from: 4 * (60 / 90), until: 3, countInBars: 0, metronome: true });
    expect(clicks[0].time).toBeCloseTo(4 * (60 / 90));
    expect(clicks[0].accent).toBe(true);
  });

  it('is silent without a tempo', () => {
    expect(clicksFor({ grid: clickGridOf({ bpm: null, beatsPerBar: 4 }), from: 3, until: 10, countInBars: 2, metronome: true })).toEqual({ startAt: 3, clicks: [] });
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
    expect(barBeat(0, { bpm: 120, beatsPerBar: 4 })).toBe('1.1');
    expect(barBeat(2.5, { bpm: 120, beatsPerBar: 4 })).toBe('2.2');
    expect(barBeat(2.5, { bpm: null, beatsPerBar: 4 })).toBeNull();
  });
});

describe('formatTenths and rulerStep', () => {
  it('shows tenths', () => {
    expect(formatTenths(7.46)).toBe('0:07.4');
    expect(formatTenths(0)).toBe('0:00.0');
    expect(formatTenths(61.99)).toBe('1:01.9');
    expect([7.4124, 0, 59.9996, 3725.05].map(formatMillis)).toEqual(['0:07.412', '0:00.000', '1:00.000', '1:02:05.050']);
  });
  it('spaces ruler labels for the zoom', () => {
    expect(rulerStep(80)).toBe(1);
    expect(rulerStep(20)).toBe(5);
    expect(rulerStep(1)).toBe(60);
  });
});

describe('shouldMonitor', () => {
  it('sends the microphone only to wired headphones or a USB audio interface', () => {
    expect(shouldMonitor(true, 'wired')).toBe(true);
    expect(shouldMonitor(true, 'usb')).toBe(true);
    expect(shouldMonitor(false, 'usb')).toBe(false);
    expect(shouldMonitor(true, 'speaker')).toBe(false);
    expect(shouldMonitor(true, 'bluetooth')).toBe(false);
    expect(shouldMonitor(false, 'wired')).toBe(false);
  });
});

describe('fades', () => {
  const c = (extra: Partial<Clip> = {}): Clip => ({ id: 'c', takeId: 't', start: 0, offset: 1, length: 4, ...extra });

  it('sets a fade within what the clip has room for, leaving the other alone', () => {
    expect(setFade(c(), 'in', 0.5)).toMatchObject({ fadeIn: 0.5 });
    expect(setFade(c({ fadeOut: 3 }), 'in', 2)).toMatchObject({ fadeIn: 1, fadeOut: 3 });
    expect(setFade(c(), 'out', -1).fadeOut).toBeUndefined();
  });

  it('leaves a fade of none off the clip, so an unfaded clip stays as it was', () => {
    expect(setFade(c({ fadeIn: 1 }), 'in', 0)).toEqual(c());
  });

  it('shortens fades a trim leaves no room for, the fade in keeping its share first', () => {
    const t = { id: 't', file: 'a', name: 't', duration: 10, recordedAt: '', starred: false, note: '' };
    expect(fadesOf(trimEnd(c({ fadeIn: 2, fadeOut: 2 }), t, -1))).toEqual({ fadeIn: 2, fadeOut: 1 });
    expect(fadesOf(trimStart(c({ fadeIn: 3, fadeOut: 1 }), 2))).toEqual({ fadeIn: 2, fadeOut: 0 });
  });

  it('gives a split clip\'s fade in to the first part and its fade out to the second', () => {
    const [a, b] = splitClip(c({ fadeIn: 1, fadeOut: 1.5 }), 2, 'd')!;
    expect(fadesOf(a)).toEqual({ fadeIn: 1, fadeOut: 0 });
    expect(fadesOf(b)).toEqual({ fadeIn: 0, fadeOut: 1.5 });
  });

  it('hands the engine every clip\'s fades', () => {
    const song = { ...newSong('S', NOW), takes: [take('a', 10)], tracks: [track('t', [{ ...clip('c', 'a', 0, 0, 4), fadeIn: 1 }])] };
    expect(scheduleOf(song)[0]).toMatchObject({ fadeIn: 1, fadeOut: 0 });
  });
});

describe('tapTempo', () => {
  it('needs three taps, then averages the gaps', () => {
    expect(tapTempo([0, 0.5])).toBeNull();
    expect(tapTempo([0, 0.5, 1])).toBe(120);
    expect(tapTempo([0, 0.6, 1.25, 1.9])).toBe(95);
  });

  it('starts again after a pause, and keeps to the latest taps', () => {
    expect(tapTempo([0, 1, 2, 10, 10.5, 11])).toBe(120);
    expect(tapTempo([0, 0.5, 1, 1.5, 2, 2.6, 3.2, 3.8, 4.4, 5, 5.6], 4)).toBe(100);
  });

  it('leaves out a tempo Tempo would refuse', () => {
    expect(tapTempo([0, 0.1, 0.2])).toBeNull();
  });
});

describe('practiceClicks', () => {
  it('clicks every beat from the top, the first of each bar accented', () => {
    const clicks = practiceClicks(clickGridOf({ bpm: 120, beatsPerBar: 3 }), 0.05);
    expect(clicks.slice(0, 4)).toEqual([
      { time: 0, accent: true },
      { time: 0.5, accent: false },
      { time: 1, accent: false },
      { time: 1.5, accent: true },
    ]);
    expect(clicks).toHaveLength(7);
    expect(practiceClicks(clickGridOf({ bpm: null, beatsPerBar: 4 }))).toEqual([]);
  });
});


describe('the count-in on the beat grid', () => {
  // 120 BPM: a beat is 0.5 s.
  it('counts in to the next beat when recording starts between beats', () => {
    const { startAt, clicks } = clicksFor({ grid: clickGridOf({ bpm: 120, beatsPerBar: 4 }), from: 10.2, until: 11, countInBars: 1, metronome: true });
    expect(clicks.slice(0, 4).map((c) => c.time)).toEqual([8.5, 9, 9.5, 10]);
    // The next click is the metronome's, one beat after the last count-in click.
    expect(clicks[4].time).toBeCloseTo(10.5);
    expect(startAt).toBeCloseTo(8.5);
  });

  it('accents where the song has its bars', () => {
    // From the 2nd beat of bar 6 (10.5 s): of the four clicks before it, only 10 s starts a bar.
    const { clicks } = clicksFor({ grid: clickGridOf({ bpm: 120, beatsPerBar: 4 }), from: 10.5, until: 10.5, countInBars: 1, metronome: false });
    expect(clicks).toEqual([
      { time: 8.5, accent: false },
      { time: 9, accent: false },
      { time: 9.5, accent: false },
      { time: 10, accent: true },
    ]);
  });

  it('is unchanged from the start of a bar, and starts at `from` with no count-in', () => {
    expect(clicksFor({ grid: clickGridOf({ bpm: 120, beatsPerBar: 4 }), from: 0, until: 0, countInBars: 1, metronome: false }).clicks).toEqual([
      { time: -2, accent: true },
      { time: -1.5, accent: false },
      { time: -1, accent: false },
      { time: -0.5, accent: false },
    ]);
    expect(clicksFor({ grid: clickGridOf({ bpm: 120, beatsPerBar: 4 }), from: 10.2, until: 11, countInBars: 0, metronome: false }).startAt).toBe(10.2);
  });
});

describe('slipClip', () => {
  const c: Clip = { id: 'c', takeId: 't', start: 3, offset: 2, length: 4, fadeIn: 1 };

  it('slides the recording inside the clip, whose edges and fades stay', () => {
    expect(slipClip(c, { duration: 10 }, 0.5)).toEqual({ ...c, offset: 1.5 });
    expect(slipClip(c, { duration: 10 }, -0.5)).toEqual({ ...c, offset: 2.5 });
  });

  it('stops where the recording does at either end', () => {
    expect(slipClip(c, { duration: 10 }, 9).offset).toBe(0);
    expect(slipClip(c, { duration: 10 }, -9).offset).toBe(6);
    // A clip as long as its recording has nowhere to slide to.
    expect(slipClip({ ...c, offset: 0, length: 10 }, { duration: 10 }, -3).offset).toBe(0);
  });
});

describe('trimming a very short clip', () => {
  it('never moves it before the song or the take', () => {
    const clip = { id: 'c', takeId: 't', start: 0, offset: 0, length: 0.02 };
    const trimmed = trimStart(clip, 0.1);
    expect(trimmed.start).toBeGreaterThanOrEqual(0);
    expect(trimmed.offset).toBeGreaterThanOrEqual(0);
  });
});

describe('snapMove', () => {
  const beats = { step: 0.5, origin: 0 };

  it('moves by whole steps, so a clip a little off the beat still is where it lands', () => {
    expect(snapMove(1.93, 0.6, beats)).toBeCloseTo(0.5);
    expect(snapMove(1.93, 1.1, beats)).toBeCloseTo(1);
    expect(snapMove(1.93, 0.2, beats)).toBeCloseTo(0);
  });

  it('stops at the start of the song', () => {
    expect(snapMove(0.3, -0.45, beats)).toBeCloseTo(-0.3);
    expect(snapMove(0, -2, beats)).toBeCloseTo(0);
  });

  it('is the drag as it was without a grid', () => {
    expect(snapMove(1, 0.33, null)).toBe(0.33);
  });
});

describe('snapBy', () => {
  it('moves a drag on to the nearest beat', () => {
    // 120 bpm: a beat is half a second.
    expect(snapBy(1, 0.2, beats)).toBeCloseTo(0.0);
    expect(snapBy(1, 0.3, beats)).toBeCloseTo(0.5);
    expect(snapBy(1.1, 0.5, beats)).toBeCloseTo(0.4);
  });
  it('leaves the drag alone without a tempo, and never goes before 0', () => {
    expect(snapBy(1, 0.33, null)).toBe(0.33);
    expect(snapBy(1, 0.33, null)).toBe(0.33);
    expect(snapBy(0.5, -2, beats)).toBeCloseTo(-0.5);
  });
});

describe('playheadAt', () => {
  it('lands on the nearest beat while snapping, and exactly where it was put otherwise', () => {
    // 120 bpm: a beat is half a second.
    expect(playheadAt(1.2, beats)).toBeCloseTo(1.0);
    expect(playheadAt(1.3, beats)).toBeCloseTo(1.5);
    expect(playheadAt(1.3, null)).toBe(1.3);
  });
  it('has no grid without a tempo, and never goes before 0', () => {
    expect(playheadAt(1.3, null)).toBe(1.3);
    expect(playheadAt(-2, beats)).toBe(0);
    expect(playheadAt(-2, null)).toBe(0);
  });
});

describe('stepPlayhead', () => {
  it('goes to the next or previous beat line', () => {
    expect(stepPlayhead(1.2, { bpm: 120, beatsPerBar: 4 }, 1, 'beat')).toBeCloseTo(1.5);
    expect(stepPlayhead(1.2, { bpm: 120, beatsPerBar: 4 }, -1, 'beat')).toBeCloseTo(1.0);
  });
  it('moves a whole beat from a line, so repeated steps never stick or skip', () => {
    expect(stepPlayhead(1.5, { bpm: 120, beatsPerBar: 4 }, 1, 'beat')).toBeCloseTo(2.0);
    expect(stepPlayhead(1.5, { bpm: 120, beatsPerBar: 4 }, -1, 'beat')).toBeCloseTo(1.0);
    // A line the tempo can't write exactly still counts as being on it.
    const third = 60 / 130;
    expect(stepPlayhead(third * 3, { bpm: 130, beatsPerBar: 4 }, 1, 'beat')).toBeCloseTo(third * 4);
    expect(stepPlayhead(third * 3, { bpm: 130, beatsPerBar: 4 }, -1, 'beat')).toBeCloseTo(third * 2);
  });
  it('steps by bars in the song\'s own bar length', () => {
    // 120 bpm in 3/4: a bar is 1.5 seconds.
    expect(stepPlayhead(0, { bpm: 120, beatsPerBar: 3 }, 1, 'bar')).toBeCloseTo(1.5);
    expect(stepPlayhead(2, { bpm: 120, beatsPerBar: 3 }, 1, 'bar')).toBeCloseTo(3.0);
    expect(stepPlayhead(2, { bpm: 120, beatsPerBar: 3 }, -1, 'bar')).toBeCloseTo(1.5);
    expect(stepPlayhead(1.5, { bpm: 120, beatsPerBar: 3 }, -1, 'bar')).toBeCloseTo(0);
  });
  it('stops at the start, and stays put without a tempo', () => {
    expect(stepPlayhead(0, { bpm: 120, beatsPerBar: 4 }, -1, 'beat')).toBe(0);
    expect(stepPlayhead(0.2, { bpm: 120, beatsPerBar: 4 }, -1, 'bar')).toBe(0);
    expect(stepPlayhead(3.3, { bpm: null, beatsPerBar: 4 }, 1, 'beat')).toBe(3.3);
  });
});

describe('gridLines', () => {
  it('has none without a tempo', () => {
    expect(gridLines(24, { bpm: null, beatsPerBar: 4 }, 600)).toEqual([]);
  });
  it('draws every beat when there is room, with bars numbered from 1', () => {
    const lines = gridLines(48, { bpm: 120, beatsPerBar: 4 }, 400);
    expect(lines[0]).toEqual({ at: 0, bar: true, number: 1 });
    expect(lines[1]).toEqual({ at: 0.5, bar: false });
    expect(lines[4]).toEqual({ at: 2, bar: true, number: 2 });
  });
  it('draws only bars when beats are too close, thinning them out as the view shrinks', () => {
    const bars = gridLines(10, { bpm: 120, beatsPerBar: 4 }, 400); // a beat is 5px
    expect(bars.every((l) => l.bar)).toBe(true);
    expect(bars[1].at).toBe(4); // a bar is 20px, so every second bar
    const sparse = gridLines(2, { bpm: 120, beatsPerBar: 4 }, 400); // a bar is 4px
    expect(sparse[1].number).toBeGreaterThan(2);
    for (let i = 1; i < sparse.length; i++) expect((sparse[i].at - sparse[i - 1].at) * 2).toBeGreaterThanOrEqual(28);
  });
});

describe('gridEvery', () => {
  it('is a beat while beats have room, and the bars gridLines draws once they do not', () => {
    expect(gridEvery(48, 120, 4)).toBe(1);
    expect(gridEvery(10, 120, 4)).toBe(8); // a bar is 20px, so every second bar
    const lines = gridLines(10, { bpm: 120, beatsPerBar: 4 }, 400);
    expect(lines[1].at - lines[0].at).toBe((gridEvery(10, 120, 4) * 60) / 120);
  });
});

describe('barBeatLabel', () => {
  it('names the bar and beat with a tempo, and the time without one', () => {
    expect(barBeatLabel(2.5, { bpm: 120, beatsPerBar: 4 })).toBe('Bar 2, beat 2');
    expect(barBeatLabel(7.3, { bpm: null, beatsPerBar: 4 })).toBe(formatTenths(7.3));
  });

  it('counts a start a hair before a beat as that beat', () => {
    expect(barBeatLabel(5.2, { bpm: 92, beatsPerBar: 4 })).toBe('Bar 3, beat 1');
    expect(barBeatLabel(5.1, { bpm: 92, beatsPerBar: 4 })).toBe('Bar 2, beat 4');
    expect(barBeatLabel(0, { bpm: 92, beatsPerBar: 4 })).toBe('Bar 1, beat 1');
  });
});

describe('pinch zoom', () => {
  it('scales with how far the fingers have moved, held to the limits', () => {
    expect(pinchedPps(24, 100, 200, 4, 200)).toBe(48);
    expect(pinchedPps(24, 100, 50, 4, 200)).toBe(12);
    expect(pinchedPps(24, 100, 1000, 4, 200)).toBe(200);
    expect(pinchedPps(24, 100, 1, 4, 200)).toBe(4);
  });
  it('stays put when a distance is missing', () => {
    expect(pinchedPps(24, 0, 100, 4, 200)).toBe(24);
    expect(pinchedPps(24, 100, 0, 4, 200)).toBe(24);
  });
  it('scrolls to keep the moment under the fingers where it was', () => {
    // 10 s under a point 100 px in: at 50 px a second that's 500 px along, so scroll 400.
    expect(scrollToKeep(10, 100, 50)).toBe(400);
    expect(scrollToKeep(1, 300, 20)).toBe(0);
  });
});

describe('bar 1 after the start (a pickup)', () => {
  // 120 BPM in 4/4, bar 1 at 0.75 s: bars start at 0.75, 2.75, 4.75...; the beat before bar 1 is at 0.25.
  const song = { bpm: 120, beatsPerBar: 4, barOne: 0.75 };

  it('numbers bars from bar 1, with the time before it as bar 0', () => {
    expect(barBeat(0.75, song)).toBe('1.1');
    expect(barBeat(3.3, song)).toBe('2.2');
    expect(barBeat(0.3, song)).toBe('0.4');
    expect(barBeatLabel(2.75, song)).toBe('Bar 2, beat 1');
  });

  it('draws the lines on bar 1, from the song start', () => {
    const lines = gridLines(48, song, 200);
    expect(lines[0]).toEqual({ at: 0.25, bar: false });
    expect(lines[1]).toEqual({ at: 0.75, bar: true, number: 1 });
    expect(lines.find((l) => l.bar && l.number === 2)?.at).toBe(2.75);
    // Bars only: the first is bar 1, not a line at 0.
    expect(gridLines(10, song, 400)[0]).toEqual({ at: 0.75, bar: true, number: 1 });
  });

  it('clicks on the beats of bar 1, accenting its start', () => {
    const { clicks } = clicksFor({ grid: clickGridOf(song), from: 0, until: 3, countInBars: 0, metronome: true });
    expect(clicks.slice(0, 3)).toEqual([
      { time: 0.25, accent: false },
      { time: 0.75, accent: true },
      { time: 1.25, accent: false },
    ]);
    expect(clicks.find((c) => c.time === 2.75)?.accent).toBe(true);
  });

  it('counts in a whole bar before bar 1 from the start, even before the song starts', () => {
    const { startAt, clicks } = clicksFor({ grid: clickGridOf(song), from: 0.75, until: 0.75, countInBars: 1, metronome: false });
    expect(startAt).toBe(-1.25);
    expect(clicks[0]).toEqual({ time: -1.25, accent: true });
  });

  it('snaps and steps on the grid from bar 1', () => {
    const bars = snapGridOf(song, 'bar');
    expect(playheadAt(2.4, bars)).toBe(2.75);
    expect(snapBy(1, 1.5, bars)).toBeCloseTo(1.75);
    expect(stepPlayhead(1, song, 1, 'bar')).toBe(2.75);
    expect(stepPlayhead(1, song, -1, 'bar')).toBe(0.75);
    expect(stepPlayhead(0.5, song, -1, 'bar')).toBe(0);
    expect(stepPlayhead(0.3, song, 1, 'beat')).toBe(0.75);
  });
});

describe('snap values', () => {
  it('is a real note length in any meter', () => {
    const four = { bpm: 120, beatsPerBar: 4 };
    expect(snapGridOf(four, 'bar')?.step).toBe(2);
    expect(snapGridOf(four, 'beat')?.step).toBe(0.5);
    expect(snapGridOf(four, 'eighth')?.step).toBe(0.25);
    expect(snapGridOf(four, 'sixteenth')?.step).toBe(0.125);
    expect(snapGridOf(four, 'triplet')?.step).toBeCloseTo(1 / 6);
    // 6/8 at 180 eighths a minute: an eighth is a beat, a third of a second.
    const six = { bpm: 180, beatsPerBar: 6, beatUnit: 8 };
    expect(snapGridOf(six, 'beat')?.step).toBeCloseTo(1 / 3);
    expect(snapGridOf(six, 'eighth')?.step).toBeCloseTo(1 / 3);
    expect(snapGridOf(six, 'sixteenth')?.step).toBeCloseTo(1 / 6);
    expect(snapGridOf(six, 'bar')?.step).toBeCloseTo(2);
    expect(snapGridOf({ bpm: null, beatsPerBar: 4 }, 'beat')).toBeNull();
  });
});

describe('the dotted-quarter click in 6/8, 9/8 and 12/8', () => {
  const six = { bpm: 180, beatsPerBar: 6, beatUnit: 8 };

  it('clicks every eighth unless the song asks for dotted quarters', () => {
    const every = clicksFor({ grid: clickGridOf(six), from: 0, until: 1.9, countInBars: 0, metronome: true }).clicks;
    expect(every).toHaveLength(6);
    const dotted = clicksFor({ grid: clickGridOf({ ...six, dottedClick: true }), from: 0, until: 3.9, countInBars: 1, metronome: true });
    expect(dotted.clicks.map((c) => [Math.round(c.time * 100) / 100, c.accent, !!c.medium])).toEqual([
      [-2, true, false],
      [-1, false, true],
      [0, true, false],
      [1, false, true],
      [2, true, false],
      [3, false, true],
    ]);
  });

  it('starts on the next dotted quarter when playing from between them', () => {
    const { clicks } = clicksFor({ grid: clickGridOf({ ...six, dottedClick: true }), from: 0.4, until: 2, countInBars: 0, metronome: true });
    expect(clicks.map((c) => Math.round(c.time * 100) / 100)).toEqual([1, 2]);
  });

  it('has no effect outside a compound meter', () => {
    expect(clickGridOf({ bpm: 120, beatsPerBar: 4, dottedClick: true }).every).toBe(1);
    expect(clickGridOf({ bpm: 120, beatsPerBar: 3, beatUnit: 8, dottedClick: true }).every).toBe(1);
  });
});

describe('the tempo as it is counted', () => {
  it('stays none in a new time signature', () => {
    expect(meterTempo({ bpm: null, beatsPerBar: 4 }, { beatsPerBar: 6, beatUnit: 8 })).toBeNull();
  });

  const six = { beatsPerBar: 6, beatUnit: 8 };
  const four = { beatsPerBar: 4 };

  it('counts dotted quarters in a compound meter and stores eighths', () => {
    expect(typedTempo('60', six)).toBe(180);
    expect(typedTempo('92', four)).toBe(92);
    expect(tempoText({ ...six, bpm: 180 })).toBe('60');
    expect(tempoText({ ...six, bpm: 110 })).toBe('36.7');
    expect(tempoLabel({ ...six, bpm: 180 })).toBe('60 BPM (dotted quarter)');
    expect(tempoLabel({ ...four, bpm: 92 })).toBe('92 BPM');
  });

  it('takes a fast 12/8 and refuses what the metronome cannot play', () => {
    expect(typedTempo('150', { beatsPerBar: 12, beatUnit: 8 })).toBe(450);
    expect(typedTempo('300', six)).toBe(900);
    expect(typedTempo('301', six)).toBeNull();
    expect(tempoRangeText(six)).toBe('The tempo has to be from 20 to 300 dotted quarters a minute.');
    expect(tempoRangeText(four)).toBe(TEMPO_RANGE);
    expect(storedTempo(six, feltTempo({ ...six, bpm: 181 })!)).toBe(181);
  });
});
