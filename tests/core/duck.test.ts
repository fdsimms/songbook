import { describe, expect, it } from 'vitest';
import { drumPlan, newDrumTrack, placeDrums, OTHER_BARS } from '../../src/core/drums';
import { duckDips, duckFiles, duckHint, duckOf, HIT_ATTACK, hitDips, hitFiles, hitLevelsKey, hitTimes, isHeard, LEVEL_BUCKET, parseDuck, soundingSpans, trackLines, withDips, type Levels } from '../../src/core/duck';
import { lineDbAt } from '../../src/core/volume';
import { ONSET_BUCKET } from '../../src/core/tighten';
import { mergePlan, stemsPlan } from '../../src/core/mixdown';
import { addTake, addTrack, editTrack, newSong, newTrack } from '../../src/core/song';
import { mixOf, scheduleOf } from '../../src/core/timeline';
import type { Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 12, 12);

/** A file's levels: `loud` in the (start, end) stretches of file time, a quiet room everywhere else. */
function levelsOf(seconds: number, stretches: [number, number][], loud = 0.5): number[] {
  return Array.from({ length: Math.round(seconds / LEVEL_BUCKET) }, (_, i) => {
    const t = i * LEVEL_BUCKET + LEVEL_BUCKET / 2;
    return stretches.some(([a, b]) => t >= a && t < b) ? loud : 0.01;
  });
}

/**
 * A Guitar under a Vocal. The Vocal's clip starts at 2 s, 1 s into its take, so file time f plays at
 * song time f + 1. It sings 2 to 3 s and 3.2 to 4 s into the take (one phrase with a short breath),
 * then 6 to 6.5 s.
 */
