import { describe, expect, it } from 'vitest';
import { nativeWidth, parseWidth, spreadOf, widen, widthName, WIDTH_MOST } from '../../src/core/width';

describe('widen', () => {
  it('leaves a pair as it was at 1', () => {
    const [l, r] = widen(0.6, 0.2, 1);
    expect(l).toBeCloseTo(0.6);
    expect(r).toBeCloseTo(0.2);
  });

  it('makes both sides the middle at 0', () => {
    expect(widen(0.6, 0.2, 0)).toEqual([0.4, 0.4]);
  });

  it('doubles the difference at 2 and keeps the middle', () => {
    const [l, r] = widen(0.6, 0.2, 2);
    expect(l).toBeCloseTo(0.8);
    expect(r).toBeCloseTo(0);
    expect((l + r) / 2).toBeCloseTo(0.4);
  });

  it('leaves a recording from one microphone alone at any width', () => {
    for (const sides of [0, 0.5, 1, 2]) expect(widen(0.3, 0.3, sides)).toEqual([0.3, 0.3]);
  });
});

describe('widthName', () => {
  it('names mono and as recorded, and gives the rest as a percentage', () => {
    expect(widthName(0)).toBe('Mono');
    expect(widthName(1)).toBe('As recorded');
    expect(widthName(1.01)).toBe('As recorded');
    expect(widthName(0.4)).toBe('40%');
    expect(widthName(1.3)).toBe('130%');
    expect(widthName(2)).toBe('200%');
  });
});

describe('parseWidth', () => {
  it('keeps a width in range and falls back for anything else', () => {
    expect(parseWidth(0.5, 1.3)).toBe(0.5);
    expect(parseWidth(5, 1.3)).toBe(WIDTH_MOST);
    expect(parseWidth(-1, 1.3)).toBe(0);
    expect(parseWidth('wide', 1.3)).toBe(1.3);
    expect(parseWidth(Number.NaN, 1.3)).toBe(1.3);
  });
});

describe('nativeWidth', () => {
  it('gives the engine the switch and the sides', () => {
    expect(nativeWidth({ on: true, amount: 1.3 })).toEqual({ widthOn: true, widthSides: 1.3 });
    expect(nativeWidth({ on: false, amount: 0.4 })).toEqual({ widthOn: false, widthSides: 0.4 });
    expect(nativeWidth({ on: true, amount: 9 })).toEqual({ widthOn: true, widthSides: 2 });
  });
});

describe('spreadOf', () => {
  it('spreads the sides around the middle by the width', () => {
    expect(spreadOf(1, 0)).toEqual({ left: 0.25, right: 0.75 });
    expect(spreadOf(0, 0)).toEqual({ left: 0.5, right: 0.5 });
    expect(spreadOf(2, 0)).toEqual({ left: 0, right: 1 });
  });

  it('moves the middle with the pan and keeps both on the picture', () => {
    const s = spreadOf(0.4, -0.3);
    expect((s.left + s.right) / 2).toBeCloseTo(0.395);
    expect(spreadOf(2, 1)).toEqual({ left: 0.35, right: 1 });
  });
});
