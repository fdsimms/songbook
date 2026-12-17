import { describe, expect, it } from 'vitest';
import { trackKindOf } from '../../src/core/trackKind';

describe('trackKindOf', () => {
  it('names a group, drums, a synth track and an audio track', () => {
    expect(trackKindOf({ isGroup: true })).toBe('group');
    expect(trackKindOf({ drums: {} as never })).toBe('drums');
    expect(trackKindOf({ notes: {} as never })).toBe('synth');
    expect(trackKindOf({})).toBe('audio');
  });
});
