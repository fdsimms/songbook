import { describe, expect, it } from 'vitest';
import { compareChoices, switchPosition } from '../../src/core/compare';
import type { Take } from '../../src/core/types';

function take(id: string, starred = false, duration = 10): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: '2026-12-11T12:00', starred, note: '' };
}

describe('switchPosition', () => {
  it('starts a few seconds before the same moment, kept inside the other take', () => {
    expect(switchPosition(7, take('b'))).toBe(4);
    expect(switchPosition(2, take('b'))).toBe(0);
    expect(switchPosition(20, take('b'))).toBeCloseTo(9.95);
    expect(switchPosition(-1, take('b'))).toBe(0);
  });
});

describe('compareChoices', () => {
  it('offers the other takes, starred first, newest first', () => {
    const takes = [take('a'), take('b', true), take('c'), take('d')];
    expect(compareChoices(takes, takes[2]).map((t) => t.id)).toEqual(['b', 'd', 'a']);
  });
});