function song(): Song {
  let s = newSong('Porch Light', NOW);
  s = addTake(s, { id: 'g', file: 'audio/g.m4a', name: 'Guitar', duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
  s = addTake(s, { id: 'v', file: 'audio/v.m4a', name: 'Vocal', duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
  s = addTrack(s, { ...newTrack('Guitar', NOW), id: 'gt', clips: [{ id: 'c1', takeId: 'g', start: 0, offset: 0, length: 10 }], duck: { on: true, under: 'vt', db: 6 } }, NOW);
  s = addTrack(s, { ...newTrack('Vocal', NOW), id: 'vt', clips: [{ id: 'c2', takeId: 'v', start: 2, offset: 1, length: 6 }] }, NOW);
  return s;
}
const LEVELS: Levels = { 'audio/v.m4a': levelsOf(10, [[2, 3], [3.2, 4], [6, 6.5]]) };
const guitar = (s: Song) => s.tracks.find((t) => t.id === 'gt')!;

describe('turning a track down under another', () => {
  it('is on only when switched on and under another track of the song', () => {
    const s = song();
    expect(duckOf(guitar(s), s.tracks)).toEqual({ on: true, under: 'vt', db: 6 });
    expect(duckOf({ ...guitar(s), duck: { on: false, under: 'vt', db: 6 } }, s.tracks)).toBeNull();
    expect(duckOf({ ...guitar(s), duck: { on: true, under: 'gt', db: 6 } }, s.tracks)).toBeNull();
    expect(duckOf({ ...guitar(s), duck: { on: true, under: 'gone', db: 6 } }, s.tracks)).toBeNull();
  });

  it('reads only the recordings of a track something is under, and only while it can be heard', () => {
    const s = song();
    expect(duckFiles(s, scheduleOf(s))).toEqual(['audio/v.m4a']);
    const muted = editTrack(s, 'vt', { muted: true }, NOW);
    expect(isHeard(muted, 'vt')).toBe(false);
    expect(duckFiles(muted, scheduleOf(muted))).toEqual([]);
  });

  it('finds when the other track sounds, in song time, filling in short breaths', () => {
    const s = song();
    expect(soundingSpans(['vt'], scheduleOf(s), LEVELS)).toEqual([
      [3, 5],
      [7, 7.5],
    ]);
    // Only what the clip plays: past its end (7 s into the take) nothing counts, and the quiet part it
    // does play is quiet next to the rest of the take.
    const loudAfter: Levels = { 'audio/v.m4a': levelsOf(10, [[7.5, 9]]) };
    expect(soundingSpans(['vt'], scheduleOf(s), loudAfter)).toEqual([]);
    // A recording not read yet counts as silent.
    expect(soundingSpans(['vt'], scheduleOf(s), {})).toEqual([]);
    // A take of near silence never counts, however loud its loudest moment is next to the rest.
    const hiss: Levels = { 'audio/v.m4a': levelsOf(10, [[2, 3]], 0.002).map((v) => (v === 0.01 ? 0.0001 : v)) };
    expect(soundingSpans(['vt'], scheduleOf(s), hiss)).toEqual([]);
  });

  it('hears each clip at its own volume', () => {
    // The same singing again at 12 s, turned down 30 dB: far under the loudest, so it isn't counted.
    let s = song();
    s = { ...s, tracks: s.tracks.map((t) => (t.id === 'vt' ? { ...t, clips: [...t.clips, { id: 'c3', takeId: 'v', start: 12, offset: 1, length: 6, db: -30 }] } : t)) };
    expect(soundingSpans(['vt'], scheduleOf(s), LEVELS)).toEqual([
      [3, 5],
      [7, 7.5],
    ]);
  });

  it('goes down quickly before each span and comes back up slowly after', () => {
    const s = song();
    expect(duckDips(s, guitar(s), scheduleOf(s), LEVELS)).toEqual([
      { at: 2.95, db: 0 },
      { at: 3, db: -6 },
      { at: 5, db: -6 },
      { at: 5.5, db: 0 },
      { at: 6.95, db: 0 },
      { at: 7, db: -6 },
      { at: 7.5, db: -6 },
      { at: 8, db: 0 },
    ]);
  });

  it('holds the lower level where one way back up meets the next way down', () => {
    let s = song();
    s = editTrack(s, 'gt', { duck: { on: true, under: 'vt', db: 10 } }, NOW);
    // 0.4 s apart: past the hold, inside the release.
    const close: Levels = { 'audio/v.m4a': levelsOf(10, [[2, 3], [3.4, 4]]) };
    const dips = duckDips(s, guitar(s), scheduleOf(s), close);
    expect(dips.map((p) => p.at)).toEqual([2.95, 3, 4, 4.35, 4.4, 4.5, 5, 5.5]);
    // At 4.35 s the first release is 70% of the way back up, and the next attack hasn't begun: -3 dB, not 0.
    expect(dips.find((p) => p.at === 4.35)!.db).toBe(-3);
    // Where the first release would still be at -2 dB, the second span already holds it at -10.
    expect(dips.find((p) => p.at === 4.4)!.db).toBe(-10);
    expect(dips.find((p) => p.at === 4.5)!.db).toBe(-10);
  });

  it('makes no dips while the other track is muted or the levels are not read', () => {
    const s = song();
    expect(duckDips(editTrack(s, 'vt', { muted: true }, NOW), guitar(s), scheduleOf(s), LEVELS)).toEqual([]);
    expect(duckDips(s, guitar(s), scheduleOf(s), {})).toEqual([]);
  });

  it('adds the dips to the track\'s own volume line, keeping its jumps', () => {
    const own = [
      { at: 0, db: -2 },
      { at: 4, db: -2 },
      { at: 4, db: 1 },
    ];
    const dips = [
      { at: 3, db: 0 },
      { at: 3.5, db: -6 },
      { at: 5, db: -6 },
    ];
    expect(withDips(own, dips)).toEqual([
      { at: 0, db: -2 },
      { at: 3, db: -2 },
      { at: 3.5, db: -8 },
      { at: 4, db: -8 },
      { at: 4, db: -5 },
      { at: 5, db: -5 },
    ]);
    expect(withDips([], dips)).toEqual(dips);
    expect(withDips(own, [])).toEqual(own);
  });

  it('puts the dips in the song\'s mix, its stems and a merge without the track it is under', () => {
    const s = song();
    const line = trackLines(s, scheduleOf(s), LEVELS).gt;
    expect(line.slice(0, 4)).toEqual([2.95, 0, 3, -6]);
    expect(mixOf(s, LEVELS).find((e) => e.trackId === 'gt')!.volumeLine).toEqual(line);
    expect(mixOf(s, LEVELS).find((e) => e.trackId === 'vt')!.volumeLine).toEqual([]);
    // A stem of the Guitar alone still dips under the Vocal, so the stems add up to the mix.
    expect(stemsPlan(s, ['gt'], 'mix', LEVELS)!.stems[0].mix[0].volumeLine).toEqual(line);
    expect(stemsPlan(s, ['gt'], 'dry', LEVELS)!.stems[0].mix[0].volumeLine).toEqual([]);
    expect(mergePlan(s, ['gt'], LEVELS)!.mix[0].volumeLine).toEqual(line);
  });

  it('reads the setting from a song file', () => {
    expect(parseDuck({ on: true, under: 'vt', db: 6 })).toEqual({ on: true, under: 'vt', db: 6 });
    expect(parseDuck({ on: 'yes', under: 'vt', db: 40 })).toEqual({ on: false, under: 'vt', db: 12 });
    expect(parseDuck({ on: true, under: 'vt' })).toEqual({ on: true, under: 'vt', db: 6 });
    expect(parseDuck({ on: true, db: 6 })).toBeNull();
    expect(parseDuck(null)).toBeNull();
    const pump = { on: true, under: 'vt', db: 6, onHits: true, sound: 'snare', back: 1 };
    expect(parseDuck(pump)).toEqual(pump);
    // A drum or a time the app doesn't have is left out, so its own starting one is used.
    expect(parseDuck({ ...pump, onHits: 'yes', sound: 'gong', back: 3 })).toEqual({ on: true, under: 'vt', db: 6 });
  });
});

/** The Guitar pumping under a Drums track, at 125 BPM (a beat is 0.48 s): a kick on every beat, snares on 2 and 4. */
function house(more: object = {}): Song {
  let s: Song = { ...song(), bpm: 125 };
  s = addTrack(s, { ...newDrumTrack(s, NOW), id: 'dt', drums: { beats: { [OTHER_BARS]: { steps: { kick: [2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0], snare: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0] }, swing: 0 } } } }, NOW);
  s = placeDrums(s, 'dt', drumPlan(s, s.tracks.find((t) => t.id === 'dt')!)!, 'made/d.m4a', NOW);
  return editTrack(s, 'gt', { duck: { on: true, under: 'dt', db: 12, onHits: true, ...more } }, NOW);
}

describe('turning a track down on each hit', () => {
  it('goes all the way down by each kick and is back up before the next', () => {
    const s = house();
    // No recording to read: the Drums track's own beats say when it hits.
    expect(duckFiles(s, scheduleOf(s))).toEqual([]);
    expect(hitFiles(s, scheduleOf(s))).toEqual([]);
    const dips = duckDips(s, guitar(s), scheduleOf(s), {});
    for (let beat = 0; beat < 12; beat++) {
      expect(lineDbAt(dips, beat * 0.48), `beat ${beat}`).toBeCloseTo(-12, 5);
      // A dotted eighth later, and still just before the next kick.
      expect(lineDbAt(dips, beat * 0.48 + 0.36)).toBeCloseTo(0, 5);
      expect(lineDbAt(dips, (beat + 1) * 0.48 - HIT_ATTACK)).toBeCloseTo(0, 5);
    }
    expect(dips.every((p, i) => i === 0 || p.at >= dips[i - 1].at)).toBe(true);
    expect(trackLines(s, scheduleOf(s), {}).gt).toEqual(dips.flatMap((p) => [p.at, p.db]));
  });

  it('follows the drum picked, and stops with the drums', () => {
    const s = house();
    expect(hitTimes(s, 'dt', 'snare', scheduleOf(s), {}).slice(0, 2).map((t) => Math.round(t * 100) / 100)).toEqual([0.48, 1.44]);
    expect(hitTimes(s, 'dt', 'tom', scheduleOf(s), {})).toEqual([]);
    // The drums cut to beats 3 and 4, moved a second later: only those kicks count, where they play now.
    const cut = { ...s, tracks: s.tracks.map((t) => (t.id === 'dt' ? { ...t, clips: [{ ...t.clips[0], start: 1.96, offset: 0.96, length: 0.96 }] } : t)) };
    expect(hitTimes(cut, 'dt', 'kick', scheduleOf(cut), {}).map((t) => Math.round(t * 100) / 100)).toEqual([1.96, 2.44]);
    expect(duckDips(editTrack(s, 'dt', { muted: true }, NOW), guitar(s), scheduleOf(s), {})).toEqual([]);
  });

  it('takes a chord as one hit, on a Keys track', () => {
    let s = song();
    s = addTake(s, { id: 'k', file: 'made/k.m4a', name: 'Keys', duration: 4, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
    const notes = [60, 64, 67].map((pitch, i) => ({ id: `n${i}`, pitch, start: 1 + i * 0.01, length: 1, velocity: 90 }));
    s = addTrack(s, { ...newTrack('Keys', NOW), id: 'kt', notes: { notes }, clips: [{ id: 'kc', takeId: 'k', start: 0, offset: 0, length: 4 }] }, NOW);
    expect(hitTimes(s, 'kt', 'kick', scheduleOf(s), {})).toEqual([1]);
  });

  it('finds hits in a recording from finer levels than its dips are otherwise read by', () => {
    const s = editTrack(song(), 'gt', { duck: { on: true, under: 'vt', db: 6, onHits: true } }, NOW);
    expect(duckFiles(s, scheduleOf(s))).toEqual([]);
    expect(hitFiles(s, scheduleOf(s))).toEqual(['audio/v.m4a']);
    const fine = Array.from({ length: 10 / ONSET_BUCKET }, (_, i) => 0.8 * Math.exp(-((i * ONSET_BUCKET) % 0.5) / 0.08));
    const hits = hitTimes(s, 'vt', 'kick', scheduleOf(s), { [hitLevelsKey('audio/v.m4a')]: fine });
    // The clip plays take seconds 1 to 7 from song second 2.
    expect(hits.length).toBeGreaterThanOrEqual(11);
    for (const h of hits) expect(Math.abs(h * 2 - Math.round(h * 2))).toBeLessThan(0.02);
    expect(hitTimes(s, 'vt', 'kick', scheduleOf(s), {})).toEqual([]);
  });

  it('turns down again from wherever it had got to when hits come fast', () => {
    const dips = hitDips([1, 1.1], 10, 0.36);
    expect(lineDbAt(dips, 1)).toBe(-10);
    expect(lineDbAt(dips, 1.1)).toBe(-10);
    expect(lineDbAt(dips, 1.08)).toBeCloseTo(-8, 5);
    expect(dips.every((p, i) => i === 0 || p.at > dips[i - 1].at)).toBe(true);
    // A hit right at the start has no room to go down first.
    expect(hitDips([0], 6, 0.3)[0]).toEqual({ at: 0, db: -6 });
  });

  it('says what it does, and when there is nothing to follow', () => {
    const s = house();
    const drums = s.tracks.find((t) => t.id === 'dt')!;
    const d = guitar(s).duck!;
    expect(duckHint(s, drums, d, 10)).toBe('Each time the kick hits on the Drums, this track goes down 10 dB. It comes back up over a dotted 1/8 note.');
    expect(duckHint(s, drums, { ...d, sound: 'openHat' }, 10)).toBe('There are no open hat hits on the Drums, so this track stays where it is.');
    expect(duckHint(s, s.tracks.find((t) => t.id === 'vt')!, d, 6)).toContain('Each time a note starts on the Vocal');
    expect(duckHint(s, drums, { ...d, onHits: false }, 6)).toBe('While the Drums sounds, this track goes down 6 dB. It comes back up when the Drums stops.');
    expect(duckHint(s, null, d, 6)).toBe('Pick a track for this one to go under.');
  });
});
