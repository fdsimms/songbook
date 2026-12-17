import { describe, expect, it } from 'vitest';
import { swipeTarget } from '../../src/core/drumPaging';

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
