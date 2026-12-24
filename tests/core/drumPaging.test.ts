import { describe, expect, it } from 'vitest';
import { gridFit, gridPage, pageOfStep, swipeTarget, type GridRoom } from '../../src/core/drumPaging';

describe('swipeTarget', () => {
  it('moves one page within a bar', () => {
    expect(swipeTarget({ bar: 0, page: 0 }, 2, 2, 'next')).toEqual({ bar: 0, page: 1 });
    expect(swipeTarget({ bar: 1, page: 1 }, 2, 2, 'previous')).toEqual({ bar: 1, page: 0 });
  });

  it('goes on into the next bar and back to the previous one', () => {
    expect(swipeTarget({ bar: 0, page: 1 }, 2, 2, 'next')).toEqual({ bar: 1, page: 0 });
    expect(swipeTarget({ bar: 1, page: 0 }, 2, 2, 'previous')).toEqual({ bar: 0, page: 1 });
  });

  it('stops at the first page of the first bar and the last page of the last bar', () => {
    expect(swipeTarget({ bar: 0, page: 0 }, 2, 2, 'previous')).toBeNull();
    expect(swipeTarget({ bar: 1, page: 1 }, 2, 2, 'next')).toBeNull();
  });

  it('moves bar to bar where the whole bar is one page', () => {
    expect(swipeTarget({ bar: 0, page: 0 }, 1, 3, 'next')).toEqual({ bar: 1, page: 0 });
    expect(swipeTarget({ bar: 2, page: 0 }, 1, 3, 'next')).toBeNull();
  });

  it('has nowhere to go with one bar of one page', () => {
    expect(swipeTarget({ bar: 0, page: 0 }, 1, 1, 'next')).toBeNull();
    expect(swipeTarget({ bar: 0, page: 0 }, 1, 1, 'previous')).toBeNull();
  });
});

describe('the grid', () => {
  const four = [4, 4, 4, 4];
  const phone: GridRoom = { width: 358, name: 80, toggles: 0, groups: four };
  const drawer: GridRoom = { width: 900, name: 80, toggles: 58, groups: four };

  it('shows half a bar at a time on a phone, in steps big enough to tap', () => {
    expect(gridFit(phone)).toEqual({ labelW: 80, toggles: false, pageGroups: 2, pages: 2 });
    const page = gridPage(phone, 1);
    expect(page).toMatchObject({ page: 1, first: 2, last: 4, from: 8, shown: 8 });
    expect(page.cellW).toBeCloseTo((278 - 8 - 6 * 3) / 8);
  });

  it('shows the whole bar in a drawer, with a mute and a solo in each row', () => {
    expect(gridFit(drawer)).toEqual({ labelW: 138, toggles: true, pageGroups: 4, pages: 1 });
    expect(gridPage(drawer, 3)).toMatchObject({ page: 0, first: 0, last: 4, from: 0, shown: 16 });
  });

  it('drops the mute and solo before it drops half the bar', () => {
    // Just wide enough for 16 steps of 20 beside the names, and too narrow for 17 beside the toggles too.
    const fits = 80 + 16 * 20 + 3 * 8 + 12 * 3;
    expect(gridFit({ ...drawer, width: fits })).toMatchObject({ toggles: false, pages: 1 });
    expect(gridFit({ ...drawer, width: fits - 1 })).toMatchObject({ toggles: false, pages: 2 });
  });

  it('follows the bar\'s groups: 6/8 is two of them and fits one page, and 7/8 has a short last page', () => {
    expect(gridFit({ ...phone, groups: [6, 6] }).pages).toBe(1);
    const seven = { ...phone, groups: [4, 4, 6] };
    expect(gridPage(seven, 1)).toMatchObject({ first: 2, last: 3, from: 8, shown: 6 });
  });

  it('knows which page a step is on', () => {
    expect([0, 7, 8, 15].map((s) => pageOfStep(phone, s))).toEqual([0, 0, 1, 1]);
    expect(pageOfStep(drawer, 15)).toBe(0);
  });
});
