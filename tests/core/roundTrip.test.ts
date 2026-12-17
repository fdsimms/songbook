import { describe, expect, it } from 'vitest';
import { readMidiFile, TICKS_PER_QUARTER } from '../../src/core/midiFile';
import { stemName } from '../../src/core/mixdown';
import { onNewTracks, sentStem, stemFileCount, tempoFile, tempoFileName, tempoMidi, trackNameOfFile } from '../../src/core/roundTrip';
import { editSong, newSong } from '../../src/core/song';
import type { Section, Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);

function take(id: string, name: string, duration = 221): Take {
  return { id, file: `audio/${id}.wav`, name, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

const section = (id: string, name: string, start: number, end: number): Section => ({ id, name, start, end });

/** The markers in a format 0 file: each name and its tick, read straight from the bytes. */
function markers(bytes: Uint8Array): [string, number][] {
  const out: [string, number][] = [];
  let at = 22; // Past the header (14) and the track's tag and length (8).
  let tick = 0;
  const varLength = () => {
    let v = 0;
    for (;;) {
      const b = bytes[at++];
      v = (v << 7) | (b & 0x7f);
      if (!(b & 0x80)) return v;
    }
  };
  while (at < bytes.length) {
    tick += varLength();
    const status = bytes[at++];
    if (status === 0xff) {
      const type = bytes[at++];
      const length = varLength();
      if (type === 0x06) out.push([new TextDecoder().decode(bytes.slice(at, at + length)), tick]);
      at += length;
      if (type === 0x2f) break;
    } else {
      at += 2; // A note on or off: two data bytes.
    }
  }
  return out;
}

describe('the tempo and sections file', () => {
  const base = newSong('Kitchen Floor', NOW);

  it('says what it holds: the tempo, the time signature and the sections', () => {
    const song = { ...editSong(base, { bpm: 92 }, NOW), sections: [section('a', 'Verse', 0, 20)] };
    expect(tempoFile(song)).toEqual({
      label: 'Tempo and sections',
      note: 'A MIDI file with the tempo (92), time signature (4/4), and each section as a marker. In Logic, import it first and choose to import its tempo.',
    });
  });

  it('says only the tempo when there are no sections, and only the sections when there is no tempo', () => {
    expect(tempoFile({ ...base, bpm: 92.5, beatsPerBar: 4, beatUnit: 4 })?.note).toBe('A MIDI file with the tempo (92.5) and time signature (4/4). In Logic, import it first and choose to import its tempo.');
    // Counted the way the song is felt, as the tempo field counts it: 138 eighths in 6/8 is 46 dotted quarters.
    expect(tempoFile({ ...base, bpm: 138, beatsPerBar: 6, beatUnit: 8 })?.note).toBe('A MIDI file with the tempo (46 dotted quarters a minute) and time signature (6/8). In Logic, import it first and choose to import its tempo.');
    expect(tempoFile({ ...base, bpm: null, sections: [section('a', 'Verse', 0, 20)] })?.label).toBe('Sections');
  });

  it("says which bar the song's bar 1 is in Logic when bar 1 starts after the song's start", () => {
    const song = editSong(base, { bpm: 120, barOne: 0.75 }, NOW);
    expect(tempoFile(song)?.note).toBe(
      "A MIDI file with the tempo (120) and time signature (4/4). In Logic, import it first and choose to import its tempo. It starts with a short bar for the time before bar 1, so the song's bar 1 is bar 2 in Logic.",
    );
  });

  it('is not offered with neither a tempo nor a section', () => {
    expect(tempoFile({ ...base, bpm: null, sections: [] })).toBeNull();
  });

  it("puts each section's marker on its bar, named as Share names sections", () => {
    // At 120 a beat is half a second, so a bar of 4/4 is two seconds.
    const song = { ...base, bpm: 120, beatsPerBar: 4, sections: [section('a', 'Verse', 0, 16), section('b', 'Chorus', 16, 32), section('c', 'Verse', 32, 48)] };
    const bytes = tempoMidi(song);
    expect(markers(bytes)).toEqual([
      ['Verse', 0],
      ['Chorus', 32 * TICKS_PER_QUARTER],
      ['Verse 2', 64 * TICKS_PER_QUARTER],
    ]);
    // It holds no notes, and reads as a MIDI file.
    expect(readMidiFile(bytes).notes).toEqual([]);
  });

  it('is named after the song, beside its stems', () => {
    expect(tempoFileName('Kitchen Floor')).toBe('Kitchen Floor - Tempo and sections');
    expect(tempoFileName('A/B')).toBe('A-B - Tempo and sections');
    expect(tempoFileName('x'.repeat(100)).length).toBeLessThanOrEqual(80);
  });
});

describe('files coming back', () => {
  it("knows the song's own stems, as recorded ones and Logic's copies included", () => {
    expect(sentStem(`${stemName('Kitchen Floor', 1, 'Vocals')}.wav`, 'Kitchen Floor')).toBe(true);
    expect(sentStem('Kitchen Floor - 02 Acoustic (as recorded).wav', 'Kitchen Floor')).toBe(true);
    expect(sentStem('kitchen floor - 03 Bass.aif', 'Kitchen Floor')).toBe(true);
    expect(sentStem('Electric.wav', 'Kitchen Floor')).toBe(false);
    expect(sentStem('Porch Light - 01 Vocals.wav', 'Kitchen Floor')).toBe(false);
    // A title with characters a pattern would read as its own.
    expect(sentStem('Why (Not?) - 01 Keys.wav', 'Why (Not?)')).toBe(false);
    expect(sentStem('Why (Not-) - 01 Keys.wav', 'Why (Not?)')).toBe(true);
  });

  it('knows the stems of a song with a long title, named with it cut and, sent before, whole', () => {
    const title = 'The Long Way Home From The Harbor Lights On A Wednesday Night In November Again';
    expect(sentStem(`${stemName(title, 2, 'Guitar')}.wav`, title)).toBe(true);
    expect(trackNameOfFile(`${stemName(title, 2, 'Guitar')}.wav`, title)).toBe('Guitar');
    expect(sentStem(`${title} - 03 Bass.wav`, title)).toBe(true);
    expect(tempoFileName(title)).toBe(`${title.slice(0, 54)} - Tempo and sections`);
  });

  it("names a track after its file, without the song's title and number", () => {
    expect(trackNameOfFile('Electric.wav', 'Kitchen Floor')).toBe('Electric');
    expect(trackNameOfFile('Kitchen Floor - 01 Vocals.wav', 'Kitchen Floor')).toBe('Vocals');
    expect(trackNameOfFile('.wav', 'Kitchen Floor')).toBe('Imported audio');
  });

  it('puts each take on a new track of its own, whole, from the start of the song', () => {
    const song = onNewTracks(newSong('Kitchen Floor', NOW), [take('a', 'Electric'), take('b', 'Harmony', 200)], NOW);
    expect(song.takes.map((t) => t.id)).toEqual(['a', 'b']);
    expect(song.tracks.map((t) => t.name)).toEqual(['Electric', 'Harmony']);
    expect(song.tracks.map((t) => t.clips.map((c) => [c.takeId, c.start, c.offset, c.length]))).toEqual([[['a', 0, 0, 221]], [['b', 0, 0, 200]]]);
  });
});

describe('how many files Each track shares', () => {
  it('counts each track once, twice for both sounds, and the MIDI file', () => {
    expect(stemFileCount(4, false, false)).toBe(4);
    expect(stemFileCount(4, true, true)).toBe(9);
    // No track picked is nothing to share, MIDI file or not.
    expect(stemFileCount(0, true, true)).toBe(0);
  });
});
