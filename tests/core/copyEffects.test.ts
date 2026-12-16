import { describe, expect, it } from 'vitest';
import { copySources, copyTitle, copyableEffects, effectsCopied } from '../../src/core/copyEffects';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { newTrack } from '../../src/core/song';
import type { Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const track = (id: string, effects?: Track['effects']): Track => ({ ...newTrack(id, NOW), id, ...(effects ? { effects } : {}) });
const guitar = track('guitar', {
  ...DEFAULT_EFFECTS,
  filter: { ...DEFAULT_EFFECTS.filter, on: true, brightness: 0.8 },
  saturation: { on: true, amount: 0.7 },
});
const room = track('room', { ...DEFAULT_EFFECTS, echo: { ...DEFAULT_EFFECTS.echo, on: true } });

describe('copying effects from another track', () => {
  it('offers the effects that are on, in the order they play', () => {
    expect(copyableEffects(guitar)).toEqual(['saturation', 'filter']);
    expect(copyableEffects({ ...guitar, effectOrder: ['filter', 'saturation'] }).slice(0, 2)).toContain('filter');
    expect(copyableEffects(track('dry'))).toEqual([]);
  });

  it('offers other tracks with something on, never itself or a reference', () => {
    const reference = { ...guitar, id: 'ref', reference: true as const };
    expect(copySources([guitar, room, track('dry'), reference], room).map((t) => t.id)).toEqual(['guitar']);
  });

  it('copies only the effects picked and leaves the rest of the track as it was', () => {
    const next = effectsCopied(room, guitar, ['filter']);
    expect(next.filter).toEqual(guitar.effects!.filter);
    expect(next.echo).toEqual(room.effects!.echo);
    expect(next.saturation.on).toBe(false);
  });

  it('copies the settings, not the same object', () => {
    expect(effectsCopied(room, guitar, ['filter']).filter).not.toBe(guitar.effects!.filter);
  });

  it('names what the button copies', () => {
    expect(copyTitle([])).toBe('Copy effects');
    expect(copyTitle(['filter'])).toBe('Copy Filter');
    expect(copyTitle(['filter', 'saturation'])).toBe('Copy 2 effects');
  });
});
