import { describe, expect, it } from 'vitest';
import { asInstrument, setNoteInstrument } from '../../src/core/instruments';
import { notePlan } from '../../src/core/noteSound';
import { newNoteTrack } from '../../src/core/noteTrack';
import { newSong } from '../../src/core/song';
import { beatPosition, nativeBeat } from '../../src/core/songBeat';
import { nativeWholeMix } from '../../src/core/wholeMix';

const NOW = new Date(2026, 11, 23, 12);

describe('the tempo plugins are told', () => {
  it('is in quarter notes, whatever note the song counts', () => {
    expect(nativeBeat({ bpm: 120, beatsPerBar: 4 })).toEqual({ tempo: 120, beats: 4, unit: 4, barOne: 0 });
    expect(nativeBeat({ bpm: 180, beatsPerBar: 6, beatUnit: 8, barOne: 0.5 })).toEqual({ tempo: 90, beats: 6, unit: 8, barOne: 0.5 });
  });

  it('is nothing without a tempo', () => {
    expect(nativeBeat({ bpm: null, beatsPerBar: 4 })).toBeNull();
    expect(nativeBeat({})).toBeNull();
  });

  it('goes to the engine with everything that plays or mixes the song, stems and merges included', () => {
    const song = { ...newSong('Song', NOW), bpm: 100 };
    for (const use of ['mix', 'stems', 'none'] as const) expect(nativeWholeMix(song, use).beat?.tempo).toBe(100);
  });
});

describe('where in the song a plugin is told it is', () => {
  // The same numbers as modules/song-audio/check/main.swift, which runs the Swift.
  const beat = { tempo: 90, beats: 6, unit: 8, barOne: 0.5 };

  it('counts quarter notes from bar 1, with bars as long as the time signature makes them', () => {
    expect(beatPosition(beat, 4.5)).toEqual({ at: 6, bar: 6 });
    expect(beatPosition(beat, 4)).toEqual({ at: 5.25, bar: 3 });
  });

  it('is negative before bar 1', () => {
    expect(beatPosition(beat, 0)).toEqual({ at: -0.75, bar: -3 });
  });
});

describe("a Keys track's sound", () => {
  it('is made again when the tempo changes on an instrument, and not on a Tinpan sound', () => {
    const slow = nativeBeat({ bpm: 90, beatsPerBar: 4 });
    const fast = nativeBeat({ bpm: 120, beatsPerBar: 4 });
    const song = { ...newSong('Song', NOW), tracks: [{ ...newNoteTrack('Keys', NOW), id: 'k', notes: { notes: [{ id: 'a', pitch: 60, start: 0, length: 1, velocity: 90 }], voice: 'piano' as const } }] };
    const key = (t: (typeof song.tracks)[number], beat: typeof slow) => notePlan(t, beat)!.key;
    expect(key(song.tracks[0], slow)).toBe(key(song.tracks[0], fast));
    const on = setNoteInstrument(song, 'k', asInstrument({ type: 'aumu', subtype: 'fldE', manufacturer: 'Hllw', name: 'Field Electric', maker: 'Hollow Audio' }, undefined, 'i1'), NOW);
    expect(notePlan(on.tracks[0], slow)!.key).not.toBe(notePlan(on.tracks[0], fast)!.key);
    expect(notePlan(on.tracks[0], slow)!.beat).toEqual(slow);
  });
});
