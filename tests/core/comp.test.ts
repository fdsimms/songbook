import { describe, expect, it } from 'vitest';
import { compStretch, hasLanes, laneOf, lanesOf, pickedStretch, playingStretches, recordOver, takeFromLane } from '../../src/core/comp';
import { PUNCH_FADE } from '../../src/core/punch';
import { snapGridOf } from '../../src/core/grid';

/** How far each side of a join runs into the other: half the crossfade. */
const h = PUNCH_FADE / 2;
import type { Clip, Take, Track } from '../../src/core/types';

const take = (id: string, duration: number, recordedAt: string, loop?: Take['loop']): Take => ({
  id,
  file: `audio/${id}.m4a`,
  name: `Take ${id}`,
  duration,
  recordedAt,
  starred: false,
  note: '',
  ...(loop ? { loop } : {}),
});

// Three passes of a loop recording of the chorus at 10 s: the first file holds a 2 s count-in.
const passes = [
  take('p1', 10, '2026-12-01T10:00:00Z', { id: 'L', pass: 1, at: 2 }),
  take('p2', 8, '2026-12-01T10:00:00Z', { id: 'L', pass: 2, at: 0 }),
  take('p3', 6, '2026-12-01T10:00:00Z', { id: 'L', pass: 3, at: 0 }),
];
const track = (clips: Clip[], lanes?: Clip[]): Track => ({ id: 't', name: 'Vocal', volume: 1, pan: 0, muted: false, solo: false, clips, ...(lanes ? { lanes } : {}) });
let n = 0;
const newId = () => `n${++n}`;

describe('lanesOf', () => {
  it('lines every pass of a loop recording up where the clip on the track begins its pass', () => {
    const lanes = lanesOf({ takes: passes }, track([{ id: 'c', takeId: 'p2', start: 12, offset: 2, length: 4 }]));
    expect(lanes.map((l) => [l.name, l.start, l.offset, l.length])).toEqual([
      ['Loop 1', 10, 2, 8],
      ['Loop 2', 10, 0, 8],
      ['Loop 3', 10, 0, 6],
    ]);
  });

  it('lists kept recordings, oldest first, and leaves out ones whose take is gone', () => {
    const takes = [take('a', 20, '2026-12-01T09:00:00Z'), take('b', 20, '2026-12-02T09:00:00Z')];
    const lanes = lanesOf(
      { takes },
      track([{ id: 'c', takeId: 'b', start: 0, offset: 0, length: 20 }], [
        { id: 'l2', takeId: 'b', start: 0, offset: 0, length: 20 },
        { id: 'l1', takeId: 'a', start: 1, offset: 0.5, length: 19 },
        { id: 'l0', takeId: 'gone', start: 0, offset: 0, length: 5 },
      ]),
    );
    expect(lanes.map((l) => l.takeId)).toEqual(['a', 'b']);
  });

  it("begins a first pass's lane where its recording does when the pass began a moment earlier", () => {
    // The first pass's file starts 0.02 s into the pass (`at` below zero): nothing to play before that.
    const takes = [take('p1', 7.98, '2026-12-01T10:00:00Z', { id: 'L', pass: 1, at: -0.02 }), take('p2', 8, '2026-12-01T10:00:00Z', { id: 'L', pass: 2, at: 0 })];
    const on = track([{ id: 'c', takeId: 'p2', start: 10, offset: 0, length: 8 }]);
    const lanes = lanesOf({ takes }, on);
    expect(lanes[0].offset).toBe(0);
    expect(lanes[0].start).toBeCloseTo(10.02);
    expect(lanes[0].length).toBeCloseTo(7.98);
    // A stretch taken from it never asks the engine for a time before the file's start.
    const taken = takeFromLane(on, lanes[0], 10, 14, newId).clips.find((c) => c.takeId === 'p1')!;
    expect(taken.offset).toBeGreaterThanOrEqual(0);
    expect(taken.start - taken.offset).toBeCloseTo(10.02);
    // And the lane is still found for a clip of that pass.
    expect(laneOf(taken, lanes)).toBe(lanes[0]);
  });

  it('has nothing to choose between with one recording', () => {
    const takes = [take('a', 20, '2026-12-01T09:00:00Z')];
    expect(hasLanes({ takes }, track([{ id: 'c', takeId: 'a', start: 0, offset: 0, length: 20 }]))).toBe(false);
    expect(hasLanes({ takes: passes }, track([{ id: 'c', takeId: 'p1', start: 10, offset: 2, length: 8 }]))).toBe(true);
  });
});

