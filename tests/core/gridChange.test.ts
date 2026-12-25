import { describe, expect, it } from 'vitest';
import { asksAboutRecordings, gridRefusal, rangeOnGrid, recordingsQuestion, withGrid, type RecordingsOnGrid } from '../../src/core/gridChange';
import { lanesOf, laneOf } from '../../src/core/comp';
import { EMPTY_HISTORY, recordEdit, undo } from '../../src/core/history';
import { editSong, newSong } from '../../src/core/song';
import type { Clip, MixVersion, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const LATER = new Date(2026, 11, 15, 13);
let n = 0;
const newId = () => `n${++n}`;

const take = (id: string, extra: Partial<Take> = {}): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration: 60, recordedAt: NOW.toISOString(), starred: false, note: '', ...extra });
const clip = (id: string, start: number, length: number, extra: Partial<Clip> = {}): Clip => ({ id, takeId: 'a', start, offset: 0, length, ...extra });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
/** 120 bpm in 4: a beat is half a second and a bar 2 seconds. */
const song = (tracks: Track[], extra: Partial<Song> = {}): Song => ({ ...newSong('Song', NOW), bpm: 120, beatsPerBar: 4, takes: [take('a'), take('b')], tracks, ...extra });
/** At 100 bpm a beat is 0.6 s and a bar 2.4. */
const at100 = (s: Song, recordings: RecordingsOnGrid) => withGrid(s, 100, s.barOne ?? 0, recordings, newId);
const clips = (s: Song, i = 0) => [...s.tracks[i].clips].sort((a, b) => a.start - b.start);

