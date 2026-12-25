import { describe, expect, it } from 'vitest';
import { carriedAlong, clipLanding, clipsToTrack, dropRefusal, LIFT_SLACK, trackOfClips, tracksToMoveTo } from '../../src/core/clipToTrack';
import { newSong } from '../../src/core/song';
import type { Clip, Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 25, 12);
const LATER = new Date(2026, 11, 25, 13);
let n = 0;
const newId = () => `n${++n}`;
const clip = (id: string, start: number, length: number, over: Partial<Clip> = {}): Clip => ({ id, takeId: 'a', start, offset: 0, length, ...over });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const song = (tracks: Track[], over: Partial<Song> = {}): Song => ({ ...newSong('Song', NOW), tracks, ...over });
const places = (s: Song, id: string) => s.tracks.find((t) => t.id === id)!.clips.map((c) => [c.id, c.start, c.length]);

const drums = { drums: { pattern: [] } as unknown as Track['drums'] };
const keys = { notes: {} as Track['notes'] };

describe('dropRefusal', () => {
  const s = song([track('Vocal', [clip('x', 0, 2), clip('y', 4, 2)]), track('Guitar', [clip('g', 0, 2)]), track('Beat', [clip('d', 0, 8)], drums), track('Piano', [clip('k', 0, 8)], keys), track('Porch', [clip('r', 0, 8)], { reference: true }), track('Band', [], { isGroup: true })]);
  const to = (name: string) => s.tracks.find((t) => t.id === name)!;

  it('lets a recording go on any track of recordings, or a new one', () => {
    expect(dropRefusal(s, ['x'], to('Guitar'))).toBeNull();
    expect(dropRefusal(s, ['x', 'y'], to('Guitar'))).toBeNull();
    expect(dropRefusal(s, ['x'], to('Vocal'))).toBeNull();
    expect(dropRefusal(s, ['x'], null)).toBeNull();
  });

  it('says why a track takes no recordings', () => {
    expect(dropRefusal(s, ['x'], to('Beat'))).toBe('Beat takes no recordings');
    expect(dropRefusal(s, ['x'], to('Piano'))).toBe('Piano takes no recordings');
    expect(dropRefusal(s, ['x'], to('Porch'))).toBe('Porch is a reference');
    expect(dropRefusal(s, ['x'], to('Band'))).toBe('Band is a group');
  });

  it('keeps a Drums or Keys clip and a reference on their own tracks, where they still move along', () => {
    expect(dropRefusal(s, ['d'], to('Vocal'))).toBe('A Drums clip stays on its track');
    expect(dropRefusal(s, ['k'], null)).toBe('A Keys clip stays on its track');
    expect(dropRefusal(s, ['r'], null)).toBe('A reference stays on its track');
    expect(dropRefusal(s, ['d'], to('Beat'))).toBeNull();
  });

  it('keeps clips picked on several tracks on those', () => {
    expect(dropRefusal(s, ['x', 'g'], null)).toBe('These clips are on several tracks');
    expect(dropRefusal(s, ['x', 'g'], to('Vocal'))).toBeNull();
    expect(trackOfClips(s, ['x', 'g'])).toBeNull();
    expect(trackOfClips(s, ['x', 'y'])?.id).toBe('Vocal');
  });

  it('offers the tracks that take a clip, but its own', () => {
    expect(tracksToMoveTo(s, 'x', s.tracks).map((t) => t.id)).toEqual(['Guitar']);
    expect(tracksToMoveTo(s, 'd', s.tracks)).toEqual([]);
  });
});

