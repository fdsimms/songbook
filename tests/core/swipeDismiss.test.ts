import { describe, expect, it } from 'vitest';
import { DISMISS_DISTANCE, DISMISS_VELOCITY, DRAG_SLOP, dismissalOf, startsSwipe } from '../../src/core/swipeDismiss';

describe('startsSwipe', () => {
  it('leaves a small movement to the button under the finger', () => {
    expect(startsSwipe(DRAG_SLOP, DRAG_SLOP)).toBe(false);
    expect(startsSwipe(-3, 2)).toBe(false);
  });
  it('takes a drag sideways either way, or down', () => {
    expect(startsSwipe(DRAG_SLOP + 1, 0)).toBe(true);
    expect(startsSwipe(-(DRAG_SLOP + 1), 0)).toBe(true);
    expect(startsSwipe(0, DRAG_SLOP + 1)).toBe(true);
  });
  it('does not take a drag upward', () => {
    expect(startsSwipe(0, -40)).toBe(false);
  });
});

describe('dismissalOf', () => {
  it('dismisses a long sideways drag in the direction it went', () => {
    expect(dismissalOf(DISMISS_DISTANCE + 1, 5, 0, 0)).toBe('right');
    expect(dismissalOf(-(DISMISS_DISTANCE + 1), 5, 0, 0)).toBe('left');
  });
  it('dismisses a short sideways flick but not a short slow drag', () => {
    expect(dismissalOf(30, 0, DISMISS_VELOCITY + 0.1, 0)).toBe('right');
    expect(dismissalOf(-30, 0, -(DISMISS_VELOCITY + 0.1), 0)).toBe('left');
    expect(dismissalOf(30, 0, 0.1, 0)).toBeNull();
  });
  it('dismisses a drag down that goes half as far, or a fast one', () => {
    expect(dismissalOf(0, DISMISS_DISTANCE / 2 + 1, 0, 0)).toBe('down');
    expect(dismissalOf(0, 10, 0, DISMISS_VELOCITY + 0.1)).toBe('down');
    expect(dismissalOf(0, 10, 0, 0.1)).toBeNull();
  });
  it('springs back a drag upward', () => {
    expect(dismissalOf(0, -100, 0, -1)).toBeNull();
  });
  it('judges a drag by its main direction', () => {
    expect(dismissalOf(20, 80, 0, 0)).toBe('down');
    expect(dismissalOf(80, 20, 0, 0)).toBe('right');
  });
});