describe('a tempo change', () => {
  it('moves the sections and the loop onto the same bars', () => {
    const s = song([], { sections: [{ id: 'c', name: 'Chorus', start: 16, end: 32 }] });
    const out = at100(s, 'stay');
    expect(out.sections[0].start).toBeCloseTo(19.2);
    expect(out.sections[0].end).toBeCloseTo(38.4);
    const range = rangeOnGrid({ start: 16, end: 32, on: true }, s, out);
    expect(range).toMatchObject({ on: true });
    expect(range.start).toBeCloseTo(19.2);
    // A first tempo has no bars to move from.
    expect(rangeOnGrid({ start: 16, end: 32 }, { ...s, bpm: null }, s)).toEqual({ start: 16, end: 32 });
  });

  it('keeps a section over the pickup starting where the song does', () => {
    const s = song([], { barOne: 1, sections: [{ id: 'p', name: 'Pickup', start: 0, end: 1 }, { id: 'v', name: 'Verse', start: 1, end: 9 }] });
    const out = withGrid(s, 150, 1, 'stay', newId);
    expect(out.sections[0]).toMatchObject({ start: 0, end: 1 });
    expect(out.sections[1].end).toBeCloseTo(1 + 8 * 0.8);
  });

  it('leaves recordings and their lines where they are unless they are to move', () => {
    const s = song([track('t', [clip('x', 4, 6)], { volumeLine: { on: true, points: [{ at: 4, db: -6 }] } })]);
    const out = at100(s, 'stay');
    expect(out.tracks[0]).toEqual(s.tracks[0]);
  });

  it('starts recordings on the same bars, at their own speed, when they are', () => {
    const s = song([track('t', [clip('x', 0, 3), clip('y', 4, 2), clip('z', 16, 4)])]);
    const out = clips(at100(s, 'move'));
    expect(out.map((c) => c.start)).toEqual([0, expect.closeTo(4.8), expect.closeTo(19.2)]);
    expect(out.map((c) => c.length)).toEqual([3, 2, 4]);
  });

  it('keeps a recording as far off the beat as it was', () => {
    const s = song([track('t', [clip('early', 7.93, 2), clip('late', 12.04, 2)])]);
    const out = clips(at100(s, 'move'));
    expect(out[0].start).toBeCloseTo(9.6 - 0.07);
    expect(out[1].start).toBeCloseTo(14.4 + 0.04);
  });

  it('keeps bar 1 inside a recording where it is in it', () => {
    const s = song([track('t', [clip('x', 0, 10)])], { barOne: 0.75 });
    expect(clips(at100(s, 'move'))[0]).toMatchObject({ start: 0, offset: 0 });
  });

  it('cuts a recording off where the next one now starts over it, and leaves a gap when slower', () => {
    const s = song([track('t', [clip('x', 0, 4), clip('y', 4, 4, { takeId: 'b' })])]);
    const faster = clips(withGrid(s, 150, 0, 'move', newId));
    expect(faster[1].start).toBeCloseTo(3.2);
    // Its end crossfades with the next one's start, and nothing of the two plays together past that.
    expect(faster[0].length).toBeCloseTo(3.22, 2);
    expect(faster[0].fadeOut).toBeGreaterThan(0);
    expect(faster[1].fadeIn).toBeGreaterThan(0);
    const slower = clips(at100(s, 'move'));
    expect(slower[0]).toMatchObject({ start: 0, length: 4 });
    expect(slower[1].start).toBeCloseTo(4.8);
  });

  it('moves a recording cut in two, and a line punched into it, as one', () => {
    const s = song([track('t', [clip('x', 4, 4), clip('p', 8, 2, { takeId: 'b' }), clip('y', 10, 6, { offset: 6 })])]);
    expect(clips(at100(s, 'move')).map((c) => c.start)).toEqual([4.8, 8.8, 10.8].map((v) => expect.closeTo(v)));
  });

  it('gives each copy of a clip its own bar', () => {
    const s = song([track('t', [clip('1', 0, 2), clip('2', 2, 2), clip('3', 4, 2)])]);
    expect(clips(at100(s, 'move')).map((c) => c.start)).toEqual([0, 2.4, 4.8].map((v) => expect.closeTo(v)));
  });

  it('keeps a comp lined up with the takes it is from', () => {
    const lanes = [clip('la', 4, 8), clip('lb', 4, 8, { takeId: 'b' })];
    const s = song([track('t', [clip('x', 4, 3), clip('y', 7, 5, { takeId: 'b', offset: 3 })], { lanes })]);
    const t = at100(s, 'move').tracks[0];
    expect(t.clips.map((c) => c.start)).toEqual([4.8, 7.8].map((v) => expect.closeTo(v)));
    const now = lanesOf({ takes: s.takes }, t);
    expect(t.clips.every((c) => laneOf(c, now) !== null)).toBe(true);
  });

  it("takes a recording's lines with it, over the same moment of it", () => {
    const s = song([track('t', [clip('x', 4, 4)], { volumeLine: { on: true, points: [{ at: 0, db: 0 }, { at: 5, db: -6 }, { at: 12, db: 0 }] } })], {
      mixVersions: [{ id: 'v', name: 'Loud', tracks: { t: { volumeLine: { on: true, points: [{ at: 5, db: -3 }] } } } } as unknown as MixVersion],
    });
    const out = at100(s, 'move');
    expect(out.tracks[0].volumeLine!.points.map((p) => p.at)).toEqual([0, 5.8, 14.4]);
    expect(out.mixVersions![0].tracks.t.volumeLine!.points[0].at).toBeCloseTo(5.8);
  });

  it("moves a Keys track's lines and windows with its notes, whatever the recordings do", () => {
    const made = take('m', { made: true, played: 16 });
    const s = song([track('k', [clip('w', 0, 8, { takeId: 'm' }), clip('u', 12, 4, { takeId: 'm', offset: 12 })], { notes: { notes: [{ id: 'q', pitch: 60, start: 4, length: 1, velocity: 100 }] } as Track['notes'], panLine: { on: true, points: [{ at: 8, value: -1 }] } })], { takes: [made] });
    const out = at100(s, 'stay');
    const [w, u] = clips(out);
    expect(w).toMatchObject({ start: 0, offset: 0, length: expect.closeTo(9.6) });
    expect(u.start).toBeCloseTo(14.4);
    expect(u.offset).toBeCloseTo(14.4);
    expect(out.takes[0].played).toBeCloseTo(19.2);
    expect(out.tracks[0].notes!.notes[0].start).toBeCloseTo(4.8);
    expect(out.tracks[0].panLine!.points[0].at).toBeCloseTo(9.6);
  });

  it('leaves a reference where it is', () => {
    const s = song([track('r', [clip('x', 4, 6)], { reference: true })]);
    expect(clips(at100(s, 'move'))[0].start).toBe(4);
    expect(asksAboutRecordings(s, { bpm: 100 })).toBe(false);
  });

  it('is one step, so Undo puts back what was cut', () => {
    const before = song([track('t', [clip('x', 0, 4), clip('y', 4, 4, { takeId: 'b' })])]);
    const after = editSong(before, { bpm: 150 }, LATER, 'move');
    expect(after.tracks[0].clips[0].length).toBeLessThan(4);
    const back = undo(recordEdit(EMPTY_HISTORY, before, after, 0), after, LATER)!.song;
    expect(back.tracks).toEqual(before.tracks);
    expect(back.bpm).toBe(120);
  });

  it('trims what would go before the song starts, so the rest stays on its bar', () => {
    const s = song([track('t', [clip('x', 0.4, 3)])], { barOne: 4 });
    // Beats before bar 1 last longer: the beat at 0.5 s goes to -0.2 s.
    const [x] = clips(at100(s, 'move'));
    expect(x.start).toBe(0);
    expect(x.offset).toBeCloseTo(0.3);
    expect(x.length).toBeCloseTo(2.7);
  });
});

