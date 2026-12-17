import { describe, expect, it } from 'vitest';
import { MidiFileError, TICKS_PER_QUARTER, bringInMidi, broughtInLines, meterLine, notesBeforeStart, notesFromMidi, pickupOf, quarterSeconds, readMidiFile, writeMidiFile } from '../../src/core/midiFile';
import { newNoteTrack } from '../../src/core/noteTrack';
import { addTrack, newSong } from '../../src/core/song';
import type { Note } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const note = (pitch: number, start: number, length: number, velocity = 100): Note => ({ id: `n${pitch}-${start}`, pitch, start, length, velocity });
const shape = (ns: readonly { pitch: number; start: number; length: number; velocity: number }[]) =>
  ns.map((n) => [n.pitch, +n.start.toFixed(4), +n.length.toFixed(4), n.velocity]);

/** A file built by hand: a header, then each track's bytes (delta times included). */
function file(tracks: number[][], division = TICKS_PER_QUARTER, format = 1): Uint8Array {
  const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
  const tag = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
  const out = [...tag('MThd'), ...u32(6), 0, format, 0, tracks.length, (division >> 8) & 0xff, division & 0xff];
  for (const t of tracks) out.push(...tag('MTrk'), ...u32(t.length + 4), ...t, 0, 0xff, 0x2f, 0);
  return new Uint8Array(out);
}

describe('sharing notes as a MIDI file', () => {
  it("comes back as the same notes, on the song's beats", () => {
    const song = { bpm: 90, beatsPerBar: 4 };
    const notes = [note(60, 0, 0.5), note(64, 0.6667, 0.3333, 70), note(67, 2, 1.25, 127)];
    const read = readMidiFile(writeMidiFile(notes, song, 'Keys'));
    expect(read.drums).toBe(0);
    expect(shape(notesFromMidi(read, song, NOW))).toEqual(shape(notes));
    // At the file's own tempo too, since it was written at the song's.
    expect(shape(read.notes)).toEqual(shape(notes));
  });

  it("counts the beat note of the time signature", () => {
    expect(quarterSeconds({ bpm: 120, beatsPerBar: 4 })).toBeCloseTo(0.5);
    expect(quarterSeconds({ bpm: 120, beatsPerBar: 6, beatUnit: 8 })).toBeCloseTo(1);
    expect(quarterSeconds({ bpm: null, beatsPerBar: 4 })).toBeNull();
    const song = { bpm: 120, beatsPerBar: 6, beatUnit: 8 };
    // A note on the second bar of 6/8 at 120 eighths a minute: three seconds in, three quarter notes.
    const read = readMidiFile(writeMidiFile([note(60, 3, 0.5)], song, 'Keys'));
    expect(read.notes[0].quarter).toBeCloseTo(3);
  });

  it("keeps the times in seconds for a song without a tempo", () => {
    const song = { bpm: null, beatsPerBar: 4 };
    const notes = [note(62, 1.2, 0.4)];
    const read = readMidiFile(writeMidiFile(notes, song, 'Keys'));
    expect(shape(notesFromMidi(read, song, NOW))).toEqual(shape(notes));
  });

  it("lets a repeated note go before striking it again", () => {
    const read = readMidiFile(writeMidiFile([note(60, 0, 0.5), note(60, 0.5, 0.5)], { bpm: 120, beatsPerBar: 4 }, 'Keys'));
    expect(read.notes.map((n) => [n.quarter, n.quarters])).toEqual([
      [0, 1],
      [1, 1],
    ]);
  });

  it("names the track and stays a valid file with no notes", () => {
    const bytes = writeMidiFile([], { bpm: 100, beatsPerBar: 3 }, 'Piano idea');
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('MThd');
    expect(new TextDecoder().decode(bytes)).toContain('Piano idea');
    expect(readMidiFile(bytes).notes).toEqual([]);
  });
});

