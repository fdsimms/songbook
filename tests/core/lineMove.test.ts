import { describe, expect, it } from 'vitest';
import { givesWay, moveUnit, slotFor, unitAt } from '../../src/core/lineMove';

const SONG = ['[Verse 1]', 'one', 'two', '', '[Chorus]', 'three', 'four', '', '[Verse 2]', 'five'].join('\n');

describe('unitAt', () => {
  it('is the line itself for a lyric line', () => {
    expect(unitAt(SONG, 2)).toEqual({ from: 2, count: 1 });
  });

  it('is the heading and everything up to the next heading, blank lines included', () => {
    expect(unitAt(SONG, 0)).toEqual({ from: 0, count: 4 });
    expect(unitAt(SONG, 4)).toEqual({ from: 4, count: 4 });
    expect(unitAt(SONG, 8)).toEqual({ from: 8, count: 2 });
  });

  it('is nothing for a blank or missing line', () => {
    expect(unitAt(SONG, 3)).toBeNull();
    expect(unitAt(SONG, 40)).toBeNull();
  });
});

describe('moving a line', () => {
  it('moves down in front of the line the finger is above', () => {
    const slot = slotFor(SONG, { from: 1, count: 1 }, 6, false);
    expect(moveUnit(SONG, { from: 1, count: 1 }, slot).split('\n').slice(0, 8)).toEqual(['[Verse 1]', 'two', '', '[Chorus]', 'three', 'one', 'four', '']);
  });

  it('moves up behind the line the finger is below', () => {
    const slot = slotFor(SONG, { from: 6, count: 1 }, 5, true);
    expect(moveUnit(SONG, { from: 6, count: 1 }, slot).split('\n').slice(4, 8)).toEqual(['[Chorus]', 'three', 'four', '']);
    const up = slotFor(SONG, { from: 6, count: 1 }, 1, false);
    expect(moveUnit(SONG, { from: 6, count: 1 }, up).split('\n').slice(0, 4)).toEqual(['[Verse 1]', 'four', 'one', 'two']);
  });

  it('can go to the very top or the very end', () => {
    expect(moveUnit(SONG, { from: 1, count: 1 }, slotFor(SONG, { from: 1, count: 1 }, null, false)).split('\n')[0]).toBe('one');
    expect(moveUnit(SONG, { from: 1, count: 1 }, slotFor(SONG, { from: 1, count: 1 }, null, true)).split('\n').pop()).toBe('one');
  });

  it('stays where it is when dropped on itself', () => {
    const slot = slotFor(SONG, { from: 2, count: 1 }, 2, true);
    expect(moveUnit(SONG, { from: 2, count: 1 }, slot)).toBe(SONG);
  });

  it('keeps the chords on the line', () => {
    const lyrics = ['[G]Hello [C]there', 'plain'].join('\n');
    const moved = moveUnit(lyrics, { from: 0, count: 1 }, slotFor(lyrics, { from: 0, count: 1 }, 1, true));
    expect(moved).toBe('plain\n[G]Hello [C]there');
  });
});

describe('moving a section', () => {
  it('lands between sections only, at the nearest', () => {
    const unit = unitAt(SONG, 8)!;
    // Finger over "two" in Verse 1: the nearest boundary is the top of the song's first section.
    const slot = slotFor(SONG, unit, 2, false);
    expect(moveUnit(SONG, unit, slot).split('\n')[0]).toBe('[Verse 2]');
  });

  it('moves with its lines', () => {
    const unit = unitAt(SONG, 4)!;
    const slot = slotFor(SONG, unit, null, true);
    expect(moveUnit(SONG, unit, slot)).toBe(['[Verse 1]', 'one', 'two', '', '[Verse 2]', 'five', '[Chorus]', 'three', 'four', ''].join('\n'));
  });
});

describe('givesWay', () => {
  it('moves the lines the unit passes over, and no others', () => {
    const unit = { from: 1, count: 1 };
    // Held over the slot in front of "four" (rest index 4 of: [Verse 1], two, '', [Chorus], three, four, ...).
    expect(givesWay(10, unit, 5, 2)).toBe('up');
    expect(givesWay(10, unit, 5, 5)).toBe('up');
    expect(givesWay(10, unit, 5, 6)).toBe(null);
    expect(givesWay(10, unit, 5, 0)).toBe(null);
    expect(givesWay(10, { from: 6, count: 1 }, 1, 1)).toBe('down');
    expect(givesWay(10, { from: 6, count: 1 }, 1, 0)).toBe(null);
    expect(givesWay(10, unit, 5, 1)).toBeNull();
  });
});
