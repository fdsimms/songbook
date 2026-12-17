import { describe, expect, it } from 'vitest';
import { fromDb, toDb } from '../../src/core/loudness';
import { applyOverAdvice, loudestOver, OVER_CUT_DB, overAdvice, tallyOver } from '../../src/core/overMix';
import type { Clip, Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);

function clip(id: string, db?: number): Clip {
  return { id, takeId: `take-${id}`, offset: 0, start: 0, length: 4, ...(db === undefined ? {} : { db }) } as Clip;
}
function track(id: string, name: string, volume = 1, clips: Clip[] = []): Track {
  return { id, name, volume, pan: 0, muted: false, solo: false, clips };
}
function song(tracks: Track[]): Song {
  return { tracks } as unknown as Song;
}

describe('the tally of who was loud when the mix went over', () => {
  it('adds each track\'s level at every report, and names the loudest', () => {
    let tally = tallyOver({}, { a: 0.9, b: 0.4 });
    tally = tallyOver(tally, { a: 0.2, b: 0.8 });
    expect(tally.a).toBeCloseTo(1.1);
    expect(tally.b).toBeCloseTo(1.2);
    expect(loudestOver(tally)).toBe('b');
  });

  it('names nobody when no track was heard', () => {
    expect(loudestOver({})).toBeNull();
    expect(loudestOver(tallyOver({}, { a: 0 }))).toBeNull();
  });
});

describe('what to offer for the loudest track', () => {
  it('offers a 3 dB cut when nothing is turned up', () => {
    const s = song([track('a', 'Track 1')]);
    expect(overAdvice(s, 'a')).toMatchObject({ fix: 'cut', label: 'Turn Track 1 down 3 dB', text: 'Track 1 is the loudest when it goes over.' });
  });

  it('offers to take off a clip boost first, naming how much', () => {
    const s = song([track('a', 'Track 1', 1, [clip('c1', 6)])]);
    expect(overAdvice(s, 'a')).toMatchObject({ fix: 'clipBoost', text: 'A clip on Track 1 is turned up 6 dB.', label: 'Set the clip back to 0 dB' });
  });

  it('counts several boosted clips instead of naming one', () => {
    const s = song([track('a', 'Track 1', 1, [clip('c1', 6), clip('c2', 2), clip('c3')])]);
    expect(overAdvice(s, 'a')).toMatchObject({ fix: 'clipBoost', text: '2 clips on Track 1 are turned up.' });
  });

  it('names a track boost when it is the bigger one', () => {
    const s = song([track('a', 'Track 1', fromDb(6), [clip('c1', 2)])]);
    expect(overAdvice(s, 'a')).toMatchObject({ fix: 'trackBoost', text: 'Track 1 is turned up 6 dB.', label: 'Set Track 1 back to 0 dB' });
  });

  it('is nothing for a track that is gone or silent', () => {
    expect(overAdvice(song([]), 'a')).toBeNull();
    expect(overAdvice(song([track('a', 'Track 1', 0)]), 'a')).toBeNull();
  });
});

describe('carrying it out', () => {
  it('turns the track down 3 dB from where it is', () => {
    const s = applyOverAdvice(song([track('a', 'Track 1', fromDb(-2))]), overAdvice(song([track('a', 'Track 1', fromDb(-2))]), 'a')!, NOW);
    expect(toDb(s.tracks[0].volume)).toBeCloseTo(-2 - OVER_CUT_DB, 1);
  });

  it('never goes below the bottom of the volume slider', () => {
    const base = song([track('a', 'Track 1', fromDb(-59))]);
    const s = applyOverAdvice(base, overAdvice(base, 'a')!, NOW);
    expect(toDb(s.tracks[0].volume)).toBeCloseTo(-60, 1);
  });

  it('puts boosted clips back to as recorded, and leaves the others', () => {
    const base = song([track('a', 'Track 1', 1, [clip('c1', 6), clip('c2', -3), clip('c3')])]);
    const s = applyOverAdvice(base, overAdvice(base, 'a')!, NOW);
    expect(s.tracks[0].clips.map((c) => c.db)).toEqual([undefined, -3, undefined]);
  });

  it('sets a boosted track back to 0 dB', () => {
    const base = song([track('a', 'Track 1', fromDb(4))]);
    expect(applyOverAdvice(base, overAdvice(base, 'a')!, NOW).tracks[0].volume).toBe(1);
  });
});
