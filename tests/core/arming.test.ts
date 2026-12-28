import { describe, expect, it } from 'vitest';
import { armedOn, canArm, canRecordOnto, recordWith } from '../../src/core/arming';
import { newNoteTrack } from '../../src/core/noteTrack';

const keys = newNoteTrack('Keys', new Date(2026, 10, 11, 12));

describe('arming', () => {
  it('gives a Keys track a record button but never a recording of sound', () => {
    expect(canArm(keys)).toBe(true);
    expect(canRecordOnto(keys)).toBe(false);
    expect(armedOn([keys], keys.id)).toEqual({ track: keys, audio: null, keys });
  });

  it('records the armed Keys track from its keyboard, opening it first when needed', () => {
    expect(recordWith(keys, keys.id, false)).toBe('keyboard');
    expect(recordWith(keys, null, false)).toBe('open keyboard');
    expect(recordWith(keys, 'another', true)).toBe('open keyboard');
  });

  it("leaves an open keyboard's Record to a phone when no Keys track is armed", () => {
    expect(recordWith(null, keys.id, false)).toBe('keyboard');
    expect(recordWith(null, keys.id, true)).toBe('microphone');
    expect(recordWith(null, null, false)).toBe('microphone');
  });
});