describe('clipsToTrack', () => {
  it('puts the clip on the other track, as it was, and off its own', () => {
    const x = clip('x', 4, 2, { offset: 1, fadeIn: 0.5, fadeInShape: 'steep', db: 3 });
    const out = clipsToTrack(song([track('a', [x, clip('y', 8, 2)]), track('b', [])]), ['x'], 'b', 0, true, newId, LATER);
    expect(places(out, 'a')).toEqual([['y', 8, 2]]);
    expect(out.tracks[1].clips).toEqual([x]);
    expect(out.updatedAt).toBe(LATER.toISOString());
  });

  it('moves it along on the way, never before the song, with the gaps between several kept', () => {
    const s = song([track('a', [clip('x', 1, 2), clip('y', 5, 2)]), track('b', [])]);
    expect(places(clipsToTrack(s, ['x', 'y'], 'b', 3, true, newId, LATER), 'b')).toEqual([['x', 4, 2], ['y', 8, 2]]);
    expect(places(clipsToTrack(s, ['x', 'y'], 'b', -9, true, newId, LATER), 'b')).toEqual([['x', 0, 2], ['y', 4, 2]]);
  });

  it('plays in place of what it lands on', () => {
    const out = clipsToTrack(song([track('a', [clip('x', 4, 2)]), track('b', [clip('under', 0, 10)])]), ['x'], 'b', 0, true, () => 'rest', LATER);
    const on = out.tracks[1].clips;
    expect(on.map((c) => c.id).sort()).toEqual(['rest', 'under', 'x']);
    expect(on.find((c) => c.id === 'under')!.length).toBeCloseTo(4, 1);
    expect(on.find((c) => c.id === 'rest')!.start).toBeCloseTo(6, 1);
  });

  it('makes a track for it at the end, named like any new one', () => {
    const out = clipsToTrack(song([track('a', [clip('x', 4, 2)])]), ['x'], null, 1, true, newId, LATER);
    expect(out.tracks).toHaveLength(2);
    expect(out.tracks[1]).toMatchObject({ name: 'Track 2', volume: 1, clips: [{ id: 'x', start: 5 }] });
    expect(out.tracks[1].effects).toBeUndefined();
  });

  it('changes nothing where it cannot go', () => {
    const s = song([track('a', [clip('x', 4, 2)]), track('b', [], drums)]);
    for (const to of ['b', 'a', 'gone']) expect(clipsToTrack(s, ['x'], to, 2, true, newId, LATER)).toBe(s);
    expect(clipsToTrack(s, ['gone'], 'b', 2, true, newId, LATER)).toBe(s);
  });

  it('takes what the lines did over it along, and off the track it left, when lines move with clips', () => {
    const volumeLine = { on: true, points: [{ at: 0, db: 0 }, { at: 4, db: 0 }, { at: 4, db: -12 }, { at: 6, db: -12 }, { at: 6, db: 0 }] };
    const s = song([track('a', [clip('w', 0, 4), clip('x', 4, 2), clip('y', 6, 4)], { volumeLine }), track('b', [])]);
    const out = clipsToTrack(s, ['x'], 'b', 10, true, newId, LATER);
    expect(out.tracks[0].volumeLine!.points.every((p) => p.db === 0)).toBe(true);
    expect(out.tracks[1].volumeLine!.points).toEqual(expect.arrayContaining([{ at: 14, db: -12 }, { at: 16, db: -12 }]));
    const left = clipsToTrack(s, ['x'], 'b', 10, false, newId, LATER);
    expect(left.tracks[0].volumeLine).toEqual(volumeLine);
    expect(left.tracks[1].volumeLine).toBeUndefined();
  });
});

describe('carriedAlong', () => {
  it('holds a clip carried straight up or down in its place in time, then follows without a jump', () => {
    expect([0, 5, -LIFT_SLACK].map(carriedAlong)).toEqual([0, 0, 0]);
    expect(carriedAlong(LIFT_SLACK + 1)).toBe(1);
    expect(carriedAlong(-LIFT_SLACK - 20)).toBe(-20);
  });
});

describe('clipLanding', () => {
  const s = song([track('Vocal', [clip('x', 2, 2), clip('y', 6, 2)]), track('Guitar', [clip('g', 0, 2)]), track('Beat', [clip('d', 0, 8)], drums)]);
  // Guitar has a tab lane of 40 under it.
  const rows = [{ height: 60, under: 0 }, { height: 60, under: 40 }, { height: 60, under: 0 }, { height: 48, under: 0 }];
  const land = (dx: number, dy: number, ids = ['x'], clipId = ids[0], over: Partial<Parameters<typeof clipLanding>[0]> = {}) =>
    clipLanding({ song: s, ids, clipId, shown: [...s.tracks, null], rows, rowH: 60, dx, dy, pps: 10, snap: null, ...over });

  it('is the row under the middle of the clip, with what is shown under a track counting as that track', () => {
    expect(land(0, 29)).toMatchObject({ index: 0, stays: true, refusal: null });
    expect(land(0, 31)).toMatchObject({ index: 1, stays: false, refusal: null });
    expect(land(0, 125)).toMatchObject({ index: 1 });
    expect(land(0, 140)).toMatchObject({ index: 2, refusal: 'Beat takes no recordings' });
    expect(land(0, 195)).toMatchObject({ index: 3, stays: false, refusal: null });
  });

  it('is the first or last row past either end', () => {
    expect(land(0, -500)!.index).toBe(0);
    expect(land(0, 900)!.index).toBe(3);
  });

  it('goes along with the finger, by whole steps with Snap on, and never before the song', () => {
    expect(land(LIFT_SLACK, 60)!.by).toBe(0);
    expect(land(LIFT_SLACK + 13, 60)!.by).toBeCloseTo(1.3, 9);
    expect(land(LIFT_SLACK + 13, 60, ['x'], 'x', { snap: { step: 0.5, origin: 0 } })!.by).toBe(1.5);
    expect(land(-400, 60)!.by).toBe(-2);
    // The earliest of several holds them all, whichever one is held.
    expect(land(-400, 60, ['x', 'y'], 'y')!.by).toBe(-2);
  });

  it('moves clips picked on several tracks along on theirs only', () => {
    expect(land(40, 60, ['x', 'g'], 'x')).toMatchObject({ index: 1, stays: true, refusal: null });
    expect(land(40, 195, ['x', 'g'], 'x')).toMatchObject({ index: 3, stays: false, refusal: 'These clips are on several tracks' });
  });

  it('is nowhere once the clip is gone', () => {
    expect(land(0, 0, ['gone'])).toBeNull();
  });
});
