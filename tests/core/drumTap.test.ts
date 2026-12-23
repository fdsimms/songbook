import { describe, expect, it } from 'vitest';
import { hitStep, padVelocity, padTarget, tapOnBeat } from '../../src/core/drumTap';
import { OTHER_BARS, barsOf, editBeat, newDrumTrack, rowOf } from '../../src/core/drums';
import { addTake, addTrack, editSong, newSong, newTrack } from '../../src/core/song';
import type { Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 12, 12);
// 120 bpm in 4/4: a bar is two seconds, a 16th an eighth of a second.
const BAR = 2;
const STEP = BAR / 16;

function setup(bars: number) {
  let s = editSong(newSong('Beat', NOW), { bpm: 120, beatsPerBar: 4 }, NOW);
  const take = { id: 'g', file: 'audio/g.m4a', name: 'g', duration: bars * BAR, recordedAt: NOW.toISOString(), starred: false, note: '' };
  const guitar = newTrack('Guitar', NOW);
  guitar.clips = [{ id: 'c1', takeId: 'g', start: 0, offset: 0, length: bars * BAR }];
  s = addTrack(addTake(s, take, NOW), guitar, NOW);
  const track = newDrumTrack(s, NOW);
  s = addTrack(s, track, NOW);
  return { s, track };
}
const drumsOf = (s: Song, id: string) => s.tracks.find((t) => t.id === id)!.drums!;

describe('padTarget', () => {
  it('lands on the nearest step', () => {
    const { s, track } = setup(2);
    const d = drumsOf(s, track.id);
    expect(padTarget(s, d, 0)?.step).toBe(0);
    expect(padTarget(s, d, STEP * 4 + 0.01)?.step).toBe(4);
    expect(padTarget(s, d, STEP * 4 - 0.01)?.step).toBe(4);
    expect(padTarget(s, d, STEP * 4.6)?.step).toBe(5);
  });
  it('gives a tap just before the next bar to its first step', () => {
    const { s, track } = setup(2);
    const t = padTarget(s, drumsOf(s, track.id), BAR - 0.02)!;
    expect(t.bar.start).toBe(BAR);
    expect(t.step).toBe(0);
  });
  it('is null before the song and past its bars', () => {
    const { s, track } = setup(2);
    const d = drumsOf(s, track.id);
    expect(padTarget(s, d, -0.5)).toBeNull();
    expect(padTarget(s, d, 50 * BAR)).toBeNull();
  });
  it('follows a swung step, which sounds late', () => {
    let { s, track } = setup(1);
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, swing: 0.4 }), NOW);
    const d = drumsOf(s, track.id);
    // The second step is due at 0.125 s and swung to 0.175 s, so 0.16 s is nearer it than step 0.
    expect(padTarget(s, d, 0.16)?.step).toBe(1);
    expect(padTarget(s, d, 0.05)?.step).toBe(0);
  });
});

describe('padVelocity', () => {
  it('is the louder hit on the top half of a pad', () => {
    expect(padVelocity(0, 64)).toBe(120);
    expect(padVelocity(31, 64)).toBe(120);
    expect(padVelocity(32, 64)).toBe(88);
    expect(padVelocity(63, 64)).toBe(88);
  });
  it('is a normal hit when the press has no place', () => {
    expect(padVelocity(NaN, 64)).toBe(88);
  });
});

describe('hitStep', () => {
  it('puts a hit on a step and keeps a harder one', () => {
    const once = hitStep({}, 'kick', 4, 16, 88);
    expect(rowOf(once, 'kick', 16)[4]).toBe(1);
    const loud = { kick: [0, 0, 0, 0, 2] };
    expect(hitStep(loud, 'kick', 4, 16, 88)).toBe(loud);
  });
  it('makes a normal hit louder, but never a loud one softer', () => {
    const soft = { kick: [0, 0, 0, 0, 1] };
    expect(rowOf(hitStep(soft, 'kick', 4, 16, 120), 'kick', 16)[4]).toBe(2);
    expect(rowOf(hitStep({}, 'snare', 2, 16, 120), 'snare', 16)[2]).toBe(2);
  });
  it('keeps the rolls in the row, and a roll on the step it makes louder', () => {
    const rolled = { hat: [0, 12, 0, 21] };
    expect(hitStep(rolled, 'hat', 0, 4, 88).hat).toEqual([1, 12, 0, 21]);
    expect(hitStep({ hat: [0, 0, 21] }, 'hat', 2, 4, 120).hat).toEqual([0, 0, 22, 0]);
  });
  it('leaves a step outside the bar alone', () => {
    const steps = { snare: [1] };
    expect(hitStep(steps, 'snare', 16, 16, 88)).toBe(steps);
  });
});

describe('tapOnBeat', () => {
  it('edits the bar of the beat that comes round for the tapped bar', () => {
    const beat = { steps: { kick: [1] }, moreBars: [{ snare: [1] }], swing: 0 };
    const out = tapOnBeat(beat, { bar: { start: 4, beat: OTHER_BARS, index: 3, last: false }, step: 6 }, 'hat', 16, 88);
    // Bar index 3 of a two-bar beat is its second bar.
    expect(rowOf(barsOf(out)[1], 'hat', 16)[6]).toBe(1);
    expect(barsOf(out)[0]).toEqual(beat.steps);
  });
  it('edits the fill in the last bar when the beat has one', () => {
    const beat = { steps: { kick: [1] }, fill: { tom: [1] }, swing: 0 };
    const out = tapOnBeat(beat, { bar: { start: 0, beat: OTHER_BARS, index: 0, last: true }, step: 2 }, 'snare', 16, 120);
    expect(rowOf(out.fill!, 'snare', 16)[2]).toBe(2);
    expect(out.steps).toEqual(beat.steps);
  });
});
