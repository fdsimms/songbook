import { describe, expect, it } from 'vitest';
import { backInTime, DEFAULT_GRID_MOVE, gridMoveControls, ontoGrid, placesLeft, timesOf } from '../../src/core/noteGrid';
import type { Note } from '../../src/core/types';

const note = (id: string, start: number, length = 0.2, pitch = 60): Note => ({ id, pitch, start, length, velocity: 90 });
/** 120 bpm in 4/4: a sixteenth note is 0.125 s. */
const song = { bpm: 120, beatsPerBar: 4, beatUnit: 4 };
const played = [note('a', 0.03), note('b', 0.47), note('c', 1.06)];
const starts = (notes: readonly Note[]) => notes.map((n) => n.start);

describe('moving notes onto the grid', () => {
  it('puts every note on it, or only the picked ones', () => {
    expect(starts(ontoGrid(played, timesOf(played, null), DEFAULT_GRID_MOVE, 0.25, song))).toEqual([0, 0.5, 1]);
    expect(starts(ontoGrid(played, timesOf(played, ['b']), DEFAULT_GRID_MOVE, 0.25, song))).toEqual([0.03, 0.5, 1.06]);
  });

  it('starts over from where they were at every turn, not from the last one', () => {
    const from = timesOf(played, null);
    const all = ontoGrid(played, from, DEFAULT_GRID_MOVE, 0.25, song);
    expect(starts(ontoGrid(all, from, { ...DEFAULT_GRID_MOVE, strength: 0.5 }, 0.25, song))).toEqual([0.015, 0.485, 1.03].map((t) => expect.closeTo(t)));
    expect(starts(ontoGrid(all, from, { ...DEFAULT_GRID_MOVE, strength: 0 }, 0.25, song))).toEqual(starts(played));
  });

  it('puts them back, keeping what else changed since', () => {
    const from = timesOf(played, null);
    const moved = ontoGrid(played, from, { ...DEFAULT_GRID_MOVE, ends: true }, 0.25, song);
    // Turned up, and another note added, on the other device.
    const since = [...moved.map((n) => (n.id === 'a' ? { ...n, velocity: 30 } : n)), note('new', 2.01)];
    expect(backInTime(since, from)).toEqual([{ ...played[0], velocity: 30 }, played[1], played[2], note('new', 2.01)]);
  });

  it('shows where the ones that moved were', () => {
    const from = timesOf(played, null);
    const some = [...played, note('d', 1.5)];
    expect(placesLeft(ontoGrid(some, from, DEFAULT_GRID_MOVE, 0.25, song), from).map((n) => [n.id, n.start])).toEqual([['a', 0.03], ['b', 0.47], ['c', 1.06]]);
    expect(placesLeft(played, from)).toEqual([]);
    // Moving its end is enough.
    expect(placesLeft([{ ...played[0]!, length: 0.3 }, played[1]!, played[2]!], from).map((n) => n.length)).toEqual([0.2]);
  });

  it('leaves notes alone in a song with no tempo', () => {
    expect(ontoGrid(played, timesOf(played, null), DEFAULT_GRID_MOVE, 0.25, { ...song, bpm: null })).toEqual(played);
  });
});

describe('its knobs', () => {
  const knob = (id: string, grid: number, move = DEFAULT_GRID_MOVE) => gridMoveControls(move, grid).knobs.find((k) => k.id === id)!;

  it('set the strength and swing, a typed number as it was typed', () => {
    expect(knob('strength', 0.25).shown(0.72)).toBe('72%');
    expect(knob('strength', 0.25).set(0.72)).toEqual({ ...DEFAULT_GRID_MOVE, strength: 0.72 });
    expect(knob('strength', 0.25).reset().strength).toBe(1);
    expect(knob('swing', 0.5).shown(0)).toBe('Straight');
    expect(knob('swing', 0.5).set(0.234).swing).toBe(0.23);
  });

  it('has Swing off on a grid that has none, and keeps its setting for one that does', () => {
    const move = { ...DEFAULT_GRID_MOVE, swing: 0.2 };
    expect(knob('swing', 1, move)).toMatchObject({ off: true, value: 0 });
    expect(knob('swing', 1 / 3, move).off).toBe(true);
    expect(knob('swing', 0.25, move)).toMatchObject({ off: false, value: 0.2 });
  });
});
