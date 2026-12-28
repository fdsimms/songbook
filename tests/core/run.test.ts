import { describe, expect, it } from 'vitest';
import type { Segment } from '../../src/core/loop';
import { changeAt, clickChange, CLICK_RING, onward, rearranged, runClicks, runLoop, runSchedule, runSegments, shifted, sinceAfter, songRun, type PlayingClip, type Queued, type Run } from '../../src/core/run';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import type { Click, ScheduledClip } from '../../src/core/timeline';
import type { Clip, Song, Take, Track, TrackRoom } from '../../src/core/types';
import { setRoom } from '../../src/core/realRoom';
import { songInARoom } from '../support/realRoom';

const NOW = new Date(2026, 11, 20, 12);
const take = (id: string, duration = 60): Take => ({ id, name: id, file: `${id}.m4a`, duration, recordedAt: NOW.toISOString(), starred: false, note: '' });
const clip = (id: string, takeId: string, start: number, length: number, offset = 0): Clip => ({ id, takeId, start, offset, length });

/** Two tracks: a vocal 0 to 8 and a guitar 0 to 12, at 120 BPM. */
function song(): Song {
  let s: Song = { ...newSong('Test', NOW), bpm: 120, takes: [take('vox'), take('gtr')] };
  s = addTrack(s, { ...newTrack('Vocal', NOW), id: 'v', clips: [clip('a', 'vox', 0, 8)] }, NOW);
  return addTrack(s, { ...newTrack('Guitar', NOW), id: 'g', clips: [clip('b', 'gtr', 0, 12)] }, NOW);
}

const clipsOf = (schedule: readonly ScheduledClip[]): PlayingClip[] => schedule.map((c) => ({ trackId: c.trackId, path: c.file, gain: c.gain }));
function queuedOf(run: Run, s: Song): Queued {
  const schedule = runSchedule(run, s);
  return { clips: clipsOf(schedule), segments: runSegments(run, schedule), since: schedule.map(() => 0) };
}
const straight: Run = { kind: 'song', from: 0, loop: null, countInBars: 0 };
const withClips = (s: Song, trackId: string, clips: Clip[]): Song => ({ ...s, tracks: s.tracks.map((t) => (t.id === trackId ? { ...t, clips } : t)) });

describe('what a run plays', () => {
  const s = song();

  it('plays the song straight through, clicking to its end', () => {
    expect(runSegments(straight, runSchedule(straight, s))).toEqual([
      { clip: 0, at: 0, offset: 0, length: 8 },
      { clip: 1, at: 0, offset: 0, length: 12 },
    ]);
    expect(runClicks(straight, s, false)).toEqual({ startAt: 0, clicks: [] });
    const { clicks } = runClicks(straight, s, true);
    expect(clicks[0].time).toBe(0);
    expect(clicks[clicks.length - 1].time).toBeCloseTo(12);
  });

  it('goes round a loop, and an empty one is no loop', () => {
    const run: Run = { ...straight, loop: { start: 2, end: 4 } };
    expect(runLoop(run)).toEqual({ start: 2, end: 4 });
    const own = runSegments(run, runSchedule(run, s)).filter((x) => x.clip === 0 && x.at >= 2);
    expect(own.slice(0, 2).map((x) => [x.at, x.offset])).toEqual([[2, 2], [4, 2]]);
    expect(runLoop({ ...straight, loop: { start: 2, end: 2 } })).toBeNull();
  });

  it('is silent on the track recorded over, from where the recording starts', () => {
    const run: Run = { kind: 'layer', trackId: 'v', from: 3, loop: null, countInBars: 0 };
    const own = runSegments(run, runSchedule(run, s)).filter((x) => x.clip === 0);
    expect(own).toEqual([{ clip: 0, at: 0, offset: 0, length: 3 }]);
    // Clicks go on past the end of the song for one that runs on.
    const { clicks } = runClicks(run, s, true);
    expect(clicks[clicks.length - 1].time).toBeGreaterThan(600);
  });

  it('counts a recording in, and only then with the metronome off', () => {
    const run: Run = { kind: 'layer', trackId: 'v', from: 4, loop: null, countInBars: 1 };
    const { startAt, clicks } = runClicks(run, s, false);
    expect(startAt).toBeCloseTo(2);
    expect(clicks.map((c) => c.time)).toEqual([2, 2.5, 3, 3.5]);
  });

  it('plays round a punch', () => {
    const run: Run = { kind: 'punch', trackId: 'v', range: { start: 2, end: 4 }, stopAt: 6, countInBars: 0 };
    expect(runSegments(run, runSchedule(run, s)).filter((x) => x.clip === 0).map((x) => [x.at, x.length])).toEqual([[0, 2], [4, 4]]);
    expect(runLoop(run)).toBeNull();
  });
});

