import { describe, expect, it } from 'vitest';
import {
  applyNoteEdits,
  centsOff,
  editOf,
  findNotes,
  noteAbout,
  notesKeyPart,
  noteTarget,
  parseTakeNotes,
  splitBefore,
  splitPoint,
  stepNote,
  withNoteEdit,
  withoutNoteEdit,
  withoutSplit,
  withSplit,
  withTakeNotes,
  songTimeOf,
  takeTimeAt,
  notesTakes,
} from '../../src/core/notes';
import { tuneStart } from '../../src/core/tune';
import type { TakeNotes, TrackTune } from '../../src/core/types';

const FS = 0.02;
const G_MAJOR = [7, 9, 11, 0, 2, 4, 6];

/** A pitch track from pieces: a note held at a pitch for some frames, or NaN for silence. */
function track(...pieces: [number, number][]): Float32Array {
  const out: number[] = [];
  for (const [midi, frames] of pieces) for (let i = 0; i < frames; i++) out.push(midi);
  return Float32Array.from(out);
}

const snapTo = (pcs: number[]) => (m: number) => {
  for (let d = 0; d <= 6; d++) {
    for (const c of [Math.round(m) + d, Math.round(m) - d]) if (pcs.includes(((c % 12) + 12) % 12)) return c;
  }
  return Math.round(m);
};
const snap = snapTo(G_MAJOR);
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const name = (m: number) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;

describe('findNotes', () => {
  it('finds each held pitch as a note, cut at silence and where the pitch settles somewhere new', () => {
    const notes = findNotes(track([62, 20], [NaN, 5], [64.3, 15], [67, 25]), FS);
    expect(notes.map((n) => [n.from, n.to])).toEqual([
      [0, 20],
      [25, 40],
      [40, 65],
    ]);
    expect(notes[1].centre).toBeCloseTo(64.3, 5);
    expect(notes[2].start).toBeCloseTo(0.8);
    expect(notes[2].end).toBeCloseTo(1.3);
  });

  it("doesn't cut a note for vibrato or a quick scoop into it", () => {
    const pitch = new Float32Array(60);
    for (let j = 0; j < 60; j++) pitch[j] = 60 + 0.6 * Math.sin((2 * Math.PI * j) / 9) + (j < 3 ? -1 : 0);
    expect(findNotes(pitch, FS)).toHaveLength(1);
  });

  it('cuts at a split made by hand, even inside one held pitch', () => {
    const notes = findNotes(track([60, 40]), FS, [0.3]);
    expect(notes.map((n) => [n.from, n.to])).toEqual([
      [0, 15],
      [15, 40],
    ]);
  });

  it('gives a sliver left at the end of a sung stretch to the note before it', () => {
    const notes = findNotes(track([60, 20], [64, 2], [NaN, 4]), FS);
    expect(notes.map((n) => [n.from, n.to])).toEqual([[0, 22]]);
  });
});

