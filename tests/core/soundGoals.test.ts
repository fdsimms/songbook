import { describe, expect, it } from 'vitest';
import { GOALS, goalFor, goalParts } from '../../src/core/soundGoals';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import type { Song } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const now = new Date(2026, 11, 15, 12);

function band(): Song {
  let song = newSong('Golden Amber Shimmer', now);
  song = addTrack(song, { ...newTrack('Vocals', now), id: 'vox' }, now);
  song = addTrack(song, { ...newTrack('Bass', now), id: 'bass' }, now);
  return { ...song, sections: [{ id: 'c1', name: 'Chorus', start: 0, end: 30 }] };
}

describe('goalFor', () => {
  it('finds a goal from the start of one of its words', () => {
    expect(goalFor('mud', band())?.id).toBe('muddy');
    expect(goalFor('harsh', band())?.id).toBe('harsh');
    expect(goalFor('vocal buried', band())?.id).toBe('vocalBuried');
  });

  it("leaves a track's or a section's name, and an effect's, to the search", () => {
    expect(goalFor('bass', band())).toBeNull();
    expect(goalFor('chorus', band())).toBeNull();
    expect(goalFor('reverb', band())).toBeNull();
  });

  it('needs every word to fit, and three letters of each', () => {
    expect(goalFor('muddy zebra', band())).toBeNull();
    expect(goalFor('mu', band())).toBeNull();
  });
});

describe('goalParts', () => {
  it("opens each control to try on the picked track, under the goal, the first saying why and what to listen for", () => {
    const parts = goalParts('muddy', band(), 'vox');
    const muddy = GOALS.find((g) => g.id === 'muddy')!;
    expect(parts.map((p) => p.title)).toEqual(['Cut low rumble', 'EQ', 'Song reverb', 'Volume', 'Check the mix']);
    expect(parts[0]).toMatchObject({ kind: 'control', context: 'It sounds muddy or boomy', target: { tab: 'layers', open: { kind: 'effect', track: 'vox', effect: 'eq' } }, explain: { why: muddy.why, listen: muddy.listen } });
    expect(parts[1].explain).toBeUndefined();
    expect(parts[3].target).toEqual({ tab: 'layers', open: { kind: 'track', id: 'vox' } });
    expect(parts[4].subtitle).toBe('Looks for tracks crowding each other and ringing');
  });

  it("searches for an effect with no track picked, and leaves out the track panel's controls", () => {
    const parts = goalParts('muddy', band(), null);
    expect(parts.map((p) => p.title)).toEqual(['Cut low rumble', 'EQ', 'Song reverb', 'Check the mix']);
    expect(parts[0].target).toEqual({ search: 'EQ' });
  });

  it('changes nothing: every result only opens or searches', () => {
    for (const g of GOALS) for (const p of goalParts(g.words[0], band(), 'vox')) expect(p.target).toSatisfy((t: object) => 'tab' in t || 'search' in t);
  });
});

describe('Real room', () => {
  it('opens on the picked track for space, and searches for it with none picked', () => {
    const s = songInARoom();
    const space = (picked: string | null) => goalParts('space', s, picked);
    expect(JSON.stringify(space('v'))).toContain('Real room');
    expect(GOALS.filter((g) => g.try.some((t) => t.control === 'realRoom')).map((g) => g.id).sort()).toEqual(['lofi', 'space']);
  });
});
