import { describe, expect, it } from 'vitest';
import { notesBeforeStart, readMidiFile, TICKS_PER_QUARTER } from '../../src/core/midiFile';
import { asksFirst, bringInFile, broughtInFileLines, fileGrid, partNames, planText, withFileGrid, type MidiPlan } from '../../src/core/midiParts';
import { newNoteTrack } from '../../src/core/noteTrack';
import { addTrack, newSong } from '../../src/core/song';
import type { Note, Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 30, 12);
const kept: Note = { id: 'kept', pitch: 48, start: 0, length: 1, velocity: 90 };

function file(tracks: number[][]): Uint8Array {
  const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
  const tag = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
  const out = [...tag('MThd'), ...u32(6), 0, 1, 0, tracks.length, TICKS_PER_QUARTER >> 8, TICKS_PER_QUARTER & 0xff];
  for (const t of tracks) out.push(...tag('MTrk'), ...u32(t.length + 4), ...t, 0, 0xff, 0x2f, 0);
  return new Uint8Array(out);
}
const named = (s: string) => {
  const bytes = [...new TextEncoder().encode(s)];
  return [0, 0xff, 0x03, bytes.length, ...bytes];
};
/** A quarter note, struck at once on `channel` (from 1). */
const quarter = (pitch: number, channel = 1) => [0, 0x8f + channel, pitch, 100, 0x83, 0x60, 0x7f + channel, pitch, 0];
const tempo = (bpm: number, wait: number[] = [0]) => {
  const micros = Math.round(6e7 / bpm);
  return [...wait, 0xff, 0x51, 3, (micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff];
};
const meter = (beats: number, power: number, wait: number[] = [0]) => [...wait, 0xff, 0x58, 4, beats, power, 24, 8];

const song = (changes: Partial<Song> = {}): Song => ({ ...newSong('Song', NOW), bpm: null, ...changes });
const keysSong = (notes: Note[], changes: Partial<Song> = {}) => {
  const track = { ...newNoteTrack('Keys', NOW), notes: { notes } };
  return { song: addTrack(song(changes), track, NOW), id: track.id };
};
const tracks = (s: Song) => s.tracks.map((t) => [t.name, t.notes!.notes.map((n) => n.pitch)]);
const plan = (p: Partial<MidiPlan>): MidiPlan => ({ picked: [0, 1], to: 'tracks', trackId: null, how: 'add', grid: null, ...p });

const two = readMidiFile(file([named('Overworld'), [...named('Melody'), ...quarter(72)], [...named('Bass'), ...quarter(36, 2)], quarter(38, 10)]));

describe("a file's parts", () => {
  it('has one for each track with notes, by its name, and counts the drums apart', () => {
    expect(two.parts.map((p) => [p.name, p.notes.map((n) => n.pitch)])).toEqual([['Melody', [72]], ['Bass', [36]]]);
    expect(two.notes).toHaveLength(2);
    expect(two.drums).toBe(1);
  });

  it('has one for each channel when every note is in one track', () => {
    const read = readMidiFile(file([[...named('Town'), ...quarter(72, 1), ...quarter(36, 3), ...quarter(38, 10)]]));
    expect(read.parts.map((p) => p.name)).toEqual(['Channel 1', 'Channel 3']);
  });

  it('keeps a track on several channels as one part beside other tracks', () => {
    const read = readMidiFile(file([[...named('Guitar'), ...quarter(40, 1), ...quarter(45, 2)], [...named('Bass'), ...quarter(28, 3)]]));
    expect(read.parts.map((p) => [p.name, p.notes.length])).toEqual([['Guitar', 2], ['Bass', 1]]);
  });

  it('reads a name in the old Windows encoding, with zeros after it, and none from a blank one', () => {
    const read = readMidiFile(file([[0, 0xff, 0x03, 6, 0x46, 0x6c, 0xfb, 0x74, 0x65, 0, ...quarter(60)], [...named('  '), ...quarter(62)]]));
    expect(read.parts.map((p) => p.name)).toEqual(['Fl\u00fbte', null]);
  });

  it('numbers a name the song or an earlier part has', () => {
    const { song: s, id } = keysSong([kept]);
    const part = (name: string | null) => ({ name, notes: [] });
    expect(partNames(s, [part('Strings'), part('Strings'), part(null), part('Keys')], id)).toEqual(['Strings', 'Strings 2', 'Keys 2', 'Keys 3']);
  });
});

describe('bringing in the parts', () => {
  it('puts each on a new track, leaving one that has notes alone', () => {
    const { song: s, id } = keysSong([kept]);
    expect(tracks(bringInFile(s, two, plan({ trackId: id }), 'stay', NOW))).toEqual([['Keys', [48]], ['Melody', [72]], ['Bass', [36]]]);
    expect(planText(s, two, plan({ trackId: id }), 'a.mid', NOW)).toEqual({ button: 'Add 2 tracks', ready: true, lines: ['1 drum note is left out (MIDI channel 10).'] });
    expect(broughtInFileLines(s, two, plan({ trackId: id }), 'a.mid', NOW)).toEqual(['Added 2 parts from a.mid, each on its own track.', "1 drum note wasn't added (MIDI channel 10)."]);
  });

  it('puts the first part picked on an empty track, with its name', () => {
    const { song: s, id } = keysSong([]);
    const p = plan({ trackId: id, picked: [1] });
    const out = bringInFile(s, two, p, 'stay', NOW);
    expect(tracks(out)).toEqual([['Bass', [36]]]);
    expect(out.tracks[0].id).toBe(id);
    expect(planText(s, two, p, 'a.mid', NOW)).toMatchObject({ button: 'Bring in 1 part', lines: ['Bass goes on this track, since it has no notes.', '1 drum note is left out (MIDI channel 10).'] });
  });

  it('puts them all on the one track, added to its notes or in their place', () => {
    const { song: s, id } = keysSong([kept]);
    const pitches = (how: 'add' | 'replace') => tracks(bringInFile(s, two, plan({ trackId: id, to: 'track', how }), 'stay', NOW))[0][1];
    expect(pitches('add')).toHaveLength(3);
    expect(pitches('replace')).toEqual([36, 72]);
    expect(planText(s, two, plan({ trackId: id, to: 'track', how: 'replace' }), 'a.mid', NOW).button).toBe('Replace with 2 notes');
  });

  it('makes nothing with no part picked', () => {
    const s = song();
    expect(bringInFile(s, two, plan({ picked: [] }), 'stay', NOW)).toBe(s);
    expect(planText(s, two, plan({ picked: [] }), 'a.mid', NOW)).toMatchObject({ button: 'Pick a part', ready: false });
  });

  it('asks first only when there is something to ask or say', () => {
    const one = readMidiFile(file([quarter(60)]));
    const { song: empty, id } = keysSong([]);
    expect(asksFirst(empty, one, id)).toBe(false);
    expect(asksFirst(song(), one, null)).toBe(false);
    const full = keysSong([kept]);
    expect(asksFirst(full.song, one, full.id)).toBe(true);
    expect(asksFirst(empty, two, id)).toBe(true);
    // Nothing is said after from the Tracks tab, so a file of only drums says so in the sheet.
    const drums = readMidiFile(file([quarter(38, 10)]));
    expect(asksFirst(song(), drums, null)).toBe(true);
    expect(planText(song(), drums, plan({ picked: [] }), 'beat.mid', NOW).lines).toEqual(['beat.mid has no notes to add.', '1 drum note is left out (MIDI channel 10).']);
  });
});

describe("the file's tempo", () => {
  const read = (...bytes: number[][]) => readMidiFile(file([[...bytes.flat(), ...quarter(60), ...quarter(62)]]));

  it('is on for a song with none, and off for one with its own', () => {
    const waltz = read(tempo(96), meter(3, 2));
    expect(fileGrid(waltz, song())).toEqual({ changes: { bpm: 96, beatsPerBar: 3, beatUnit: 4 }, on: true, lines: ['96 BPM in 3/4', 'The song has no tempo yet.'] });
    expect(fileGrid(waltz, song({ bpm: 120, beatsPerBar: 4 }))).toMatchObject({ on: false, lines: ['96 BPM in 3/4', 'The song is at 120 BPM in 4/4.'] });
  });

  it('counts dotted quarters in 6/8 and stores eighths', () => {
    // 165 quarter notes a minute is 110 dotted quarters, 330 eighths.
    expect(fileGrid(read(tempo(165), meter(6, 3)), song())).toMatchObject({ changes: { bpm: 330, beatsPerBar: 6, beatUnit: 8 }, lines: ['110 BPM (dotted quarter) in 6/8', 'The song has no tempo yet.'] });
  });

  it('is offered only when the file has one the song is not at', () => {
    expect(fileGrid(read(meter(3, 2)), song())).toBeNull();
    expect(fileGrid(read(tempo(120), meter(4, 2)), song({ bpm: 120, beatsPerBar: 4 }))).toBeNull();
  });

  it('says when it changes partway and when it was rounded', () => {
    expect(fileGrid(read(tempo(92.6), quarter(59), tempo(60)), song())!.lines).toEqual(['93 BPM', 'Rounded from 92.6 BPM in the file.', 'The song has no tempo yet.', 'The file changes tempo partway. A song has one tempo, so this is the one it starts at.']);
  });

  it("says why a song can't have it", () => {
    expect(fileGrid(read(tempo(120), meter(19, 4)), song())).toMatchObject({ changes: null, on: false, lines: ["The file is in 19/16, which a song in Tinpan can't be in."] });
    expect(fileGrid(read(tempo(600)), song())).toMatchObject({ changes: null, on: false });
    // A note before bar 1 would go before the song's start at a slower tempo.
    const early = keysSong([{ ...kept, start: 0.1 }], { bpm: 120, beatsPerBar: 4, barOne: 1 });
    expect(fileGrid(read(tempo(60)), early.song)).toMatchObject({ changes: null, on: false });
  });

  it('goes with the notes in one change, and leaves room for a pickup', () => {
    // A bar of 2/4, then 4/4, at 92.6: the pickup's first note is two beats before bar 1.
    const pickup = readMidiFile(file([[...tempo(92.6), ...meter(2, 2), ...quarter(60), ...quarter(62), ...meter(4, 2), ...quarter(64)]]));
    const s = song();
    const grid = fileGrid(pickup, s)!.changes!;
    const at = withFileGrid(s, pickup, grid, 'stay', NOW);
    expect(at).toMatchObject({ bpm: 93, beatsPerBar: 4 });
    expect(at.barOne).toBeCloseTo(120 / 93, 2);
    expect(notesBeforeStart(pickup, at)).toBe(0);
    const out = bringInFile(s, pickup, plan({ picked: [0], grid }), 'stay', NOW);
    expect(out.bpm).toBe(93);
    expect(out.tracks[0].notes!.notes[2].start).toBeCloseTo(at.barOne!, 5);
    expect(broughtInFileLines(s, pickup, plan({ picked: [0], grid }), 'a.mid', NOW)).toEqual(['Added Keys from a.mid on its own track.', 'The song is now at 93 BPM in 4/4.']);
  });

  it("moves the song's own notes with the bars", () => {
    const { song: s } = keysSong([{ ...kept, start: 1 }], { bpm: 120, beatsPerBar: 4 });
    const slow = read(tempo(60));
    const out = bringInFile(s, slow, plan({ picked: [0], grid: fileGrid(slow, s)!.changes }), 'stay', NOW);
    expect(out.tracks[0].notes!.notes[0].start).toBeCloseTo(2);
    expect(out.tracks[1].notes!.notes.map((n) => n.start)).toEqual([0, 1]);
  });
});
