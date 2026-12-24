import { describe, expect, it } from 'vitest';
import { DRUM_SOUNDS, HIT_VELOCITY, PLAIN_GAIN, STANDARD_NOTE, STARTING_ROWS, bankOf, drumNoteName, hitSize, levelOfVelocity, loudnessVelocity, noteOf, padBanks, padRows, rowFields, rowGain, rowHeard, rowsField, soundOfNote, velocityLoudness } from '../../src/core/drumRows';

describe('notes', () => {
  it('gives each row a usual note of its own, and a set one instead', () => {
    expect(new Set(Object.values(STANDARD_NOTE)).size).toBe(DRUM_SOUNDS.length);
    expect(noteOf({}, 'kick')).toBe(36);
    expect(noteOf({ rows: { kick: { note: 24 } } }, 'kick')).toBe(24);
    for (const s of DRUM_SOUNDS) expect(drumNoteName(STANDARD_NOTE[s]), s).toBeTruthy();
  });

  it('covers every note once with its banks, the lowest four of a bank along the bottom', () => {
    const banks = padBanks();
    const all = banks.flatMap((b) => padRows(b).flat()).sort((a, b) => a - b);
    expect(all).toEqual(Array.from({ length: 128 }, (_, i) => i));
    expect(banks[bankOf(42)]).toEqual({ from: 36, to: 51 });
    expect(padRows(banks[bankOf(36)])).toEqual([[48, 49, 50, 51], [44, 45, 46, 47], [40, 41, 42, 43], [36, 37, 38, 39]]);
  });

  it("finds the row a MIDI pad plays: only a row's own note on an app, the usual ones on the kit", () => {
    const drums = { rows: { snare: { note: 60 } } };
    expect(soundOfNote(drums, STARTING_ROWS, 60, true)).toBe('snare');
    expect(soundOfNote(drums, STARTING_ROWS, 38, true)).toBeNull();
    expect(soundOfNote(drums, STARTING_ROWS, 38, false)).toBe('snare');
    expect(soundOfNote({}, STARTING_ROWS, 54, false)).toBeNull();
  });
});

describe('mute, solo and loudness', () => {
  it('lets a solo win over mutes', () => {
    expect(rowHeard({}, 'kick')).toBe(true);
    expect(rowHeard({ rows: { kick: { muted: true } } }, 'kick')).toBe(false);
    const solo = { rows: { kick: { solo: true, muted: true } } };
    expect(rowHeard(solo, 'kick')).toBe(true);
    expect(rowHeard(solo, 'hat')).toBe(false);
    expect(rowGain({ rows: { hat: { db: -6 } } }, 'hat')).toBeCloseTo(0.501, 3);
  });
});

describe("a hit's loudness", () => {
  it('goes through the plain and louder hits as they always sounded, rising all the way', () => {
    expect(velocityLoudness(HIT_VELOCITY[1])).toBeCloseTo(PLAIN_GAIN, 10);
    expect(velocityLoudness(HIT_VELOCITY[2])).toBe(1);
    for (let v = 1; v < 127; v++) {
      expect(velocityLoudness(v + 1)).toBeGreaterThan(velocityLoudness(v));
      expect(hitSize(v + 1)).toBeGreaterThanOrEqual(hitSize(v));
      expect(loudnessVelocity(velocityLoudness(v))).toBe(v);
    }
  });

  it('fills the square for a loud hit and about half of it for a plain one', () => {
    expect([hitSize(127), hitSize(HIT_VELOCITY[2]), hitSize(HIT_VELOCITY[1])]).toEqual([1, 1, 0.52]);
    expect(hitSize(1)).toBeGreaterThan(0.25);
  });

  it('holds what an app is told to what MIDI has', () => {
    expect(loudnessVelocity(4)).toBe(127);
    expect(loudnessVelocity(0)).toBe(1);
    expect([levelOfVelocity(88), levelOfVelocity(103), levelOfVelocity(104), levelOfVelocity(120)]).toEqual([1, 1, 2, 2]);
  });
});

describe('what is kept', () => {
  it('drops what is as a row starts, and what makes no sense', () => {
    expect(rowFields({ note: 36, muted: false, db: 0, shown: true }, 'kick')).toBeNull();
    expect(rowFields({ note: 200, db: 99 }, 'kick')).toEqual({ db: 6 });
    expect(rowFields({ shown: true, db: -2.2 }, 'shaker')).toEqual({ shown: true, db: -2 });
    expect(rowsField({ kick: { note: 36 }, cowbell: { db: 3 }, hat: 'x' })).toEqual({});
    expect(rowsField(null)).toEqual({});
  });
});
