import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { lateFadePoints } from '../../src/core/fades';
import { FADE_SHAPES, fadeCurve, fadeShapeOf, FIRST_FADE, setFadeShape } from '../../src/core/fadeShape';
import { fadeGain, songSegments } from '../../src/core/loop';
import { layOver } from '../../src/core/overlap';
import { reversedClip } from '../../src/core/reverse';
import { addTake, addTrack, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import { scheduleOf, setFade, splitClip, trimEnd } from '../../src/core/timeline';
import type { Clip, FadeShape, Song } from '../../src/core/types';
import { lineDbAt } from '../../src/core/volume';

const NOW = new Date(2026, 11, 25, 12);
const clip = (over: Partial<Clip> = {}): Clip => ({ id: 'c', takeId: 'a', start: 0, offset: 1, length: 10, ...over });
const song = (c: Clip, compressed = false): Song => {
  const effects = structuredClone(DEFAULT_EFFECTS);
  effects.compression.on = compressed;
  const s = addTake(newSong('Song', NOW), { id: 'a', file: 'audio/a.m4a', name: 'a', duration: 20, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
  return addTrack(s, { ...newTrack('Vocal', NOW), id: 't', clips: [c], effects }, NOW);
};

describe('fadeCurve', () => {
  it('goes from silent to full, always up, whatever the shape', () => {
    for (const { shape } of FADE_SHAPES) {
      expect(fadeCurve(shape, 0)).toBe(0);
      expect(fadeCurve(shape, 1)).toBeCloseTo(1, 9);
      for (let i = 1; i <= 20; i++) expect(fadeCurve(shape, i / 20)).toBeGreaterThan(fadeCurve(shape, (i - 1) / 20));
      expect(fadeCurve(shape, -1)).toBe(0);
      expect(fadeCurve(shape, 2)).toBeCloseTo(1, 9);
    }
  });

  it('is louder early the rounder it is', () => {
    const half = (s: FadeShape) => fadeCurve(s, 0.5);
    expect(half('round')).toBeCloseTo(Math.SQRT1_2, 9);
    expect(half('straight')).toBe(0.5);
    expect(half('s')).toBe(0.5);
    expect(half('steep')).toBe(0.125);
    expect(fadeCurve('s', 0.25)).toBeLessThan(0.25);
    expect(fadeCurve(undefined, 0.3)).toBe(fadeCurve('round', 0.3));
  });
});

describe('setFadeShape', () => {
  it('shapes the fade that is there, and starts one where there is none', () => {
    expect(setFadeShape(clip({ fadeIn: 2 }), 'in', 'steep')).toEqual(clip({ fadeIn: 2, fadeInShape: 'steep' }));
    expect(setFadeShape(clip(), 'out', 's')).toEqual(clip({ fadeOut: FIRST_FADE, fadeOutShape: 's' }));
    expect(setFadeShape(clip(), 'in', 'round')).toEqual(clip({ fadeIn: FIRST_FADE }));
  });

  it('keeps nothing for Round, so a song that never picked one reads back the same', () => {
    expect(setFadeShape(clip({ fadeOut: 2, fadeOutShape: 's' }), 'out', 'round')).toEqual(clip({ fadeOut: 2 }));
  });

  it('starts a fade no longer than the clip has room for, and none where the other fade takes it all', () => {
    const tight = setFadeShape(clip({ fadeIn: 9.75 }), 'out', 'steep');
    expect(tight).toMatchObject({ fadeOut: 0.25, fadeOutShape: 'steep' });
    const full = clip({ fadeIn: 10 });
    expect(setFadeShape(full, 'out', 'steep')).toBe(full);
  });

  it('says which shape each fade has, and none where there is no fade', () => {
    const c = clip({ fadeIn: 1, fadeOut: 1, fadeOutShape: 'steep' });
    expect([fadeShapeOf(c, 'in'), fadeShapeOf(c, 'out')]).toEqual(['round', 'steep']);
    expect(fadeShapeOf(clip({ fadeInShape: 's' }), 'in')).toBeNull();
  });
});

describe('a shape goes with its fade', () => {
  const shaped = clip({ fadeIn: 2, fadeInShape: 'steep', fadeOut: 3, fadeOutShape: 's' });

  it('through longer, shorter and trimmed', () => {
    expect(setFade(shaped, 'in', 1.234)).toMatchObject({ fadeIn: 1.234, fadeInShape: 'steep' });
    expect(trimEnd(shaped, { duration: 20 }, -2)).toMatchObject({ fadeInShape: 'steep', fadeOutShape: 's' });
  });

  it('and is gone with it, so the next one starts Round', () => {
    const none = setFade(shaped, 'in', 0);
    expect('fadeInShape' in none).toBe(false);
    expect(setFade(none, 'in', 1)).not.toHaveProperty('fadeInShape');
    // Even one left behind by something that only took the length off.
    expect(setFade({ ...shaped, fadeIn: 0 }, 'in', 0.02)).not.toHaveProperty('fadeInShape');
  });

  it('to the half it is on when the clip is split', () => {
    const [a, b] = splitClip(shaped, 5, 'd')!;
    expect(a).toMatchObject({ fadeInShape: 'steep' });
    expect(a).not.toHaveProperty('fadeOutShape');
    expect(b).toMatchObject({ fadeOutShape: 's' });
    expect(b).not.toHaveProperty('fadeInShape');
  });

  it('to the other end when the clip is reversed', () => {
    expect(reversedClip(shaped, { id: 'r', duration: 10 })).toMatchObject({ fadeIn: 3, fadeInShape: 's', fadeOut: 2, fadeOutShape: 'steep' });
  });

  it('but not to the crossfade a clip laid over it makes', () => {
    const [under] = layOver([shaped], [clip({ id: 'd', start: 6, length: 4 })], () => 'x');
    expect(under.fadeOut).toBeLessThan(0.1);
    expect(under).not.toHaveProperty('fadeOutShape');
    expect(under).toMatchObject({ fadeInShape: 'steep' });
  });

  it('through saving and opening the song, and one this version does not know reads as Round', () => {
    const back = parseSong(serializeSong(song(shaped)));
    expect(back.tracks[0].clips[0]).toEqual(shaped);
    const odd = parseSong(serializeSong(song({ ...shaped, fadeInShape: 'wobbly' as FadeShape, fadeOut: undefined })));
    expect(odd.tracks[0].clips[0]).toEqual(clip({ fadeIn: 2 }));
  });
});

describe('what plays', () => {
  it('ramps the clip along the shape', () => {
    const s = song(clip({ fadeIn: 2, fadeInShape: 'steep', fadeOut: 4, fadeOutShape: 'straight' }));
    const [c] = scheduleOf(s);
    expect(fadeGain(c, 1 + 1)).toBeCloseTo(0.125, 9);
    expect(fadeGain(c, 1 + 10 - 1)).toBeCloseTo(0.25, 9);
    // The engine's ramps meet on the curve.
    for (const seg of songSegments([c])) if (seg.gainFrom !== undefined) expect(seg.gainFrom).toBeCloseTo(fadeGain(c, seg.offset), 9);
  });

  it('follows it after the effects too, on a track with Compression on', () => {
    const points = lateFadePoints(scheduleOf(song(clip({ fadeIn: 2, fadeInShape: 'steep', fadeOut: 4, fadeOutShape: 'straight' }), true)), 't');
    expect(lineDbAt(points, 1)).toBeCloseTo(20 * Math.log10(0.125), 1);
    expect(lineDbAt(points, 8)).toBeCloseTo(20 * Math.log10(0.5), 1);
  });
});
