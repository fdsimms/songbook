import { describe, expect, it } from 'vitest';
import { sampleSong } from '../../src/core/sampleSong';
import { mixRefusal, NO_TRACKS_TO_MIX, shareOffer } from '../../src/core/shareOffer';
import { newSong } from '../../src/core/song';
import type { Take } from '../../src/core/types';

const now = new Date(2026, 11, 23, 12);
const take = (id: string, at: Date, reference = false) => ({ id, name: id, file: `audio/${id}.m4a`, duration: 3, recordedAt: at.toISOString(), notes: '', ...(reference ? { reference: true } : {}) }) as unknown as Take;

describe('shareOffer', () => {
  it('says why nothing in an empty song can be sent', () => {
    const offer = shareOffer(newSong('Empty', now));
    expect(offer.words).toMatch(/no words yet/);
    expect(offer.mix).toBe(NO_TRACKS_TO_MIX);
    expect(offer.takes).toEqual([]);
  });

  it('offers the words, and takes newest first without the reference', () => {
    const song = { ...newSong('Song', now), lyrics: 'La', takes: [take('a', new Date(2026, 11, 1)), take('b', new Date(2026, 11, 3)), take('r', new Date(2026, 11, 5), true)] };
    expect(shareOffer(song).words).toBeNull();
    expect(shareOffer(song).takes.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('has the same reasons the mix itself gives', () => {
    // The sample song's tracks have notes and no recording of them yet.
    expect(mixRefusal(sampleSong(now))).toBe(NO_TRACKS_TO_MIX);
  });
});
