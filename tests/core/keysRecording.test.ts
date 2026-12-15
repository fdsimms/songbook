import { describe, expect, it } from 'vitest';
import { KeysRecording } from '../../src/core/keysRecording';
import { MIN_NOTE_LENGTH } from '../../src/core/noteTrack';

const NOW = new Date(2026, 11, 15, 12);
const at = (t: number) => ({ at: t, loop: null });
const shape = (r: KeysRecording, end: number) => r.notes(end, NOW).notes.map((n) => [n.pitch, +n.start.toFixed(3), +n.length.toFixed(3), n.velocity]);

describe('recording the keys as notes', () => {
  it('puts each note exactly where it was played, in order, with its own id', () => {
    const r = new KeysRecording(false);
    r.down(64, 90, at(2.013));
    r.down(60, 96, at(1.507));
    r.up(60, at(1.9));
    r.up(64, at(2.6));
    expect(shape(r, 3)).toEqual([
      [60, 1.507, 0.393, 96],
      [64, 2.013, 0.587, 90],
    ]);
    const ids = r.notes(3, NOW).notes.map((n) => n.id);
    expect(new Set(ids).size).toBe(2);
    expect(r.played).toBe(2);
  });

  it('lets go of keys still held when it ends', () => {
    const r = new KeysRecording(false);
    r.down(60, 90, at(1));
    r.down(67, 90, at(1.5));
    r.up(67, at(2));
    expect(shape(r, 4)).toEqual([
      [60, 1, 3, 90],
      [67, 1.5, 0.5, 90],
    ]);
  });

  it('ends a held note when the same key goes down again', () => {
    const r = new KeysRecording(false);
    r.down(60, 90, at(1));
    r.down(60, 70, at(1.25));
    r.up(60, at(1.5));
    expect(shape(r, 2)).toEqual([
      [60, 1, 0.25, 90],
      [60, 1.25, 0.25, 70],
    ]);
  });

  it('keeps a tap as the shortest note', () => {
    const r = new KeysRecording(false);
    r.down(60, 90, at(1));
    r.up(60, at(1));
    expect(r.notes(2, NOW).notes[0].length).toBe(MIN_NOTE_LENGTH);
  });

  it('counts keys let go in the count-in, and starts one held into the song at 0', () => {
    const r = new KeysRecording(false);
    r.down(60, 90, at(-1));
    r.up(60, at(-0.5));
    r.down(62, 90, at(-0.25));
    r.up(62, at(0.5));
    const made = r.notes(1, NOW);
    expect(made.early).toBe(1);
    expect(made.notes.map((n) => [n.pitch, n.start, n.length])).toEqual([[62, 0, 0.5]]);
  });

  it('places a loop’s notes in the pass’s song time and cuts one held past the loop’s end', () => {
    const loop = { start: 10, end: 14 };
    const r = new KeysRecording(false);
    // Second pass: the clock runs on, 15 is 11 in the song.
    r.down(60, 90, { at: 15, loop });
    r.up(60, { at: 15.5, loop });
    // Held across the end of the second pass.
    r.down(62, 90, { at: 17.5, loop });
    r.up(62, { at: 18.5, loop });
    expect(shape(r, 20)).toEqual([
      [60, 11, 0.5, 90],
      [62, 13.5, 0.5, 90],
    ]);
  });

  it('holds a key let go under the sustain pedal until the pedal comes up', () => {
    const r = new KeysRecording(false);
    r.down(60, 90, at(1));
    r.pedal(true, at(1.2));
    r.down(64, 90, at(1.4));
    r.up(60, at(1.5));
    r.up(64, at(1.6));
    r.pedal(false, at(2.5));
    r.down(67, 90, at(3));
    r.up(67, at(3.5));
    expect(shape(r, 4)).toEqual([
      [60, 1, 1.5, 90],
      [64, 1.4, 1.1, 90],
      [67, 3, 0.5, 90],
    ]);
  });

  it('leaves a key still down when the pedal comes up sounding until it is let go', () => {
    const r = new KeysRecording(false);
    r.pedal(true, at(0.5));
    r.down(60, 90, at(1));
    r.pedal(false, at(1.5));
    r.up(60, at(2));
    expect(shape(r, 4)).toEqual([[60, 1, 1, 90]]);
  });

  it('ends a note held by the pedal when its key is struck again', () => {
    const r = new KeysRecording(false);
    r.pedal(true, at(0));
    r.down(60, 90, at(1));
    r.up(60, at(1.2));
    r.down(60, 80, at(2));
    r.up(60, at(2.2));
    r.pedal(false, at(3));
    expect(shape(r, 4)).toEqual([
      [60, 1, 1, 90],
      [60, 2, 1, 80],
    ]);
  });

  it('lets go of notes the pedal still holds when it ends', () => {
    const r = new KeysRecording(false);
    r.pedal(true, at(0));
    r.down(60, 90, at(1));
    r.up(60, at(1.2));
    expect(shape(r, 3)).toEqual([[60, 1, 2, 90]]);
  });

  it('holds notes from the start when the pedal was already down', () => {
    const r = new KeysRecording(true);
    r.down(60, 90, at(1));
    r.up(60, at(1.2));
    r.pedal(false, at(2));
    r.down(62, 90, at(3));
    r.up(62, at(3.5));
    expect(shape(r, 4)).toEqual([
      [60, 1, 1, 90],
      [62, 3, 0.5, 90],
    ]);
  });
});