describe('takeFromLane', () => {
  const lanes = lanesOf({ takes: passes }, track([{ id: 'c', takeId: 'p2', start: 10, offset: 0, length: 8 }]));
  const [pass1, pass2, pass3] = lanes;

  it('puts the stretch of the lane in place of what played there, faded at both joins', () => {
    const next = takeFromLane(track([{ id: 'c', takeId: 'p2', start: 10, offset: 0, length: 8 }]), pass1, 12, 14, newId);
    const shape = next.clips.map((c) => [c.takeId, c.start, c.offset, c.length].map((v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
    // Each side runs on half the crossfade into the other, so the joins at 12 and 14 never dip.
    expect(shape).toEqual([
      ['p2', 10, 0, 2 + h],
      ['p1', 12 - h, 4 - h, 2 + 2 * h],
      ['p2', 14 - h, 4 - h, 4 + h],
    ]);
    const middle = next.clips[1];
    expect([middle.fadeIn, middle.fadeOut]).toEqual([PUNCH_FADE, PUNCH_FADE]);
    expect(laneOf(middle, lanes)).toBe(pass1);
  });

  it('joins stretches of one lane that meet, so the clip stays whole', () => {
    let t = track([{ id: 'c', takeId: 'p2', start: 10, offset: 0, length: 8 }]);
    t = takeFromLane(t, pass1, 12, 14, newId);
    t = takeFromLane(t, pass2, 12, 14, newId);
    expect(t.clips.map((c) => [c.takeId, c.start, c.length])).toEqual([['p2', 10, 8]]);
    expect(t.clips[0].fadeIn).toBeUndefined();
    expect(t.clips[0].fadeOut).toBeUndefined();
  });

  it('keeps a stretch apart from a clip of the same lane at another volume', () => {
    let t = track([{ id: 'c', takeId: 'p2', start: 10, offset: 0, length: 8, db: 3 }]);
    t = takeFromLane(t, pass1, 12, 14, newId);
    t = takeFromLane(t, pass2, 12, 14, newId);
    // The cut-off parts keep their +3 dB; the stretch taken from the lane plays as recorded, so it isn't joined to them.
    expect(t.clips.map((c) => [c.takeId, c.start, c.length, c.db].map((v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)))).toEqual([
      ['p2', 10, 2 + h, 3],
      ['p2', 12 - h, 2 + 2 * h, undefined],
      ['p2', 14 - h, 4 + h, 3],
    ]);
  });

  it('holds the stretch to the lane, and does nothing past its end', () => {
    const t = track([{ id: 'c', takeId: 'p2', start: 10, offset: 0, length: 8 }]);
    const held = takeFromLane(t, pass3, 15, 30, newId);
    const stretch = held.clips.find((c) => c.takeId === 'p3')!;
    // It reaches back half a crossfade before 15, and ends with the lane at 16.
    expect(stretch.start).toBeCloseTo(15 - h, 9);
    expect(stretch.start + stretch.length).toBeCloseTo(16, 9);
    expect(takeFromLane(t, pass3, 17, 18, newId)).toBe(t);
  });
});

describe('recordOver', () => {
  const takes = [take('a', 20, '2026-12-01T09:00:00Z'), take('b', 8, '2026-12-02T09:00:00Z')];

  it('adds a recording with nothing under it, and keeps no lanes', () => {
    const next = recordOver({ takes }, track([]), { id: 'x', takeId: 'b', start: 0, offset: 0, length: 8 }, { takeId: 'b', start: 0, offset: 0, length: 8 }, newId);
    expect(next.clips).toHaveLength(1);
    expect(next.lanes).toBeUndefined();
  });

  it('plays the newest where it lands, and keeps what it covered and itself as lanes', () => {
    const old = track([{ id: 'c', takeId: 'a', start: 0, offset: 0, length: 20 }]);
    const playing = { id: 'x', takeId: 'b', start: 5, offset: 1, length: 6 };
    const next = recordOver({ takes }, old, playing, { takeId: 'b', start: 5, offset: 1, length: 6 }, newId);
    // Crossfaded where the old take plays on past each end: the new one reaches back into its count-in by half the crossfade.
    expect(next.clips.map((c) => [c.takeId, c.start, c.length].map((v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)))).toEqual([
      ['a', 0, 5 + h],
      ['a', 11 - h, 9 + h],
      ['b', 5 - h, 6 + h],
    ]);
    const [, , fresh] = next.clips;
    expect([fresh.fadeIn, fresh.fadeOut]).toEqual([PUNCH_FADE, h]);
    expect(lanesOf({ takes }, next).map((l) => [l.takeId, l.start, l.length])).toEqual([
      ['a', 0, 20],
      ['b', 5, 6],
    ]);
  });

  it('keeps a punch-in whole as a lane, run-up included, while only its stretch plays', () => {
    const old = track([{ id: 'c', takeId: 'a', start: 0, offset: 0, length: 20 }]);
    const next = recordOver({ takes }, old, { id: 'x', takeId: 'b', start: 8, offset: 3, length: 4 }, { takeId: 'b', start: 5, offset: 0, length: 8 }, newId);
    expect(lanesOf({ takes }, next).find((l) => l.takeId === 'b')).toMatchObject({ start: 5, offset: 0, length: 8 });
  });

  it("doesn't keep a lane twice, or keep loop passes, which are found from the takes", () => {
    let t = track([{ id: 'c', takeId: 'a', start: 0, offset: 0, length: 20 }]);
    t = recordOver({ takes }, t, { id: 'x', takeId: 'b', start: 5, offset: 0, length: 8 }, { takeId: 'b', start: 5, offset: 0, length: 8 }, newId);
    t = recordOver({ takes }, t, { id: 'y', takeId: 'a', start: 6, offset: 6, length: 2 }, { takeId: 'a', start: 0, offset: 0, length: 20 }, newId);
    expect(t.lanes).toHaveLength(2);
    const all = [...takes, ...passes];
    const looped = recordOver({ takes: all }, t, { id: 'z', takeId: 'p1', start: 3, offset: 2, length: 8 }, { takeId: 'p1', start: 3, offset: 2, length: 8 }, newId);
    expect(looped.lanes).toHaveLength(2);
    expect(lanesOf({ takes: all }, looped).filter((l) => l.name.startsWith('Loop'))).toHaveLength(3);
  });
});

describe('pickedStretch', () => {
  // 120 BPM: a beat is 0.5 s, a bar of 4 is 2 s.
  const song = { bpm: 120, beatsPerBar: 4 };
  const beats = snapGridOf(song, 'beat');

  it('is the bar for a tap and snaps a drag to beats', () => {
    expect(pickedStretch(5.1, 5.1, song, beats)).toEqual({ start: 4, end: 6 });
    expect(pickedStretch(7.2, 5.1, song, beats)).toEqual({ start: 5, end: 7 });
    expect(pickedStretch(5.1, 5.3, song, beats)).toEqual({ start: 5, end: 5.5 });
  });

  it("takes just what a drag covered with Snap to grid off, and still the bar for a tap", () => {
    expect(pickedStretch(7.2, 5.1, song, null)).toEqual({ start: 5.1, end: 7.2 });
    expect(pickedStretch(5.1, 5.1, song, null)).toEqual({ start: 4, end: 6 });
  });

  it('is the second for a tap without a tempo, and what a drag covered', () => {
    const none = { bpm: null, beatsPerBar: 4 };
    expect(pickedStretch(5.4, 5.4, none, snapGridOf(none, 'beat'))).toEqual({ start: 5, end: 6 });
    expect(pickedStretch(5.4, 7.25, none, snapGridOf(none, 'beat'))).toEqual({ start: 5.4, end: 7.25 });
  });

  it('counts bars and beats from bar 1, and snaps to the value picked', () => {
    const late = { ...song, barOne: 0.3 };
    // Bars start at 0.3, 2.3, 4.3...: a tap at 5.1 is in the bar from 4.3.
    expect(pickedStretch(5.1, 5.1, late, snapGridOf(late, 'beat'))).toEqual({ start: 4.3, end: 6.3 });
    expect(pickedStretch(5.1, 7.2, late, snapGridOf(late, 'beat'))).toEqual({ start: 5.3, end: 7.3 });
    const bars = pickedStretch(3, 7.2, late, snapGridOf(late, 'bar'));
    expect(bars.start).toBeCloseTo(2.3);
    expect(bars.end).toBeCloseTo(6.3);
  });
});

describe('compStretch and playingStretches', () => {
  it('uses a lane of the song as it is now, and says where each lane plays', () => {
    const song = { takes: passes, tracks: [track([{ id: 'c', takeId: 'p2', start: 10, offset: 0, length: 8 }])], updatedAt: '' } as never;
    const lanes = lanesOf({ takes: passes }, (song as { tracks: Track[] }).tracks[0]);
    const now = new Date(2026, 11, 12, 9);
    const next = compStretch(song, 't', lanes[0].key, 12, 14, newId, now) as unknown as { tracks: Track[]; updatedAt: string };
    expect(next.updatedAt).toBe(now.toISOString());
    const where = playingStretches(next.tracks[0], lanes);
    const rounded = (list: { start: number; end: number }[] | undefined) => list?.map((x) => ({ start: Math.round(x.start * 1e6) / 1e6, end: Math.round(x.end * 1e6) / 1e6 }));
    expect(rounded(where.get(lanes[0].key))).toEqual([{ start: 12 - h, end: 14 + h }]);
    expect(rounded(where.get(lanes[1].key))).toEqual([
      { start: 10, end: 12 + h },
      { start: 14 - h, end: 18 },
    ]);
    expect(compStretch(song, 't', 'nope', 12, 14, newId, now)).toBe(song);
  });
});
