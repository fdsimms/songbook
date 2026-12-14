import { describe, expect, it } from 'vitest';
import { clampTyped, parseTypedNumber } from '../../src/core/typedValue';

describe('parseTypedNumber', () => {
  it('reads a number however the minus and the decimal point were typed', () => {
    expect(parseTypedNumber('-4.5')).toBe(-4.5);
    expect(parseTypedNumber('−4,5')).toBe(-4.5);
    expect(parseTypedNumber(' +3 ')).toBe(3);
    expect(parseTypedNumber('.5')).toBe(0.5);
    expect(parseTypedNumber('12')).toBe(12);
  });
  it('lets the unit be typed after it', () => {
    expect(parseTypedNumber('-6 dB')).toBe(-6);
    expect(parseTypedNumber('30%')).toBe(30);
    expect(parseTypedNumber('2.5DB')).toBe(2.5);
  });
  it('says no to anything else', () => {
    expect(parseTypedNumber('')).toBeNull();
    expect(parseTypedNumber('-')).toBeNull();
    expect(parseTypedNumber('loud')).toBeNull();
    expect(parseTypedNumber('1.2.3')).toBeNull();
    expect(parseTypedNumber('4 5')).toBeNull();
  });
});

describe('clampTyped', () => {
  it('holds a number to the ends', () => {
    expect(clampTyped(50, -36, 12)).toBe(12);
    expect(clampTyped(-99, -36, 12)).toBe(-36);
    expect(clampTyped(3, -36, 12)).toBe(3);
  });
});