describe('editing a note', () => {
  const note = { start: 1, end: 1.5 };

  it('keeps an edit by where the note is, found by its middle', () => {
    const notes = withNoteEdit(undefined, note, { to: 69 });
    expect(notes.edits).toEqual([{ start: 1, end: 1.5, to: 69, drift: 0, vibrato: 2 }]);
    // Found a little differently later, the note still has its edit.
    expect(editOf({ start: 0.98, end: 1.52 }, notes)?.to).toBe(69);
    expect(editOf({ start: 1.6, end: 2 }, notes)).toBeNull();
  });

  it('changes the same edit again, and drops it once it is back to how it started', () => {
    let notes = withNoteEdit(undefined, note, { drift: 3 });
    notes = withNoteEdit(notes, note, { vibrato: 0 });
    expect(notes.edits).toEqual([{ start: 1, end: 1.5, to: null, drift: 3, vibrato: 0 }]);
    notes = withNoteEdit(notes, note, { drift: 0, vibrato: 2 });
    expect(notes.edits).toEqual([]);
  });

  it('takes an edit off', () => {
    const notes = withNoteEdit(withNoteEdit(undefined, note, { to: 69 }), { start: 2, end: 3 }, { to: 71 });
    expect(withoutNoteEdit(notes, note).edits.map((e) => e.to)).toEqual([71]);
  });

  it('starts from the note pitch correction pulls it to', () => {
    expect(noteTarget(66.6, null, snap)).toBe(67);
    expect(noteTarget(66.6, { to: 64 }, snap)).toBe(64);
  });

  it('steps up and down the key', () => {
    expect(stepNote(67, 1, G_MAJOR)).toBe(69);
    expect(stepNote(67, -1, G_MAJOR)).toBe(66);
    expect(stepNote(71, 1, G_MAJOR)).toBe(72);
    expect(stepNote(60, 1, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toBe(61);
  });
});

describe('splitting and joining', () => {
  it('splits where the pitch moves most, or in the middle when it holds still', () => {
    const glide = track([60, 15], [62, 15]);
    const at = splitPoint(glide, { from: 0, to: 30 }, FS)!;
    expect(at).toBeGreaterThan(0.24);
    expect(at).toBeLessThan(0.36);
    expect(splitPoint(track([60, 30]), { from: 0, to: 30 }, FS)).toBeCloseTo(0.3);
    expect(splitPoint(track([60, 1]), { from: 0, to: 1 }, FS)).toBeNull();
  });

  it('splits an edit across the split in two, each with its changes', () => {
    const notes = withSplit(withNoteEdit(undefined, { start: 1, end: 2 }, { to: 69, drift: 2 }), 1.4);
    expect(notes.splits).toEqual([1.4]);
    expect(notes.edits.map((e) => [e.start, e.end, e.to, e.drift])).toEqual([
      [1, 1.4, 69, 2],
      [1.4, 2, 69, 2],
    ]);
  });

  it('joins a split back, letting go of the edits made to either side', () => {
    const split = withSplit(withNoteEdit(undefined, { start: 1, end: 2 }, { to: 69 }), 1.4);
    expect(splitBefore(split, { start: 1.4 }, FS)).toBe(1.4);
    expect(splitBefore(split, { start: 1 }, FS)).toBeNull();
    expect(withoutSplit(split, 1.4)).toEqual({ edits: [], splits: [] });
  });
});

describe('applyNoteEdits', () => {
  const auto = (pitch: Float32Array) => Float32Array.from(pitch, (m) => (Number.isNaN(m) ? 0 : snap(m) - m));

  it('leaves frames outside every edit as pitch correction has them', () => {
    const pitch = track([61.8, 20], [64.2, 20]);
    const a = auto(pitch);
    const out = applyNoteEdits(pitch, a, { edits: [{ start: 0.4, end: 0.8, to: 67, drift: 0, vibrato: 2 }], splits: [] }, snap, FS);
    expect(Array.from(out.subarray(0, 20))).toEqual(Array.from(a.subarray(0, 20)));
  });

  it('moves a note to its new note, keeping how it was sung around its middle', () => {
    const pitch = track([64.2, 20]);
    pitch[10] = 64.5;
    const out = applyNoteEdits(pitch, auto(pitch), { edits: [{ start: 0, end: 0.4, to: 67, drift: 0, vibrato: 2 }], splits: [] }, snap, FS);
    const heard = Array.from(pitch, (m, j) => m + out[j]);
    expect(heard[0]).toBeCloseTo(67, 4);
    expect(heard[10]).toBeCloseTo(67.3, 4);
  });

  it('flattens drift and scales vibrato', () => {
    const pitch = new Float32Array(50);
    // A slow rise of a semitone across the note, with a quick wobble on top.
    for (let j = 0; j < 50; j++) pitch[j] = 60 + j / 50 + 0.3 * Math.sin((2 * Math.PI * j) / 9);
    const edit = (drift: number, vibrato: number) => {
      const out = applyNoteEdits(pitch, new Float32Array(50), { edits: [{ start: 0, end: 1, to: 60, drift, vibrato }], splits: [] }, snap, FS);
      return Array.from(pitch, (m, j) => m + out[j]);
    };
    const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
    const asSung = edit(0, 2);
    const flat = edit(4, 0);
    expect(range(asSung)).toBeGreaterThan(1);
    expect(range(flat)).toBeLessThan(0.01);
    expect(flat[25]).toBeCloseTo(60, 4);
    // No vibrato, drift kept: a smooth rise, with less in it than with the wobble.
    expect(range(edit(0, 0))).toBeLessThan(range(asSung));
    expect(range(edit(4, 4))).toBeGreaterThan(range(edit(4, 2)));
  });

  it("doesn't move what isn't sung", () => {
    const pitch = track([60, 10], [NaN, 5], [60, 10]);
    const out = applyNoteEdits(pitch, new Float32Array(25), { edits: [{ start: 0, end: 0.5, to: 62, drift: 0, vibrato: 2 }], splits: [] }, snap, FS);
    expect(out[12]).toBe(0);
    expect(out[20]).toBeCloseTo(2, 5);
  });
});

describe('what a note says', () => {
  it('says how far off it was sung, or where it was moved from', () => {
    expect(centsOff(64.3)).toEqual({ cents: 30, nearest: 64 });
    expect(noteAbout(66.65, null, snap, name)).toBe('Sung 35 cents flat of G4.');
    expect(noteAbout(67.02, null, snap, name)).toBe('Sung in tune on G4.');
    expect(noteAbout(66.65, { start: 0, end: 1, to: 69, drift: 0, vibrato: 2 }, snap, name)).toBe('Moved up from G4.');
    expect(noteAbout(66.65, { start: 0, end: 1, to: 64, drift: 0, vibrato: 2 }, snap, name)).toBe('Moved down from G4.');
  });
});

describe('the tuned copy and the song file', () => {
  it('adds nothing to the key until a note is changed', () => {
    expect(notesKeyPart(undefined)).toBe('');
    expect(notesKeyPart({ edits: [], splits: [1] })).toBe('');
    const a: TakeNotes = { edits: [{ start: 1, end: 1.5, to: 69, drift: 0, vibrato: 2 }], splits: [] };
    expect(notesKeyPart(a)).not.toBe(notesKeyPart({ edits: [{ ...a.edits[0], drift: 1 }], splits: [] }));
  });

  it('reads only well-formed edits and splits', () => {
    expect(parseTakeNotes('nonsense')).toBeNull();
    expect(parseTakeNotes({ a: { edits: [{ start: 2, end: 1 }], splits: ['x'] } })).toBeNull();
    expect(parseTakeNotes({ a: { edits: [{ start: 1, end: 1.5, to: 68.7, drift: 9 }], splits: [0.5] } })).toEqual({
      a: { edits: [{ start: 1, end: 1.5, to: 69, drift: 4, vibrato: 2 }], splits: [0.5] },
    });
  });
});

describe('withTakeNotes', () => {
  it("keeps each take's changed notes on the track's pitch correction, and drops a take with none left", () => {
    const tune: TrackTune = { ...tuneStart('G'), on: true };
    const a: TakeNotes = { edits: [{ start: 1, end: 2, to: 69, drift: 0, vibrato: 2 }], splits: [] };
    const withA = withTakeNotes(tune, 'a', a);
    expect(withA.notes).toEqual({ a });
    expect(withTakeNotes(withA, 'b', { edits: [], splits: [3] }).notes).toEqual({ a, b: { edits: [], splits: [3] } });
    expect(withTakeNotes(withA, 'a', { edits: [], splits: [] })).toEqual(tune);
  });
});

describe('where a note is heard', () => {
  const track = {
    clips: [
      { id: 'c1', takeId: 'a', start: 10, offset: 2, length: 4 },
      { id: 'c2', takeId: 'b', start: 14, offset: 0, length: 3 },
    ],
  };

  it('finds a moment of a take in the song through the clip that plays it', () => {
    expect(songTimeOf(track, 'a', 3)).toBe(11);
    expect(songTimeOf(track, 'a', 1)).toBeNull();
    expect(songTimeOf(track, 'c', 1)).toBeNull();
    // A note that starts a little before its clip does is heard from where the clip starts.
    expect(songTimeOf(track, 'a', 1.9, 2.5)).toBe(10);
    expect(songTimeOf(track, 'a', 1, 2)).toBeNull();
  });

  it('lists the takes the clips play, in the order they are heard, once each', () => {
    const take = (id: string, drums = false) => ({ id, file: `audio/${id}.m4a`, name: id, duration: 5, recordedAt: '', starred: false, note: '', ...(drums ? { drums: true } : {}) });
    const song = { takes: [take('a'), take('b'), take('d', true)] };
    const t = { clips: [...track.clips, { id: 'c3', takeId: 'a', start: 20, offset: 0, length: 1 }, { id: 'c4', takeId: 'd', start: 1, offset: 0, length: 1 }].reverse() };
    expect(notesTakes(song as never, t).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('finds the take a moment of the song plays', () => {
    expect(takeTimeAt(track, 11)).toEqual({ takeId: 'a', at: 3 });
    expect(takeTimeAt(track, 15)).toEqual({ takeId: 'b', at: 1 });
    expect(takeTimeAt(track, 20)).toBeNull();
  });
});
