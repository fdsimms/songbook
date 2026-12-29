import { describe, expect, it } from 'vitest';
import { COMES_BACK_MS, COMES_BACK_TIMES, comesBack, guitarChannel, guitarInput, guitarInputs, guitarNotice, turnsOnItself, type GuitarRoute, wrongInput } from '../../src/core/guitarInput';
import type { InputInfo } from '../../src/core/recordingInput';

const input = (uid: string, kind: InputInfo['kind']): InputInfo => ({ uid, name: uid, kind, stereo: false, current: false, gainSettable: false, gain: 1, channels: 1 });
const phone = input('phone', 'builtIn');
const irig = input('irig', 'usb');
const desk = input('desk', 'usb');
const jack = input('jack', 'headset');
const route = (r: Partial<GuitarRoute> = {}): GuitarRoute => ({ uid: 'irig', name: 'iRig HD X', kind: 'usb', channels: 1, output: 'usb', ...r });

describe('guitarInput', () => {
  it('takes an audio interface by itself, and a headset only when it was picked', () => {
    expect(guitarInput([phone, irig], null)?.uid).toBe('irig');
    expect(guitarInput([phone, jack], null)).toBeNull();
    expect(guitarInput([phone, jack], 'jack')?.uid).toBe('jack');
  });

  it('keeps to the one picked while it is plugged in, else the first interface', () => {
    expect(guitarInput([phone, irig, desk], 'desk')?.uid).toBe('desk');
    expect(guitarInput([phone, irig], 'desk')?.uid).toBe('irig');
  });

  it("never offers the phone's own microphone, which would howl", () => {
    expect(guitarInputs([phone, jack, irig]).map((i) => i.uid)).toEqual(['irig', 'jack']);
    expect(guitarInput([phone], 'phone')).toBeNull();
  });
});

describe('guitarChannel', () => {
  it("is an interface's first input until another is picked", () => {
    expect(guitarChannel({ name: 'Scarlett 2i2', channels: 2 }, undefined)).toBe(0);
    expect(guitarChannel({ name: 'Scarlett 2i2', channels: 2 }, 1)).toBe(1);
  });

  it('goes back to the first when the one picked is not sent any more', () => {
    expect(guitarChannel({ name: 'Scarlett 2i2', channels: 2 }, 5)).toBe(0);
  });

  it("is the third of an iRig that also sends the phone's own sound back", () => {
    expect(guitarChannel({ name: 'iRig HD X', channels: 3 }, undefined)).toBe(2);
    expect(guitarChannel({ name: 'iRig HD X', channels: 1 }, undefined)).toBe(0);
    expect(guitarChannel({ name: 'Another', channels: 3 }, undefined)).toBe(0);
  });
});

describe('turnsOnItself', () => {
  it('comes on with the tab open and its switch on', () => {
    expect(turnsOnItself(irig, { wanted: true, onTab: true, was: null })).toBe(true);
    expect(turnsOnItself(irig, { wanted: false, onTab: true, was: null })).toBe(false);
    expect(turnsOnItself(null, { wanted: true, onTab: true, was: null })).toBe(false);
  });

  it('away from the tab comes back only for the input it was on', () => {
    expect(turnsOnItself(irig, { wanted: true, onTab: false, was: null })).toBe(false);
    expect(turnsOnItself(irig, { wanted: true, onTab: false, was: 'irig' })).toBe(true);
    expect(turnsOnItself(desk, { wanted: true, onTab: false, was: 'irig' })).toBe(false);
  });
});

describe('guitarNotice', () => {
  it('says nothing when all is well', () => {
    expect(guitarNotice(route(), false, 'iPhone')).toBeNull();
  });

  it('puts a clipping input before a late output', () => {
    expect(guitarNotice(route({ output: 'bluetooth' }), true, 'iPhone')).toEqual({ title: 'Too loud', body: 'Turn down the gain on the iRig until this goes away.' });
    expect(guitarNotice(route({ output: 'bluetooth' }), false, 'iPad')?.body).toBe("Bluetooth adds a delay. Use wired headphones or the iPad's speaker.");
    expect(guitarNotice(route({ output: 'airplay' }), false, 'iPhone')?.body).toContain('AirPlay adds a delay.');
  });

  it("calls another maker's interface an interface", () => {
    expect(guitarNotice(route({ name: 'Scarlett 2i2' }), true, 'iPhone')?.body).toBe('Turn down the gain on the interface until this goes away.');
  });
});

describe('wrongInput', () => {
  it('refuses another microphone than the one asked for', () => {
    expect(wrongInput({ uid: irig.uid, name: irig.name }, irig)).toBeNull();
    expect(wrongInput({ uid: phone.uid, name: phone.name }, irig)).toContain(`The ${phone.name} is being used instead of the ${irig.name}.`);
    expect(wrongInput({ uid: '', name: '' }, irig)).toMatch(/^Another microphone is/);
  });
});

describe('comesBack', () => {
  it('gives up on one iOS keeps stopping, and tries again later', () => {
    const now = 100_000;
    const often = Array.from({ length: COMES_BACK_TIMES }, (_, i) => now - i * 1000);
    expect(comesBack([], now)).toBe(true);
    expect(comesBack(often.slice(1), now)).toBe(true);
    expect(comesBack(often, now)).toBe(false);
    expect(comesBack(often, now + COMES_BACK_MS)).toBe(true);
  });
});
