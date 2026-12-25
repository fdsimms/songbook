import { describe, expect, it } from 'vitest';
import { lineUnder, moveUnit, roomFor, slotFor, unitAt } from '../../src/core/lineMove';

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

  it('goes in before the blank line that ends a section, put in front of the next heading', () => {
    const slot = slotFor(SONG, { from: 1, count: 1 }, 8, false);
    expect(moveUnit(SONG, { from: 1, count: 1 }, slot).split('\n').slice(2)).toEqual(['', '[Chorus]', 'three', 'four', 'one', '', '[Verse 2]', 'five']);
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

describe('lineUnder', () => {
  // Two lines, then a gap (a section's end and the next one's heading), then a third.
  const boxes = new Map([[1, { y: 100, h: 20 }], [2, { y: 120, h: 20 }], [5, { y: 180, h: 20 }]]);
  it('is the line the finger is on, and which half', () => {
    expect(lineUnder(boxes, 104)).toEqual({ line: 1, after: false });
    expect(lineUnder(boxes, 136)).toEqual({ line: 2, after: true });
  });
  it('is the nearer line in a gap', () => {
    expect(lineUnder(boxes, 145)).toEqual({ line: 2, after: true });
    expect(lineUnder(boxes, 175)).toEqual({ line: 5, after: false });
  });
  it('is none above the first or below the last', () => {
    expect(lineUnder(boxes, 90)).toBeNull();
    expect(lineUnder(boxes, 210)).toBeNull();
    expect(lineUnder(new Map(), 100)).toBeNull();
  });
});

describe('roomFor', () => {
  // The blank lines between sections (3 and 7) aren't drawn.
  const shown = [0, 1, 2, 4, 5, 6, 8, 9];
  const total = SONG.split('\n').length;

  it('is after the line above the slot', () => {
    const unit = { from: 1, count: 1 };
    expect(roomFor(total, unit, slotFor(SONG, unit, 5, true), shown)).toEqual({ line: 5, side: 'after' });
    // In front of a heading is the end of the section above it.
    expect(roomFor(total, unit, slotFor(SONG, unit, 4, false), shown)).toEqual({ line: 2, side: 'after' });
  });

  it('is where the unit came from while it is held there', () => {
    expect(roomFor(total, { from: 2, count: 1 }, 2, shown)).toEqual({ line: 1, side: 'after' });
    expect(roomFor(total, { from: 0, count: 4 }, 0, [0, 4, 8])).toEqual({ line: 4, side: 'before' });
  });

  it('is before the first line at the very top', () => {
    expect(roomFor(total, { from: 5, count: 1 }, 0, shown)).toEqual({ line: 0, side: 'before' });
  });

  it('goes by the sections when one of them is carried', () => {
    const unit = unitAt(SONG, 0)!;
    expect(roomFor(total, unit, slotFor(SONG, unit, null, true), [0, 4, 8])).toEqual({ line: 8, side: 'after' });
    expect(roomFor(total, unit, slotFor(SONG, unit, 6, true), [0, 4, 8])).toEqual({ line: 4, side: 'after' });
  });

  it('is nowhere with nothing else shown', () => {
    expect(roomFor(1, { from: 0, count: 1 }, 0, [0])).toBeNull();
  });
});
