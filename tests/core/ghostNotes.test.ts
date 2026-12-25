import { describe, expect, it } from 'vitest';
import { ghostTracks, outOfSight } from '../../src/core/ghostNotes';
import { pitchToY, rollGeometry } from '../../src/core/noteEntry';
import { newNoteTrack } from '../../src/core/noteTrack';
import type { Note, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 25, 12);
const note = (id: string, pitch: number, start: number): Note => ({ id, pitch, start, length: 0.5, velocity: 90 });
const track = (id: string, name: string, notes: Note[]): Track => ({ ...newNoteTrack(name, NOW), id, notes: { notes } });

describe("another track's notes", () => {
  it('are offered from every other track that has some', () => {
    const guitar = { ...track('g', 'Guitar', []), notes: undefined };
    const tracks = [track('k', 'Keys', [note('a', 60, 0)]), guitar, track('b', 'Bass', [note('b', 36, 0)]), track('e', 'Empty', [])];
    expect(ghostTracks({ tracks }, 'k').map((t) => t.name)).toEqual(['Bass']);
    expect(ghostTracks({ tracks }, 'b').map((t) => t.name)).toEqual(['Keys']);
  });

  it('say which way they are when none can be seen', () => {
    const g = rollGeometry([], 100, 20);
    // The octave from C4 to B4, for the first four seconds.
    const view = { x: 0, y: pitchToY(g, 71), w: 400, h: 240 };
    expect(outOfSight([note('a', 36, 0)], g, view)).toBe('lower');
    expect(outOfSight([note('a', 84, 0)], g, view)).toBe('higher');
    expect(outOfSight([note('a', 36, 0), note('b', 64, 1)], g, view)).toBeNull();
    // One above and one below: there's no one way to go.
    expect(outOfSight([note('a', 36, 0), note('b', 84, 1)], g, view)).toBeNull();
    // It goes by the bars in view, and by the rest where those have none.
    expect(outOfSight([note('a', 36, 0), note('b', 64, 9)], g, view)).toBe('lower');
    expect(outOfSight([note('b', 36, 9)], g, view)).toBe('lower');
    expect(outOfSight([], g, view)).toBeNull();
    // A sliver at the edge isn't seen, and most of a row is.
    expect(outOfSight([note('a', 59, 0)], g, { ...view, h: 248 })).toBe('lower');
    expect(outOfSight([note('a', 59, 0)], g, { ...view, h: 255 })).toBeNull();
  });
});