describe('rearranged', () => {
  const s = song();
  const change = (after: Song, at: number, fade = true, was = queuedOf(straight, s), run: Run = straight) => {
    const schedule = runSchedule(run, after);
    return rearranged(was, { clips: clipsOf(schedule), segments: runSegments(run, schedule) }, at, fade);
  };

  it('changes nothing when nothing changed', () => {
    expect(change(s, 3)).toEqual({ kept: [0, 1], segments: [], same: true });
  });

  it('leaves the other clips playing when one is moved', () => {
    const r = change(withClips(s, 'v', [clip('a', 'vox', 5, 8)]), 3);
    expect(r.kept).toEqual([-1, 1]);
    expect(r.same).toBe(false);
    // It hasn't started yet, so it plays whole, with no fade of its own.
    expect(r.segments).toEqual([{ clip: 0, at: 5, offset: 0, length: 8 }]);
  });

  it('fades a clip in where the change falls inside it', () => {
    const r = change(withClips(s, 'v', [clip('a', 'vox', 1, 8)]), 3);
    expect(r.segments[0]).toMatchObject({ clip: 0, at: 3, offset: 2, gainFrom: 0, gainTo: 1 });
    expect(r.segments[1]).toMatchObject({ clip: 0, offset: 2 + r.segments[0].length });
    const hard = change(withClips(s, 'v', [clip('a', 'vox', 1, 8)]), 3, false);
    expect(hard.segments).toEqual([{ clip: 0, at: 3, offset: 2, length: 6 }]);
  });

  it('keeps a clip whose change is all behind the playhead', () => {
    // Its start trimmed off after it had played: from 3 on it sounds the same.
    const r = change(withClips(s, 'v', [clip('a', 'vox', 2, 6, 2)]), 3);
    expect(r.kept).toEqual([0, 1]);
    expect(r.segments).toEqual([]);
  });

  it('gives the two halves of a split clip players of their own', () => {
    const r = change(withClips(s, 'v', [clip('a', 'vox', 0, 5), clip('a2', 'vox', 5, 3, 5)]), 3);
    expect(r.kept).toEqual([-1, -1, 1]);
    expect(r.segments.filter((x) => x.clip === 1)).toEqual([{ clip: 1, at: 5, offset: 5, length: 3 }]);
  });

  it('follows a clip to its new place in the list', () => {
    const r = change({ ...s, tracks: [s.tracks[1], s.tracks[0]] }, 3);
    expect(r.kept).toEqual([1, 0]);
    expect(r.same).toBe(false);
  });

  it('does not keep one player for two copies of a clip', () => {
    const r = change(withClips(s, 'v', [clip('a', 'vox', 0, 8), clip('copy', 'vox', 0, 8)]), 3);
    expect(r.kept).toEqual([0, -1, 1]);
  });

  it('does not take a clip moved to another track for the one that was playing', () => {
    const moved = withClips(withClips(s, 'v', []), 'g', [clip('b', 'gtr', 0, 12), clip('a', 'vox', 0, 8)]);
    expect(change(moved, 3).kept).toEqual([1, -1]);
  });

  it('starts a clip afresh when its player has not started yet', () => {
    // A tuned take waiting for the loop's next pass, at 9, when something else is edited at 3.
    const was = { ...queuedOf(straight, s), since: [9, 0] };
    expect(change(s, 3, true, was).kept).toEqual([-1, 1]);
    expect(change(s, 9, true, was).kept).toEqual([0, 1]);
  });

  it('says a volume changed without starting anything afresh', () => {
    const was = queuedOf(straight, s);
    const louder = { clips: was.clips.map((c, i) => (i === 0 ? { ...c, gain: 2 } : c)), segments: was.segments };
    expect(rearranged(was, louder, 3, true)).toEqual({ kept: [0, 1], segments: [], same: false });
  });

  it('keeps a clip across a fade it is part way through', () => {
    const ramp: Segment[] = [{ clip: 0, at: 2, offset: 2, length: 2, gainFrom: 1, gainTo: 0 }];
    const was: Queued = { clips: [{ trackId: 'v', path: 'vox' }], segments: ramp, since: [0] };
    expect(rearranged(was, { clips: was.clips, segments: ramp }, 3, true).same).toBe(true);
    const flat = [{ clip: 0, at: 2, offset: 2, length: 2 }];
    expect(rearranged(was, { clips: was.clips, segments: flat }, 3, true).kept).toEqual([-1]);
  });

  it('silences the armed track from a recording started while the song plays, and nothing else', () => {
    const r = change(s, 3.35, true, queuedOf(straight, s), { kind: 'layer', trackId: 'v', from: 3, loop: null, countInBars: 0 });
    expect(r.kept).toEqual([-1, 1]);
    expect(r.segments).toEqual([]);
  });

  it('remembers when each player started', () => {
    expect(sinceAfter([0, 4], [1, -1], 9)).toEqual([4, 9]);
  });
});

