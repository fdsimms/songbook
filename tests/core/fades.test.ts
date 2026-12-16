import { describe, expect, it } from 'vitest';
import { trackLines } from '../../src/core/duck';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { lateFadePoints, placedFades } from '../../src/core/fades';
import { stemsPlan } from '../../src/core/mixdown';
import { addTake, addTrack, newSong, newTrack } from '../../src/core/song';
import { scheduleOf } from '../../src/core/timeline';
import type { Clip, Song, Track } from '../../src/core/types';
import { lineDbAt } from '../../src/core/volume';

const NOW = new Date(2026, 11, 15, 12);
const clip = (over: Partial<Clip> = {}): Clip => ({ id: 'c', takeId: 'g', start: 0, offset: 5, length: 50, ...over });
function track(clips: Clip[], compressed = true): Track {
  const effects = structuredClone(DEFAULT_EFFECTS);
  effects.compression.on = compressed;
  return { ...newTrack('Guitar', NOW), id: 't', clips, effects };
}
function song(t: Track): Song {
  let s = newSong('Porch Light', NOW);
  s = addTake(s, { id: 'g', file: 'audio/g.m4a', name: 'Guitar', duration: 60, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
  return addTrack(s, t, NOW);
}

describe('placedFades', () => {
  it('plays the ending fade out after the effects when the track is compressed', () => {
    const c = clip({ fadeOut: 7.5 });
    expect(placedFades(track([c]), c)).toEqual({ fadeIn: 0, fadeOut: 0, lateFadeOut: 7.5 });
  });

  it('does the same for the opening fade in', () => {
    const c = clip({ fadeIn: 2 });
    expect(placedFades(track([c]), c)).toEqual({ fadeIn: 0, fadeOut: 0, lateFadeIn: 2 });
  });

  it('leaves fades on the clip without compression', () => {
    const c = clip({ fadeIn: 2, fadeOut: 7.5 });
    expect(placedFades(track([c], false), c)).toEqual({ fadeIn: 2, fadeOut: 7.5 });
  });

  it('leaves a fade short enough to be there for a click on the clip', () => {
    const c = clip({ fadeIn: 0.05, fadeOut: 0.3 });
    expect(placedFades(track([c]), c)).toEqual({ fadeIn: 0.05, fadeOut: 0.3 });
  });

  it('leaves a fade on the clip where another clip plays during or after it', () => {
    const a = clip({ fadeOut: 5 });
    const later = clip({ id: 'd', start: 60, length: 5 });
    expect(placedFades(track([a, later]), a).fadeOut).toBe(5);
    const b = clip({ id: 'b', start: 48, length: 10, fadeIn: 2 });
    expect(placedFades(track([a, b]), b).fadeIn).toBe(2);
  });

  it('counts a split clip that ends where the fade begins as out of the way', () => {
    const a = clip({ length: 40 });
    const b = clip({ id: 'b', start: 40, length: 10, fadeOut: 10 });
    expect(placedFades(track([a, b]), b).lateFadeOut).toBe(10);
  });

  it('leaves a note track alone', () => {
    const c = clip({ fadeOut: 7.5 });
    const t = { ...track([c]), notes: {} as Track['notes'] };
    expect(placedFades(t, c).fadeOut).toBe(7.5);
  });
});

describe('a fade after the effects', () => {
  const s = song(track([clip({ fadeIn: 2, fadeOut: 8 })]));
  const points = lateFadePoints(scheduleOf(s), 't');

  it('is silent at both ends and full in between', () => {
    expect(lineDbAt(points, 0)).toBe(-120);
    expect(lineDbAt(points, 2)).toBe(0);
    expect(lineDbAt(points, 30)).toBe(0);
    expect(lineDbAt(points, 42)).toBe(0);
    expect(lineDbAt(points, 50)).toBe(-120);
  });

  it('follows the equal-power curve a clip fade has', () => {
    expect(lineDbAt(points, 46)).toBeCloseTo(-3, 1);
  });

  it('is part of the volume line the engine follows, on top of the track\'s own', () => {
    const own = { ...s, tracks: s.tracks.map((t) => ({ ...t, volumeLine: { on: true, points: [{ at: 0, db: -6 }] } })) };
    const flat = trackLines(own, scheduleOf(own), {}).t;
    const line = Array.from({ length: flat.length / 2 }, (_, i) => ({ at: flat[2 * i], db: flat[2 * i + 1] }));
    expect(lineDbAt(line, 30)).toBeCloseTo(-6, 1);
    expect(lineDbAt(line, 46)).toBeCloseTo(-9, 1);
  });

  it('stays on the clip in a stem as recorded, which has no volume line', () => {
    const plan = stemsPlan(s, ['t'], 'dry', {})!;
    expect(plan.stems[0].schedule[0]).toMatchObject({ fadeIn: 2, fadeOut: 8 });
    expect(plan.stems[0].schedule[0].lateFadeOut).toBeUndefined();
  });

  it('is in the volume line of a stem as mixed', () => {
    const plan = stemsPlan(s, ['t'], 'mix', {})!;
    expect(plan.stems[0].mix[0].volumeLine.length).toBeGreaterThan(0);
  });
});
