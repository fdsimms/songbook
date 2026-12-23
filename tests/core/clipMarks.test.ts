import { describe, expect, it } from 'vitest';
import { clipMarks, FROM_THE_BOTTOM } from '../../src/core/clipMarks';
import { DRUM_SOUNDS } from '../../src/core/drumRows';
import type { Track } from '../../src/core/types';
import { demoSong } from '../../src/state/demo';

const song = demoSong(new Date(2026, 11, 23, 12));
const drums = song.tracks.find((t) => t.drums)!;
const notes = (list: [pitch: number, start: number, length: number][]): Track => ({
  ...drums,
  drums: undefined,
  notes: { voice: 'piano', notes: list.map(([pitch, start, length], i) => ({ id: String(i), pitch, start, length, velocity: 90 })) } as Track['notes'],
});

describe('clipMarks', () => {
  it('has a row for every drum sound', () => {
    expect([...FROM_THE_BOTTOM].sort()).toEqual([...DRUM_SOUNDS].sort());
  });

  it("shows a drum clip's hits as dots, the kick at the bottom, from the clip's own start", () => {
    const all = clipMarks(song, drums, { start: 0, length: 8 });
    expect(all.length).toBeGreaterThan(8);
    expect(all.every((m) => m.length === 0 && m.at >= 0 && m.at < 8 && m.height >= 0 && m.height <= 1)).toBe(true);
    expect(all.find((m) => m.at === 0)!.height).toBe(0);
    const later = clipMarks(song, drums, { start: 4, length: 4 });
    expect(later).toHaveLength(all.filter((m) => m.at >= 4 - 1e-6).length);
  });

  it("shows notes as lines, higher for a higher pitch, cut at the clip's edges", () => {
    const marks = clipMarks(song, notes([[60, 0, 2], [72, 3, 2]]), { start: 1, length: 3 });
    expect(marks).toEqual([
      { at: 0, length: 1, height: 0 },
      { at: 2, length: 1, height: 1 },
    ]);
  });

  it('keeps notes near one pitch near the middle', () => {
    for (const m of clipMarks(song, notes([[60, 0, 1], [61, 1, 1]]), { start: 0, length: 2 })) expect(Math.abs(m.height - 0.5)).toBeLessThan(0.1);
  });

  it('is empty for a track with nothing in it', () => {
    expect(clipMarks(song, notes([]), { start: 0, length: 8 })).toEqual([]);
  });
});