describe('onward', () => {
  const loop = { start: 4, end: 8 };

  it('goes on from the same place when a loop is turned on or off', () => {
    expect(onward(null, loop, 5, false)).toEqual({ at: 5, shift: 0 });
    // In the third pass, at 5 in the song.
    expect(onward(loop, null, 13, false)).toEqual({ at: 5, shift: -8 });
  });

  it('goes to the loop when the playhead is outside it', () => {
    expect(onward(null, loop, 2, false)).toEqual({ jump: 4 });
    expect(onward(null, loop, 8, false)).toEqual({ jump: 4 });
    expect(onward(loop, { start: 6, end: 8 }, 9, false)).toEqual({ jump: 6 });
  });

  it('goes on inside a loop whose range moved, and leaves an unchanged one alone', () => {
    expect(onward(loop, { start: 4, end: 10 }, 13, false)).toEqual({ at: 5, shift: -8 });
    expect(onward(loop, { ...loop }, 13, false)).toEqual({ at: 13, shift: 0 });
  });

  it('counts the pass playing as the first once a recording begins over it', () => {
    expect(onward(loop, loop, 13, true)).toEqual({ at: 5, shift: -8 });
    expect(onward(null, null, 13, true)).toEqual({ at: 13, shift: 0 });
  });

  it('moves what is queued with it', () => {
    expect(shifted([{ at: 13 }], -8)).toEqual([{ at: 5 }]);
  });
});

describe('changeAt', () => {
  const s = { ...song(), beatsPerBar: 4 };
  const drums: Song = { ...s, tracks: s.tracks.map((t) => (t.id === 'v' ? { ...t, drums: {} as never } : t)) };
  const tuned: Song = { ...s, tracks: s.tracks.map((t) => (t.id === 'v' ? { ...t, tune: { on: true } as never } : t)) };
  const was = runSchedule(straight, s);
  const remade = was.map((c, i) => (i === 0 ? { ...c, file: 'new.m4a' } : c));

  it('makes an edit at once', () => {
    expect(changeAt(s, was, was.map((c) => ({ ...c, start: c.start + 1 })), 3.1, null)).toEqual({ at: 3.1, fade: true });
    expect(changeAt(s, was, was.slice(1), 3.1, null)).toEqual({ at: 3.1, fade: true });
  });

  it('starts new drums on the next step, with no fade over the hit', () => {
    const r = changeAt(drums, was, remade, 3.1, null);
    expect(r.at).toBeCloseTo(3.125);
    expect(r.fade).toBe(false);
  });

  it('changes a tuned take over where the loop starts again, or on the next step', () => {
    expect(changeAt(tuned, was, remade, 3.1, { start: 2, end: 4 })).toEqual({ at: 4, fade: true });
    expect(changeAt(tuned, was, remade, 3.1, null).at).toBeCloseTo(3.125);
  });

  it('makes an edit at once even with new drums beside it', () => {
    const both = remade.map((c, i) => (i === 1 ? { ...c, start: 1 } : c));
    expect(changeAt(drums, was, both, 3.1, null)).toEqual({ at: 3.1, fade: true });
  });
});

describe('clickChange', () => {
  const beats = (from: number, step: number, n: number): Click[] => Array.from({ length: n }, (_, i) => ({ time: from + i * step, accent: i % 4 === 0 }));

  it('is nothing while the clicks to come are the same', () => {
    expect(clickChange(beats(0, 0.5, 20), beats(0, 0.5, 20), 3.1)).toBeNull();
    // Only the ones already clicked differ.
    expect(clickChange(beats(0, 0.5, 20), beats(0, 0.5, 20).slice(4), 3.1)).toBeNull();
  });

  it('turns on at once, and off without cutting a click short', () => {
    expect(clickChange([], beats(0, 0.5, 20), 3.1)).toBe(3.1);
    expect(clickChange(beats(0, 0.5, 20), [], 3.1)).toBe(3.1);
    expect(clickChange(beats(0, 0.5, 20), [], 3.01)).toBeCloseTo(3 + CLICK_RING);
  });

  it('changes when only which beat is accented does', () => {
    expect(clickChange(beats(0, 0.5, 20), beats(0, 0.5, 20).map((c) => ({ ...c, accent: false })), 3.1)).toBe(3.1);
  });
});

describe('Real room while the song plays', () => {
  const s = songInARoom({ tune: { on: true } as Track['tune'] });
  const change = (changes: Partial<TrackRoom>) => {
    const next = setRoom(s, 'v', changes, NOW);
    return changeAt(next, runSchedule(straight, s), runSchedule(straight, next), 3.1, null);
  };

  it('moves to another time through at once, and turns on and off at once', () => {
    expect(change({ times: 2 })).toEqual({ at: 3.1, fade: true });
    expect(change({ on: false })).toEqual({ at: 3.1, fade: true });
  });

  it('changes Amount on the clips playing, without starting them afresh', () => {
    const files = (x: Song) => runSchedule(straight, x).map(({ gain: _g, ...c }) => c);
    expect(files(setRoom(s, 'v', { amount: 0.9 }, NOW))).toEqual(files(s));
  });
});

describe('songRun', () => {
  it('goes on past the end while the keys record, as a layer with no track', () => {
    expect(songRun(2, null, 1, true)).toEqual({ kind: 'layer', trackId: null, from: 2, loop: null, countInBars: 1 });
  });

  it('is the song when nothing records, or a loop goes round', () => {
    expect(songRun(2, null, 0, false).kind).toBe('song');
    expect(songRun(0, { start: 0, end: 4 }, 0, true).kind).toBe('song');
  });
});
