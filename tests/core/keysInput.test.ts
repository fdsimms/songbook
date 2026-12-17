import { describe, expect, it } from 'vitest';
import { DEFAULT_BASE, PLAYING_KEYS, TYPED_VELOCITIES, TypedKeys, followLetters, letterLabels, midiLine, midiMessage } from '../../src/core/keysInput';
import { SCREEN_VELOCITY, keyboardLayout, MIN_WHITE_KEY } from '../../src/core/playKeys';

describe('playing the keys with a computer keyboard', () => {
  it('plays a piano laid out on the letters, from middle C', () => {
    const t = new TypedKeys();
    const pitch = (k: string) => {
      const p = t.down(k).on?.pitch;
      t.up(k);
      return p;
    };
    expect(['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';', "'"].map(pitch)).toEqual(
      Array.from({ length: 18 }, (_, i) => DEFAULT_BASE + i),
    );
    expect(pitch('q')).toBeUndefined();
    expect(t.down('a').on?.velocity).toBe(SCREEN_VELOCITY);
  });

  it('plays a held letter once, however long the key repeats', () => {
    const t = new TypedKeys();
    expect(t.down('a').on).toBeDefined();
    expect(t.down('a')).toEqual({});
    expect(t.up('a')).toEqual({ off: 60 });
    expect(t.up('a')).toEqual({});
  });

  it('moves an octave with Z and X, and lets a held letter go of the note it started', () => {
    const t = new TypedKeys();
    t.down('d');
    expect(t.down('x')).toEqual({ moved: true });
    expect(t.up('d')).toEqual({ off: 64 });
    expect(t.down('d').on?.pitch).toBe(76);
    t.up('d');
    t.down('z');
    t.down('z');
    expect(t.down('a').on?.pitch).toBe(48);
  });

  it('stops at the ends of MIDI, saying nothing moved', () => {
    const t = new TypedKeys();
    for (let i = 0; i < 12; i++) t.down('x');
    expect(t.down('x')).toEqual({});
    expect(t.range.high).toBeLessThanOrEqual(127);
    expect(t.range.low % 12).toBe(0);
    for (let i = 0; i < 12; i++) t.down('z');
    expect(t.base).toBe(0);
    expect(t.down('z')).toEqual({});
  });

  it('plays softer with C and louder with V, within the steps', () => {
    const t = new TypedKeys();
    t.down('c');
    expect(t.down('a').on?.velocity).toBe(TYPED_VELOCITIES[TYPED_VELOCITIES.indexOf(SCREEN_VELOCITY) - 1]);
    for (let i = 0; i < 10; i++) t.down('c');
    expect(t.softest).toBe(true);
    for (let i = 0; i < 10; i++) t.down('v');
    expect(t.loudest).toBe(true);
    expect(t.velocity).toBe(127);
  });

  it('lets every held letter go at once', () => {
    const t = new TypedKeys();
    t.down('a');
    t.down('g');
    expect(t.release().sort()).toEqual([60, 67]);
    expect(t.up('a')).toEqual({});
  });

  it('moves the letters with the keyboard an octave at a time', () => {
    const t = new TypedKeys();
    t.shift(-1);
    expect(t.base).toBe(48);
    t.shift(1);
    t.shift(1);
    expect(t.base).toBe(72);
  });

  it('takes every key it plays with from the shortcuts, and only those', () => {
    expect(new Set(PLAYING_KEYS).size).toBe(22);
    expect(PLAYING_KEYS).not.toContain('m');
    expect(PLAYING_KEYS).toContain('s');
  });

  it('prints each letter on the key it plays', () => {
    const labels = letterLabels(48);
    expect(labels.get(48)).toBe('A');
    expect(labels.get(49)).toBe('W');
    expect(labels.get(65)).toBe("'");
    expect(labels.has(66)).toBe(false);
  });
});

describe('keeping the letters in view', () => {
  const inView = (low: number, whites: number, base: number) => {
    const l = keyboardLayout(whites * MIN_WHITE_KEY, followLetters(low, whites, base));
    return l.low <= base && l.high >= base + 17;
  };

  it('leaves the keys where they are while the letters are on them', () => {
    expect(followLetters(48, 22, 60)).toBe(48);
    expect(followLetters(60, 11, 60)).toBe(60);
  });

  it('moves the keys the least way to bring the letters back', () => {
    expect(followLetters(48, 11, 60)).toBe(60);
    expect(followLetters(48, 15, 72)).toBe(72);
    expect(followLetters(72, 15, 48)).toBe(48);
    expect(inView(0, 22, 96)).toBe(true);
  });

  it('starts on the letters when there are too few keys for all of them', () => {
    expect(followLetters(36, 8, 60)).toBe(60);
  });
});

describe('a MIDI keyboard', () => {
  it('reads notes on any channel, a note on at no velocity as a note off', () => {
    expect(midiMessage(0x93, 60, 100)).toEqual({ kind: 'on', pitch: 60, velocity: 100 });
    expect(midiMessage(0x90, 60, 0)).toEqual({ kind: 'off', pitch: 60 });
    expect(midiMessage(0x8f, 61, 64)).toEqual({ kind: 'off', pitch: 61 });
  });

  it('reads the sustain pedal and all notes off, and ignores the rest', () => {
    expect(midiMessage(0xb0, 64, 127)).toEqual({ kind: 'pedal', down: true });
    expect(midiMessage(0xb0, 64, 63)).toEqual({ kind: 'pedal', down: false });
    expect(midiMessage(0xb0, 123, 0)).toEqual({ kind: 'allOff' });
    // Reset all controllers lifts a pedal left down.
    expect(midiMessage(0xb3, 121, 0)).toEqual({ kind: 'pedal', down: false });
    expect(midiMessage(0xb0, 1, 90)).toBeNull();
    expect(midiMessage(0xe0, 0, 64)).toBeNull();
    expect(midiMessage(0xc0, 5, 0)).toBeNull();
  });

  it('names the keyboards playing', () => {
    expect(midiLine([])).toBeNull();
    expect(midiLine(['KeyStep 37'])).toBe('Playing from KeyStep 37');
    expect(midiLine(['KeyStep 37', 'nanoKEY2', 'KeyStep 37'])).toBe('Playing from KeyStep 37 and nanoKEY2');
    expect(midiLine(['A', 'B', 'C'])).toBe('Playing from 3 MIDI keyboards');
  });
});