describe('a new time signature with a new tempo', () => {
  const six = { beatsPerBar: 6, beatUnit: 8 };
  const starts = (s: Song) => ({ sections: s.sections.map((x) => [x.start, x.end]), notes: s.tracks[0].notes!.notes.map((x) => x.start) });
  const written = (extra: Partial<Song> = {}) =>
    song([track('k', [], { notes: { notes: [{ id: 'n', pitch: 60, start: 16, length: 1, velocity: 1 }] } })], { sections: [{ id: 'v', name: 'Verse', start: 0, end: 16 }, { id: 'c', name: 'Chorus', start: 16, end: 32 }], ...extra });

  it('moves nothing when the song goes at the same speed', () => {
    // 6/8's tempo counts eighths, so 4/4 at 120 is 6/8 at 360.
    const out = editSong(written(), { ...six, bpm: 360 }, LATER);
    expect(out.bpm).toBe(360);
    expect(starts(out)).toEqual({ sections: [[0, 16], [16, 32]], notes: [16] });
  });

  it('comes to what the two changes do one after the other', () => {
    const s = written({ barOne: 0.5 });
    const both = editSong(s, { ...six, bpm: 300, barOne: 1 }, LATER);
    const oneByOne = editSong(editSong(s, six, LATER), { bpm: 300, barOne: 1 }, LATER);
    expect(both).toEqual(oneByOne);
    expect(starts(both).notes[0]).toBeCloseTo(1 + 15.5 * 1.2);
  });

  it('is refused, and asks about recordings, for the tempo it comes to', () => {
    const pickup = song([track('k', [], { notes: { notes: [{ id: 'n', pitch: 60, start: 0.1, length: 1, velocity: 1 }] } })], { barOne: 1 });
    expect(gridRefusal(pickup, { ...six, bpm: 360 })).toBeNull();
    expect(gridRefusal(pickup, { ...six, bpm: 300 })).toContain('1 Keys note');
    const recorded = song([track('t', [clip('x', 4, 2)])]);
    expect(asksAboutRecordings(recorded, { ...six, bpm: 360 })).toBe(false);
    expect(asksAboutRecordings(recorded, { ...six, bpm: 300 })).toBe(true);
  });

  it('leaves the loop over the same music', () => {
    const range = { start: 16, end: 32 };
    expect(rangeOnGrid(range, song([]), { ...song([]), ...six, bpm: 360 })).toEqual(range);
    expect(rangeOnGrid(range, song([]), { ...song([]), ...six, bpm: 300 }).start).toBeCloseTo(19.2);
  });
});

describe('asking about recordings', () => {
  it('asks only when one would start somewhere else', () => {
    expect(asksAboutRecordings(song([track('t', [clip('x', 4, 2)])]), { bpm: 100 })).toBe(true);
    expect(asksAboutRecordings(song([track('t', [clip('x', 0, 2)])]), { bpm: 100 })).toBe(false);
    expect(asksAboutRecordings(song([track('t', [clip('x', 4, 2)])]), { bpm: 120 })).toBe(false);
    expect(asksAboutRecordings(song([track('t', [clip('x', 4, 2)])]), { bpm: null })).toBe(false);
    expect(asksAboutRecordings(song([track('t', [clip('x', 4, 2)])], { bpm: null }), { bpm: 100 })).toBe(false);
  });

  it('says what each answer does', () => {
    expect(recordingsQuestion('100 BPM', '92 BPM')).toMatchObject({ title: 'Move the recordings too?', move: 'Move them with the bars', stay: 'Leave them where they are', cancel: 'Keep 92 BPM' });
  });

  it('still refuses notes that would go before the song starts', () => {
    const s = song([track('k', [], { notes: { notes: [{ id: 'q', pitch: 60, start: 0, length: 1, velocity: 100 }] } as Track['notes'] })], { barOne: 1 });
    expect(gridRefusal(s, { bpm: 60 })).toContain('1 Keys note');
  });
});
