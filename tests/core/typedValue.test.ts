import { describe, expect, it } from 'vitest';
import { fromDb } from '../../src/core/loudness';
import { clampTyped, panFromTypedPercent, parseTypedNumber, sendFromTypedPercent, typedDbOfVolume, volumeFromTypedDb } from '../../src/core/typedValue';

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

describe('units after a typed number', () => {
  it('reads seconds and milliseconds', () => {
    expect(parseTypedNumber('2.4 s')).toBe(2.4);
    expect(parseTypedNumber('20ms')).toBe(20);
  });
});

describe('typed volume, pan and send', () => {
  it('holds a volume to the slider and lands 0 dB on the take as recorded', () => {
    expect(volumeFromTypedDb(0)).toBe(1);
    expect(volumeFromTypedDb(99)).toBeCloseTo(fromDb(12), 5);
    expect(volumeFromTypedDb(-99)).toBe(0);
  });
  it('starts the volume field empty while silent', () => {
    expect(typedDbOfVolume(0)).toBe('');
    expect(typedDbOfVolume(1)).toBe('0');
  });
  it('holds a pan to the ends and snaps near the middle', () => {
    expect(panFromTypedPercent(250)).toBe(1);
    expect(panFromTypedPercent(-250)).toBe(-1);
    expect(panFromTypedPercent(2)).toBe(0);
    expect(panFromTypedPercent(-40)).toBe(-0.4);
  });
  it('holds a send to 0 to 100 percent', () => {
    expect(sendFromTypedPercent(150)).toBe(1);
    expect(sendFromTypedPercent(-5)).toBe(0);
    expect(sendFromTypedPercent(30)).toBe(0.3);
  });
});
