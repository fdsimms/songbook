import { describe, expect, it } from 'vitest';
import { AS_RECORDED, SHIFT_MAX, SPEED_MAX, SPEED_MIN, isAsRecorded, nudgeShift, nudgeSpeed, playbackSpeed, shiftLabel, shiftedKey, speedLabel } from '../../src/core/speed';

describe('nudgeSpeed', () => {
  it('moves in steps of 5%', () => {
    expect(nudgeSpeed(1, -1)).toBe(0.95);
    expect(nudgeSpeed(0.75, 1)).toBe(0.8);
    expect(nudgeSpeed(0.7, -2)).toBe(0.6);
  });

  it('stays between the least and the most', () => {
    expect(nudgeSpeed(SPEED_MIN, -1)).toBe(SPEED_MIN);
    expect(nudgeSpeed(SPEED_MAX, 1)).toBe(SPEED_MAX);
  });

  it('lands on a whole step from a value between steps', () => {
    expect(nudgeSpeed(0.73, 0)).toBe(0.75);
  });
});

describe('nudgeShift', () => {
  it('moves by half steps and stops at the most either way', () => {
    expect(nudgeShift(0, 1)).toBe(1);
    expect(nudgeShift(-SHIFT_MAX, -1)).toBe(-SHIFT_MAX);
    expect(nudgeShift(SHIFT_MAX, 1)).toBe(SHIFT_MAX);
  });
});

describe('playbackSpeed', () => {
  const slow = { speed: 0.75, shift: -2 };

  it('changes the song and a take', () => {
    expect(playbackSpeed(slow, 'song')).toEqual({ rate: 0.75, cents: -200 });
    expect(playbackSpeed(slow, 'take')).toEqual({ rate: 0.75, cents: -200 });
  });

  it('never changes a recording or the click on its own', () => {
    expect(playbackSpeed(slow, 'record')).toEqual({ rate: 1, cents: 0 });
    expect(playbackSpeed(slow, 'click')).toEqual({ rate: 1, cents: 0 });
  });

  it('is real time as recorded', () => {
    expect(isAsRecorded(AS_RECORDED)).toBe(true);
    expect(isAsRecorded(slow)).toBe(false);
    expect(playbackSpeed(AS_RECORDED, 'song')).toEqual({ rate: 1, cents: 0 });
  });
});

describe('labels', () => {
  it('says the speed and the key in words', () => {
    expect(speedLabel(0.75)).toBe('75%');
    expect(speedLabel(1)).toBe('100%');
    expect(shiftLabel(0)).toBe('Original key');
    expect(shiftLabel(1)).toBe('Up 1 half step');
    expect(shiftLabel(-3)).toBe('Down 3 half steps');
  });

  it('names the key it sounds in', () => {
    expect(shiftedKey('G', 2)).toBe('A');
    expect(shiftedKey('Bbm', -1)).toBe('Am');
    expect(shiftedKey('', 2)).toBe('');
  });
});
