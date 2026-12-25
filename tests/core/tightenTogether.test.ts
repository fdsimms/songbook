import { describe, expect, it } from 'vitest';
import { addTake, addTrack, newSong, newTrack } from '../../src/core/song';
import { CUT_FADE, ONSET_BUCKET, piecesIntact, type ClipTightening } from '../../src/core/tighten';
import { pickedToStart, tightenTogether, togetherHint, togetherText, tracksUnder } from '../../src/core/tightenTogether';
import { MIN_CLIP } from '../../src/core/timeline';
import type { Clip, Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 25, 12);
const B = ONSET_BUCKET;
// Struck off the beat at 120 BPM: 20 ms late, 10 ms early, 20 ms late, 15 ms early.
const NOTES = [1.27, 1.49, 1.77, 1.985];
const BEATS = [1.25, 1.5, 1.75, 2];

const struck = (seconds: number, notes: number[]) =>
  Array.from({ length: Math.round(seconds / B) }, (_, i) => {
    let peak = 0.002;
    for (const t of [i * B, (i + 0.5) * B, (i + 1) * B - 1e-6]) for (const n of notes) if (t >= n) peak = Math.max(peak, 0.5 * Math.exp(-(t - n) / 0.15));
    return peak;
  });

const clipOf = (id: string, takeId: string, start: number, length: number, offset = start): Clip => ({ id, takeId, start, offset, length });
let n = 0;
const newId = () => `p${++n}`;

