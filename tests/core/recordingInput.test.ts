import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/library';
import { gainOffered, inputGainOf, inputInUse, nativeInputOptions, stereoOffered, type InputInfo } from '../../src/core/recordingInput';

const phone: InputInfo = { uid: 'Built-In Microphone', name: 'iPhone Microphone', kind: 'builtIn', stereo: true, current: false, gainSettable: false, gain: null };
const headset: InputInfo = { uid: 'Wired', name: 'Headset Microphone', kind: 'headset', stereo: false, current: true, gainSettable: false, gain: null };
const usb: InputInfo = { uid: 'USB-1', name: 'Scarlett Solo USB', kind: 'usb', stereo: false, current: false, gainSettable: true, gain: 0.7 };

describe('inputInUse', () => {
  it('is the chosen microphone when it is plugged in', () => {
    expect(inputInUse([phone, headset, usb], 'USB-1')).toBe(usb);
  });

  it("falls back to the phone's own choice, then the first listed", () => {
    expect(inputInUse([phone, headset], 'USB-1')).toBe(headset);
    expect(inputInUse([phone, headset], null)).toBe(headset);
    expect(inputInUse([phone, { ...usb, current: false }], null)).toBe(phone);
    expect(inputInUse([], 'USB-1')).toBeNull();
  });
});

describe('stereoOffered', () => {
  it("is only for the iPhone's own microphone, where it can", () => {
    expect(stereoOffered(phone)).toBe(true);
    expect(stereoOffered({ ...phone, stereo: false })).toBe(false);
    expect(stereoOffered({ ...usb, stereo: true })).toBe(false);
    expect(stereoOffered(null)).toBe(false);
  });
});

describe('input level', () => {
  it('is offered only where the phone can set it', () => {
    expect(gainOffered(usb)).toBe(true);
    expect(gainOffered(phone)).toBe(false);
    expect(gainOffered(null)).toBe(false);
  });

  it("is the level set here, or the phone's own", () => {
    expect(inputGainOf({ inputGains: {} }, usb)).toBe(0.7);
    expect(inputGainOf({ inputGains: { 'USB-1': 0.3 } }, usb)).toBe(0.3);
    expect(inputGainOf({ inputGains: {} }, phone)).toBe(1);
  });
});

describe('nativeInputOptions', () => {
  it("tells the engine the choice as it is, '' for the phone's own", () => {
    expect(nativeInputOptions(DEFAULT_SETTINGS)).toEqual({ uid: '', stereo: false, raw: false, gains: {} });
    expect(nativeInputOptions({ ...DEFAULT_SETTINGS, input: 'USB-1', stereo: true, rawInput: true, inputGains: { 'USB-1': 0.5 } })).toEqual({
      uid: 'USB-1',
      stereo: true,
      raw: true,
      gains: { 'USB-1': 0.5 },
    });
  });
});
