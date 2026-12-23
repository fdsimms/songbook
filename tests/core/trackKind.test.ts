import { describe, expect, it } from 'vitest';
import { trackKindOf, trackPictureOf } from '../../src/core/trackKind';

describe('trackKindOf', () => {
  it('names a group, drums, a synth track and an audio track', () => {
    expect(trackKindOf({ isGroup: true })).toBe('group');
    expect(trackKindOf({ drums: {} as never })).toBe('drums');
    expect(trackKindOf({ notes: {} as never })).toBe('synth');
    expect(trackKindOf({})).toBe('audio');
  });
});

describe('trackPictureOf', () => {
  const picture = (name: string, extra = {}) => trackPictureOf({ name, ...extra });
  it('goes by what the app makes the track from before its name', () => {
    expect(picture('Guitar beat', { drums: {} as never })).toBe('drums');
    expect(picture('Vocal chords', { notes: {} as never })).toBe('synth');
    expect(picture('Vocals', { isGroup: true })).toBe('group');
    expect(picture('Guitar', { reference: true })).toBe('reference');
  });
  it('reads what a recording is of from its name', () => {
    expect(picture('Guitar')).toBe('guitar');
    expect(picture('Lead guitar')).toBe('guitar');
    expect(picture('Vocal')).toBe('voice');
    expect(picture('Lead vocal')).toBe('voice');
    expect(picture('Backing vocals')).toBe('voices');
    expect(picture('Harmony')).toBe('voices');
    expect(picture('Piano, take 2')).toBe('keys');
    expect(picture('Shaker')).toBe('drums');
    expect(picture('Synth of Guitar, take 1')).toBe('keys');
  });
  it('is a waveform for a name that says nothing', () => {
    expect(picture('Track 3')).toBe('audio');
    expect(picture('Bassoon')).toBe('audio');
  });
});