/** A song at 120 BPM with the notes on Close (from 1 s to 2.5 s) and `clips` on Room, recorded at the same time: each take's time is the song's. */
function song(clips: Clip[], more: Partial<Track> = {}, lead: Clip = clipOf('lead', 'close', 1, 1.5)): Song {
  let s = newSong('Porch Light', NOW);
  for (const id of ['close', 'room']) s = addTake(s, { id, file: `audio/${id}.m4a`, name: id, duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
  s = addTrack(s, { ...newTrack('Close', NOW), id: 'tc', clips: [lead], ...(more.group ? { group: more.group } : {}) }, NOW);
  return addTrack(s, { ...newTrack('Room', NOW), id: 'tr', clips, ...more }, NOW);
}
const levels = { 'audio/close.m4a': struck(10, NOTES) };
const run = (s: Song, trackIds: string[] = ['tr'], made: ClipTightening[] = [], strength = 1) => tightenTogether({ song: s, clipId: 'lead', trackIds, made, levels, bpm: 120, grid: 0.5, swing: 0, strength, newId, now: NOW })!;
const on = (s: Song, track: string) => s.tracks.find((t) => t.id === track)!.clips;

/** Where the sound recorded at `t` is heard in the song: the last clip that has it, or nowhere. */
const heardAt = (clips: Clip[], t: number) => {
  const c = [...clips].reverse().find((x) => x.offset <= t + 1e-9 && t < x.offset + x.length);
  return c ? c.start + t - c.offset : null;
};

describe('tightenTogether', () => {
  it('cuts and moves a recording made at the same time exactly as the one its notes are found in', () => {
    const r = run(song([clipOf('r', 'room', 1, 1.5)]));
    const bare = (c: Clip) => ({ ...c, id: '', takeId: '' });
    const [close, room] = [on(r.song, 'tc').map(bare), on(r.song, 'tr').map(bare)];
    expect(room).toHaveLength(close.length);
    room.forEach((c, i) => {
      for (const k of ['start', 'offset', 'length'] as const) expect(c[k]).toBeCloseTo(close[i][k], 9);
      expect([c.fadeIn, c.fadeOut]).toEqual([close[i].fadeIn, close[i].fadeOut]);
    });
    NOTES.forEach((note, i) => expect(heardAt(on(r.song, 'tr'), note)).toBeCloseTo(BEATS[i], 2));
    expect(r.result).toMatchObject({ moved: 4, tracks: 2 });
  });

  it('leaves what is before and after the clip where it was, with no gap in between', () => {
    const r = run(song([clipOf('r', 'room', 0, 6)]));
    const room = on(r.song, 'tr');
    for (const t of [0, 0.5, 0.95, 2.6, 4, 5.9]) expect(heardAt(room, t)).toBeCloseTo(t, 9);
    NOTES.forEach((note, i) => expect(heardAt(room, note)).toBeCloseTo(BEATS[i], 2));
    // Each piece runs on under the start of the next by the crossfade, and no further.
    room.slice(1).forEach((c, i) => expect(room[i].start + room[i].length - c.start).toBeCloseTo(CUT_FADE, 9));
    expect(room[0]).toMatchObject({ id: 'r', start: 0, offset: 0 });
  });

  it('moves a clip that starts partway through, and leaves the ones that are not under it', () => {
    const later = clipOf('later', 'room', 3, 1);
    const r = run(song([clipOf('r', 'room', 1.6, 1.2), later]));
    const room = on(r.song, 'tr');
    expect(heardAt(room, NOTES[2])).toBeCloseTo(BEATS[2], 2);
    expect(heardAt(room, NOTES[3])).toBeCloseTo(BEATS[3], 2);
    expect(room.find((c) => c.id === 'later')).toEqual(later);
  });

  it('moves a short clip whole when it is all within one piece', () => {
    const r = run(song([clipOf('r', 'room', 1.55, 0.15)]));
    const [only, ...rest] = on(r.song, 'tr');
    expect(rest).toHaveLength(0);
    expect(only.id).toBe('r');
    expect(only.offset).toBeCloseTo(1.55, 9);
    expect(only.length).toBeCloseTo(0.15, 9);
    expect(only.start).toBeCloseTo(1.56, 2);
  });

  it('changes only the tracks picked', () => {
    const s = song([clipOf('r', 'room', 1, 1.5)]);
    const r = run(s, []);
    expect(on(r.song, 'tr')).toEqual(on(s, 'tr'));
    expect(r.result.tracks).toBe(1);
  });

  it('puts every track back before tightening again, so nothing is cut twice', () => {
    const s = song([clipOf('r', 'room', 0, 6)]);
    const first = run(s);
    const again = run(first.song, ['tr'], first.made, 0.5);
    expect(on(again.song, 'tr')).toHaveLength(on(first.song, 'tr').length);
    NOTES.forEach((note, i) => expect(heardAt(on(again.song, 'tr'), note)).toBeCloseTo((note + BEATS[i]) / 2, 2));
    // With the track no longer picked, it goes back to how it was.
    const alone = run(first.song, [], first.made);
    expect(on(alone.song, 'tr')).toEqual(on(s, 'tr'));
  });

  it('leaves every track as it is when a piece on one of them was changed since', () => {
    const first = run(song([clipOf('r', 'room', 0, 6)]));
    const moved = { ...first.song, tracks: first.song.tracks.map((t) => (t.id === 'tr' ? { ...t, clips: t.clips.map((c, i) => (i === 2 ? { ...c, db: -3 } : c)) } : t)) };
    expect(first.pieces.every((p) => piecesIntact(first.song, p))).toBe(true);
    expect(first.pieces.every((p) => piecesIntact(moved, p))).toBe(false);
    const again = run(moved, ['tr'], first.made, 0.5);
    expect(on(again.song, 'tc').length).toBeGreaterThanOrEqual(on(moved, 'tc').length);
    expect(on(again.song, 'tr').some((c) => c.db === -3)).toBe(true);
  });

  it('never plays before the song starts, or a piece too short to pick up, wherever the clips begin and end', () => {
    for (let i = 0; i < 400; i++) {
      const start = ((i * 37) % 260) / 100;
      const length = 0.06 + ((i * 53) % 300) / 100;
      const lead = clipOf('lead', 'close', ((i * 7) % 40) / 100, 2.2, 0.9);
      const clip = clipOf('r', 'room', start, length, 1);
      const s = song([clip], {}, lead);
      const r = run(s, ['tr'], [], [1, 0.6, 0.25][i % 3]);
      const room = on(r.song, 'tr');
      expect(room[0].id).toBe('r');
      room.forEach((c, j) => {
        expect(c.start).toBeGreaterThanOrEqual(0);
        // One moved to before the song's start is trimmed there.
        if (c.start > 0) expect(c.length).toBeGreaterThanOrEqual(MIN_CLIP - 1e-9);
        // Nothing from outside the clip.
        expect(c.offset).toBeGreaterThanOrEqual(clip.offset - 1e-9);
        expect(c.offset + c.length).toBeLessThanOrEqual(clip.offset + clip.length + 1e-9);
        if (j > 0) expect(room[j - 1].start + room[j - 1].length - c.start).toBeCloseTo(CUT_FADE, 6);
      });
    }
  });
});

describe('which tracks', () => {
  it('offers the other recordings with something under the clip', () => {
    const s = song([clipOf('r', 'room', 2, 3)]);
    expect(tracksUnder(s, on(s, 'tc')[0]).map((t) => t.id)).toEqual(['tr']);
    const beside = song([clipOf('r', 'room', 2.5, 3)]);
    expect(tracksUnder(beside, on(beside, 'tc')[0])).toEqual([]);
    const reference = song([clipOf('r', 'room', 1, 3)], { reference: true });
    expect(tracksUnder(reference, on(reference, 'tc')[0])).toEqual([]);
  });

  it('starts with the rest of its group picked', () => {
    const s = song([clipOf('r', 'room', 1, 3)]);
    expect(pickedToStart(s, on(s, 'tc')[0])).toEqual([]);
    const grouped = song([clipOf('r', 'room', 1, 3)], { group: 'tg' });
    const g = addTrack(grouped, { ...newTrack('Guitars', NOW), id: 'tg', isGroup: true }, NOW);
    expect(pickedToStart(g, on(g, 'tc')[0])).toEqual(['tr']);
  });
});

describe('what the panel says', () => {
  it('says where the cuts come from, then what moved', () => {
    expect(togetherHint(0.6, 'eighth note', 'Guitar close', 1)).toBe('Finds each note on Guitar close, cuts every picked track there, and moves the pieces together part of the way to the nearest eighth note.');
    expect(togetherHint(1, 'beat', 'Guitar close', 0)).toBe('Pick another track to tighten with this one.');
    const result = { notes: 12, moved: 11, furthest: 0.048, clips: 1, tracks: 2 };
    expect(togetherText(result, 'eighth note')).toBe('Moved 11 notes, the same way on 2 tracks. The furthest moved 48 ms. Undo, at the top of the screen, puts the tracks back as they were.');
    expect(togetherText({ ...result, notes: 0, moved: 0, tracks: 0 }, 'eighth note')).toMatch(/^Couldn't find where the notes start in this clip\./);
  });
});
