import { describe, expect, it } from 'vitest';
import { boardOf, pasteBoard } from '../../src/core/clipboard';
import { copyClips, moveClips } from '../../src/core/clipGroup';
import { lineValueAt } from '../../src/core/lines';
import { newSong } from '../../src/core/song';
import type { Clip, MixVersion, Song, Take, Track, ValueLine } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
let n = 0;
const newId = () => `n${++n}`;
const take = (id: string): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration: 60, recordedAt: NOW.toISOString(), starred: false, note: '' });
const clip = (id: string, start: number, length: number): Clip => ({ id, takeId: 'a', start, offset: 0, length });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const song = (tracks: Track[], extra: Partial<Song> = {}): Song => ({ ...newSong('Song', NOW), takes: [take('a')], tracks, ...extra });
/** Center until 4 s, then to the left by 6 s and back to center at 8 s. */
const DIP: ValueLine = { on: true, points: [{ at: 4, value: 0 }, { at: 6, value: -1 }, { at: 8, value: 0 }] };
const pan = (s: Song, i = 0) => s.tracks[i].panLine!.points;

describe('a moved clip', () => {
  it('takes what the line does over it along, and leaves none of it behind', () => {
    const s = song([track('t', [clip('x', 4, 4), clip('y', 20, 4)], { panLine: DIP })]);
    const out = moveClips(s, ['x'], 6, true, newId, NOW);
    expect(out.tracks[0].clips.find((c) => c.id === 'x')!.start).toBe(10);
    expect(lineValueAt(pan(out), 12)).toBeCloseTo(-1);
    expect(lineValueAt(pan(out), 11)).toBeCloseTo(-0.5);
    for (const t of [0, 6, 9.9, 14.1, 22]) expect(lineValueAt(pan(out), t)).toBeCloseTo(0);
  });

  it('leaves the line alone with the setting off', () => {
    const s = song([track('t', [clip('x', 4, 4)], { panLine: DIP })]);
    expect(pan(moveClips(s, ['x'], 6, false, newId, NOW))).toEqual(DIP.points);
  });

  it('keeps the shape when it moves less than its own length', () => {
    const s = song([track('t', [clip('x', 4, 4)], { panLine: DIP })]);
    const out = pan(moveClips(s, ['x'], 1, true, newId, NOW));
    expect(lineValueAt(out, 7)).toBeCloseTo(-1);
    expect(lineValueAt(out, 4.5)).toBeCloseTo(0);
    expect(lineValueAt(out, 9.5)).toBeCloseTo(0);
  });

  it('leaves a flat line as it was, with no points added', () => {
    const flat: ValueLine = { on: true, points: [{ at: 0, value: 0.5 }] };
    const s = song([track('t', [clip('x', 4, 4)], { panLine: flat })]);
    expect(pan(moveClips(s, ['x'], 6, true, newId, NOW))).toEqual(flat.points);
  });

  it('keeps what the line goes on to after it for the clips around it', () => {
    // Loud up to 4 s, quiet from 8 s on: the change happens over the moved clip.
    const s = song([track('t', [clip('a', 0, 4), clip('x', 4, 4), clip('b', 8, 4)], { volumeLine: { on: true, points: [{ at: 4, db: 0 }, { at: 8, db: -12 }] } })]);
    const points = moveClips(s, ['x'], 20, true, newId, NOW).tracks[0].volumeLine!.points.map((p) => ({ at: p.at, value: p.db }));
    expect(lineValueAt(points, 2)).toBeCloseTo(0);
    expect(lineValueAt(points, 9)).toBeCloseTo(-12);
    expect(lineValueAt(points, 26)).toBeCloseTo(-6);
  });

  it('moves several clips from the line as it was before any of them did', () => {
    const line: ValueLine = { on: true, points: [{ at: 0, value: -1 }, { at: 2, value: -1 }, { at: 2, value: 1 }, { at: 4, value: 1 }] };
    const s = song([track('t', [clip('x', 0, 2), clip('y', 2, 2)], { panLine: line })]);
    const out = pan(moveClips(s, ['x', 'y'], 2, true, newId, NOW));
    expect(lineValueAt(out, 3)).toBeCloseTo(-1);
    expect(lineValueAt(out, 5)).toBeCloseTo(1);
  });

  it('moves the lines of each mix version too', () => {
    const s = song([track('t', [clip('x', 4, 4)])], { mixVersions: [{ id: 'v', name: 'V', tracks: { t: { panLine: DIP } } } as unknown as MixVersion] });
    expect(lineValueAt(moveClips(s, ['x'], 6, true, newId, NOW).mixVersions![0].tracks.t.panLine!.points, 12)).toBeCloseTo(-1);
  });
});

describe('a copied clip', () => {
  it('gets the line over the clip it is of, which keeps it', () => {
    const s = song([track('t', [clip('x', 4, 4)], { panLine: DIP })]);
    const { song: out } = copyClips(s, ['x'], true, newId, NOW);
    expect(lineValueAt(pan(out), 6)).toBeCloseTo(-1);
    expect(lineValueAt(pan(out), 10)).toBeCloseTo(-1);
    expect(lineValueAt(pan(out), 13)).toBeCloseTo(0);
  });

  it('pastes onto another track with its volume and pan, making the line there when it does something', () => {
    const s = song([track('t', [clip('x', 4, 4)], { panLine: DIP, volumeLine: { on: true, points: [{ at: 0, db: 0 }] } }), track('u', [], { pan: 0.4 })]);
    const board = boardOf(s, ['x'])!;
    const out = pasteBoard(s, board, 20, 'u', true, newId, NOW).song.tracks[1];
    expect(out.panLine!.on).toBe(true);
    expect(lineValueAt(out.panLine!.points, 22)).toBeCloseTo(-1);
    // Away from the clip the track sits where it did, and a volume line that did nothing isn't made.
    expect(lineValueAt(out.panLine!.points, 10)).toBeCloseTo(0.4);
    expect(lineValueAt(out.panLine!.points, 30)).toBeCloseTo(0.4);
    expect(out.volumeLine).toBeUndefined();
    expect(pasteBoard(s, board, 20, 'u', false, newId, NOW).song.tracks[1].panLine).toBeUndefined();
  });

  it('pastes what the line did when it was copied, after the clip has moved since', () => {
    const s = song([track('t', [clip('x', 4, 4)], { panLine: DIP })]);
    const board = boardOf(s, ['x'])!;
    const cut = { ...s, tracks: [{ ...s.tracks[0], clips: [], panLine: { on: true, points: [{ at: 0, value: 0 }] } }] };
    const out = pasteBoard(cut, board, 20, null, true, newId, NOW).song;
    expect(lineValueAt(pan(out), 22)).toBeCloseTo(-1);
  });
});