describe('bringing in a MIDI file', () => {
  it("puts the file's bars on the song's bars, whatever the file's tempo", () => {
    // A tempo of 60 quarter notes a minute, then a note on the second beat lasting a beat.
    const bytes = file([[0, 0xff, 0x51, 3, 0x0f, 0x42, 0x40, 0x83, 0x60, 0x90, 60, 100, 0x83, 0x60, 0x80, 60, 0]]);
    const read = readMidiFile(bytes);
    expect(shape(read.notes)).toEqual([[60, 1, 1, 100]]);
    expect(shape(notesFromMidi(read, { bpm: 120, beatsPerBar: 4 }, NOW))).toEqual([[60, 0.5, 0.5, 100]]);
    expect(shape(notesFromMidi(read, { bpm: null, beatsPerBar: 4 }, NOW))).toEqual([[60, 1, 1, 100]]);
  });

  it("follows a tempo change part way through", () => {
    // 120 a minute, a change to 60 at the second beat, then a note on the third beat.
    const bytes = file([[0x83, 0x60, 0xff, 0x51, 3, 0x0f, 0x42, 0x40, 0x83, 0x60, 0x90, 64, 90, 0x83, 0x60, 0x80, 64, 0]]);
    const read = readMidiFile(bytes);
    expect(read.notes[0].quarter).toBe(2);
    expect(read.notes[0].start).toBeCloseTo(1.5);
    expect(read.notes[0].length).toBeCloseTo(1);
  });

  it("reads running status, a note on at no velocity as a note off, and every track of a format 1 file", () => {
    const bytes = file([
      [0, 0xff, 0x03, 4, ...Array.from('Lead', (c) => c.charCodeAt(0))],
      [0, 0x91, 60, 80, 0x83, 0x60, 62, 80, 0, 60, 0, 0x83, 0x60, 62, 0],
      [0, 0xc2, 5, 0, 0xb2, 7, 100, 0, 0xe2, 0, 64, 0, 0x92, 48, 70, 0x87, 0x40, 0x82, 48, 0],
    ]);
    const read = readMidiFile(bytes);
    expect(read.notes.map((n) => [n.pitch, n.quarter, n.quarters, n.velocity])).toEqual([
      [48, 0, 2, 70],
      [60, 0, 1, 80],
      [62, 1, 1, 80],
    ]);
  });

  it("leaves out drum notes on channel 10 and counts them", () => {
    const bytes = file([[0, 0x99, 36, 100, 0x60, 0x89, 36, 0, 0, 0x90, 60, 100, 0x60, 0x80, 60, 0, 0, 0x99, 38, 100, 0x60, 0x89, 38, 0]]);
    const read = readMidiFile(bytes);
    expect(read.notes.map((n) => n.pitch)).toEqual([60]);
    expect(read.drums).toBe(2);
  });

  it("ends a note never let go with its track, and skips system messages", () => {
    const bytes = file([[0, 0xf0, 3, 0x7e, 0x7f, 0xf7, 0, 0x90, 60, 100, 0x87, 0x40, 0xff, 0x01, 2, 0x68, 0x69]]);
    const read = readMidiFile(bytes);
    expect(read.notes.map((n) => [n.pitch, n.quarters])).toEqual([[60, 2]]);
  });

  it("reads a file counted in frames a second", () => {
    // 25 frames a second, 40 ticks a frame: 1000 ticks a second.
    const bytes = file([[0x87, 0x68, 0x90, 60, 100, 0x83, 0x74, 0x80, 60, 0]], ((256 - 25) << 8) | 40);
    const read = readMidiFile(bytes);
    expect(read.notes[0].start).toBeCloseTo(1);
    expect(read.notes[0].length).toBeCloseTo(0.5);
  });

  it("refuses a file that isn't MIDI, or stops part way", () => {
    expect(() => readMidiFile(new TextEncoder().encode('not a midi file at all'))).toThrow(MidiFileError);
    const whole = writeMidiFile([note(60, 0, 1)], { bpm: 120, beatsPerBar: 4 }, 'Keys');
    expect(() => readMidiFile(whole.slice(0, whole.length - 6))).toThrow("The file ends part way through.");
  });

  it("gives each note its own id", () => {
    const read = readMidiFile(writeMidiFile([note(60, 0, 1), note(64, 0, 1)], { bpm: 120, beatsPerBar: 4 }, 'Keys'));
    const ids = notesFromMidi(read, { bpm: 120, beatsPerBar: 4 }, NOW).map((n) => n.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("says what was added, a line each", () => {
    expect(broughtInLines(214, 0, 0, 'verse-idea.mid', 'add')).toEqual(['Added 214 notes from verse-idea.mid.']);
    expect(broughtInLines(214, 0, 0, 'verse-idea.mid', 'replace')).toEqual(['Replaced the notes with 214 notes from verse-idea.mid.']);
    expect(broughtInLines(1, 1, 0, 'a.mid', 'add')).toEqual(['Added 1 note from a.mid.', "1 drum note wasn't added (MIDI channel 10)."]);
    expect(broughtInLines(0, 36, 0, 'beat.mid', 'add')).toEqual(['beat.mid has no notes to add.', "36 drum notes weren't added (MIDI channel 10)."]);
  });

  it("counts only track chunks toward the header's tracks, so an unknown chunk doesn't drop the last track", () => {
    const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
    const tag = (t: string) => Array.from(t, (c) => c.charCodeAt(0));
    const track = (pitch: number) => {
      const body = [0, 0x90, pitch, 100, 0x83, 0x60, 0x80, pitch, 0, 0, 0xff, 0x2f, 0];
      return [...tag('MTrk'), ...u32(body.length), ...body];
    };
    const extra = [...tag('XFIH'), ...u32(3), 1, 2, 3];
    const bytes = new Uint8Array([...tag('MThd'), ...u32(6), 0, 1, 0, 2, (TICKS_PER_QUARTER >> 8) & 0xff, TICKS_PER_QUARTER & 0xff, ...track(60), ...extra, ...track(64)]);
    expect(readMidiFile(bytes).notes.map((n) => n.pitch)).toEqual([60, 64]);
  });

  it('reads the time signatures a file declares', () => {
    // 3/4 (2 is a quarter: 2 to the power 2), then 4/4 at the third bar (one short bar first is a pickup).
    const bytes = file([[0, 0xff, 0x58, 4, 3, 2, 24, 8, 0x96, 0x40, 0xff, 0x58, 4, 4, 2, 24, 8, 0, 0x90, 60, 100, 0x60, 0x80, 60, 0]]);
    expect(readMidiFile(bytes).meters).toEqual([
      { beats: 3, unit: 4 },
      { beats: 4, unit: 4 },
    ]);
    expect(readMidiFile(file([[0, 0x90, 60, 100, 0x60, 0x80, 60, 0]])).meters).toEqual([]);
    // A shared file says the song's own.
    expect(readMidiFile(writeMidiFile([note(60, 0, 1)], { bpm: 120, beatsPerBar: 6, beatUnit: 8 }, 'Keys')).meters).toEqual([{ beats: 6, unit: 8 }]);
  });

  it("says when the file's bars don't line up with the song's, and only then", () => {
    const waltz = { meters: [{ beats: 3, unit: 4 }] };
    expect(meterLine(waltz, { bpm: 120, beatsPerBar: 4 }, 'waltz.mid')).toBe("waltz.mid is in 3/4 and the song is in 4/4. Its notes keep their rhythm, so its bars don't line up with the song's.");
    expect(meterLine(waltz, { bpm: 120, beatsPerBar: 3 }, 'waltz.mid')).toBeNull();
    // 6/8 is three quarter notes a bar too.
    expect(meterLine(waltz, { bpm: 120, beatsPerBar: 6, beatUnit: 8 }, 'waltz.mid')).toBeNull();
    expect(meterLine({ meters: [] }, { bpm: 120, beatsPerBar: 4 }, 'loop.mid')).toBeNull();
    expect(meterLine(waltz, { bpm: null, beatsPerBar: 4 }, 'waltz.mid')).toBeNull();
  });

  it("adds a file's notes to a track's, or puts them in their place", () => {
    const track = newNoteTrack('Keys', NOW);
    const song = addTrack({ ...newSong('Song', NOW), bpm: 120, beatsPerBar: 4 }, { ...track, notes: { notes: [note(48, 0, 1)] } }, NOW);
    const read = readMidiFile(writeMidiFile([note(60, 0, 0.5), note(64, 0.5, 0.5)], song, 'Keys'));
    const pitches = (s: typeof song) => s.tracks.find((t) => t.id === track.id)!.notes!.notes.map((n) => n.pitch);
    expect(pitches(bringInMidi(song, track.id, read, 'add', NOW))).toEqual([48, 60, 64]);
    expect(pitches(bringInMidi(song, track.id, read, 'replace', NOW))).toEqual([60, 64]);
    // A file with no notes leaves the track's alone, even asked to replace them.
    expect(bringInMidi(song, track.id, { notes: [], drums: 3, meters: [], barOne: null }, 'replace', NOW)).toBe(song);
  });
});

describe('a song whose bar 1 starts after its start', () => {
  // 120 BPM in 4/4 with bar 1 at 0.75 s: the time before it is a pickup of about two beats.
  const song = { bpm: 120, beatsPerBar: 4, barOne: 0.75 };

  it('starts the file with a short bar exactly as long, so the bars after line up', () => {
    expect(pickupOf(song)).toEqual({ beats: 2, seconds: 0.75, firstBar: 2 });
    const read = readMidiFile(writeMidiFile([note(60, 0.3, 0.2), note(62, 0.75, 0.5), note(64, 2.75, 0.5)], song, 'Keys'));
    // The song's bar 1 is two quarters in, its bar 2 four after that.
    expect(read.notes.map((n) => +n.quarter.toFixed(3))).toEqual([0.8, 2, 6]);
    // The pickup plays at its own tempo, and the seconds still match the song's.
    expect(read.notes.map((n) => +n.start.toFixed(3))).toEqual([0.3, 0.75, 2.75]);
    // Its short bar is the pickup's, not the file's meter.
    expect(read.meters).toEqual([{ beats: 4, unit: 4 }]);
    expect(read.barOne).toMatchObject({ quarter: 2, seconds: 0.75 });
  });

  it('counts whole bars of pickup as bars, and nothing for a start too close to 0', () => {
    expect(pickupOf({ ...song, barOne: 4 })).toEqual({ beats: 8, seconds: 4, firstBar: 3 });
    expect(pickupOf({ ...song, barOne: 0.005 })).toBeNull();
    expect(pickupOf({ bpm: null, beatsPerBar: 4, barOne: 2 })).toBeNull();
  });

  it('comes back exactly where its notes were, pickup and all', () => {
    for (const barOne of [0.75, 4, 4.75]) {
      const at = { ...song, barOne };
      const notes = [note(60, 0.3, 0.2), note(62, barOne, 0.5), note(64, barOne + 2.25, 0.5)];
      const read = readMidiFile(writeMidiFile(notes, at, 'Keys'));
      // To the file's tick, a millisecond or less.
      notesFromMidi(read, at, NOW).forEach((n, i) => {
        expect(n.start).toBeCloseTo(notes[i].start, 2);
        expect(n.length).toBeCloseTo(notes[i].length, 2);
      });
      expect(notesBeforeStart(read, at)).toBe(0);
    }
  });

  it("puts another app's short first bar before the song's bar 1, and leaves out what would start before the song", () => {
    // 2/4 then 4/4, at 120: a note on the pickup's first beat and one on bar 1.
    const logic = file([[0, 0xff, 0x58, 4, 2, 2, 24, 8, 0, 0x90, 60, 100, 0x83, 0x60, 0x80, 60, 0, 0x83, 0x60, 0xff, 0x58, 4, 4, 2, 24, 8, 0, 0x90, 62, 100, 0x83, 0x60, 0x80, 62, 0]], TICKS_PER_QUARTER, 0);
    const read = readMidiFile(logic);
    expect(read.meters).toEqual([{ beats: 4, unit: 4 }]);
    // The pickup's first beat is two beats (a second) before bar 1.
    expect(notesFromMidi(read, { bpm: 120, beatsPerBar: 4, barOne: 1.5 }, NOW).map((n) => n.start)).toEqual([0.5, 1.5]);
    const plain = { bpm: 120, beatsPerBar: 4 };
    expect(notesFromMidi(read, plain, NOW).map((n) => n.start)).toEqual([0]);
    expect(notesBeforeStart(read, plain)).toBe(1);
    expect(broughtInLines(1, 0, 1, 'a.mid', 'add')).toEqual(['Added 1 note from a.mid.', "1 note wasn't added because it would start before the song does. Move bar 1 later in Song details to make room."]);
    expect(broughtInLines(1, 0, 3, 'a.mid', 'add')[1]).toBe("3 notes weren't added because they would start before the song does. Move bar 1 later in Song details to make room.");
  });

  it("puts a file's bar 1 on the song's bar 1 when bringing it in", () => {
    const plain = { bpm: 120, beatsPerBar: 4 };
    const read = readMidiFile(writeMidiFile([note(60, 0, 0.5), note(62, 2, 0.5)], plain, 'Keys'));
    expect(notesFromMidi(read, song, NOW).map((n) => n.start)).toEqual([0.75, 2.75]);
  });
});
