import { describe, expect, it } from 'vitest';
import { dragRange, grabRange, rangeIsOn, rangeLoop, rangeOver } from '../../src/core/loopRange';

const range = { start: 4, end: 8, on: true };
const whole = (t: number) => t;
const bars = (t: number) => Math.round(t / 2) * 2;

describe('rangeLoop', () => {
  it('is what the engine goes round while the range is on', () => {
    expect(rangeLoop(range)).toMatchObject({ start: 4, end: 8 });
  });
  it('is nothing while it is off or there is none', () => {
    expect(rangeLoop({ ...range, on: false })).toBeNull();
    expect(rangeLoop(null)).toBeNull();
  });
});

describe('rangeIsOn', () => {
  it('is true only for an on range over exactly those times', () => {
    expect(rangeIsOn(range, 4, 8)).toBe(true);
    expect(rangeIsOn(range, 4, 9)).toBe(false);
    expect(rangeIsOn({ ...range, on: false }, 4, 8)).toBe(false);
    expect(rangeIsOn(rangeOver(1, 2), 1, 2)).toBe(true);
  });
});

describe('grabRange', () => {
  it('takes an end within reach, the nearer one', () => {
    expect(grabRange(range, 4.1, 50, 14)).toBe('start');
    expect(grabRange(range, 7.9, 50, 14)).toBe('end');
  });
  it('moves the range from its middle', () => {
    expect(grabRange(range, 6, 50, 14)).toBe('move');
  });
  it('starts a new one outside it or with none', () => {
    expect(grabRange(range, 1, 50, 14)).toBe('new');
    expect(grabRange(null, 6, 50, 14)).toBe('new');
  });
  it('takes the nearer end of a range too short to tell apart', () => {
    expect(grabRange({ start: 4, end: 4.1, on: true }, 4.09, 50, 14)).toBe('end');
  });
});

describe('dragRange', () => {
  it('makes a new range in either direction, on the grid, switched on', () => {
    expect(dragRange('new', null, 3.1, 7.2, bars, 0.5)).toEqual({ start: 4, end: 8, on: true });
    expect(dragRange('new', null, 7.2, 3.1, bars, 0.5)).toEqual({ start: 4, end: 8, on: true });
  });
  it('keeps a new range at least the minimum long', () => {
    expect(dragRange('new', null, 4, 4, whole, 0.5)).toEqual({ start: 4, end: 4.5, on: true });
  });
  it('resizes an end and never lets it pass the other', () => {
    expect(dragRange('start', range, 4, 5, whole, 0.5)).toEqual({ start: 5, end: 8, on: true });
    expect(dragRange('start', range, 4, 9, whole, 0.5)).toEqual({ start: 7.5, end: 8, on: true });
    expect(dragRange('end', range, 8, 3, whole, 0.5)).toEqual({ start: 4, end: 4.5, on: true });
  });
  it('never takes the start before 0', () => {
    expect(dragRange('start', range, 4, -3, whole, 0.5).start).toBe(0);
  });
  it('moves the whole range, keeping its length and its on or off', () => {
    expect(dragRange('move', range, 6, 7, whole, 0.5)).toEqual({ start: 5, end: 9, on: true });
    expect(dragRange('move', { ...range, on: false }, 6, 0, whole, 0.5)).toEqual({ start: 0, end: 4, on: false });
  });
});
