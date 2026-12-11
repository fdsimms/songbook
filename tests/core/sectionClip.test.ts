import { describe, expect, it } from 'vitest';
import { FADE_STEPS } from '../../src/core/loop';
import {
  ALARM_CLIP_FADE,
  ALARM_CLIP_SECONDS,
  clipEndGain,
  sectionClipLength,
  sectionClipName,
  sectionClipSegments,
  sectionLabels,
} from '../../src/core/sectionClip';
import type { ScheduledClip } from '../../src/core/timeline';

function clip(start: number, length: number, extra: Partial<ScheduledClip> = {}): ScheduledClip {
  return { trackId: 't', file: 'audio/a.m4a', start, offset: 0, length, fadeIn: 0, fadeOut: 0, ...extra };
}

describe('a section shared as an alarm clip', () => {
  it('is the section, at most 29 seconds', () => {
    expect(sectionClipLength({ start: 10, end: 30 })).toBe(20);
    expect(sectionClipLength({ start: 10, end: 70 })).toBe(ALARM_CLIP_SECONDS);
    expect(sectionClipLength({ start: 10, end: 10 })).toBe(0);
  });

  it('takes the part of each clip inside the section, starting at 0', () => {
    const schedule = [clip(0, 60), clip(25, 10, { offset: 3 }), clip(100, 5)];
    const segments = sectionClipSegments(schedule, { start: 20, end: 40 });
    const flat = segments.filter((s) => s.gainFrom === undefined);
    // The first clip from 20 s into its file, up to where the fade-out starts.
    expect(flat[0]).toEqual({ clip: 0, at: 0, offset: 20, length: 20 - ALARM_CLIP_FADE });
    // The second from where it starts in the section, 5 s in.
    expect(segments.find((s) => s.clip === 1)).toMatchObject({ at: 5, offset: 3 });
    // The third is outside the section.
    expect(segments.some((s) => s.clip === 2)).toBe(false);
  });

  it('fades out over the last two seconds, down to silence', () => {
    const segments = sectionClipSegments([clip(0, 60)], { start: 0, end: 20 });
    const ramp = segments.filter((s) => s.gainFrom !== undefined);
    expect(ramp).toHaveLength(FADE_STEPS);
    expect(ramp[0].at).toBeCloseTo(20 - ALARM_CLIP_FADE);
    expect(ramp[0].gainFrom).toBeCloseTo(1);
    expect(ramp[ramp.length - 1].gainTo).toBeCloseTo(0);
    // The pieces run on without a gap to the clip's end.
    const end = ramp[ramp.length - 1];
    expect(end.at + end.length).toBeCloseTo(20);
    expect(ramp.every((s, i) => i === 0 || Math.abs(ramp[i - 1].at + ramp[i - 1].length - s.at) < 1e-9)).toBe(true);
  });

  it('stops at 29 seconds in a long section, fading there', () => {
    const segments = sectionClipSegments([clip(0, 120)], { start: 30, end: 90 });
    const last = segments[segments.length - 1];
    expect(last.at + last.length).toBeCloseTo(ALARM_CLIP_SECONDS);
    expect(last.offset + last.length).toBeCloseTo(30 + ALARM_CLIP_SECONDS);
    expect(last.gainTo).toBeCloseTo(0);
  });

  it('keeps a clip’s own fade and multiplies the end fade into it', () => {
    // The clip fades out over its last 4 s, 16 to 20, across the clip's end fade (18 to 20).
    const segments = sectionClipSegments([clip(0, 20, { fadeOut: 4 })], { start: 0, end: 20 });
    const at17 = segments.find((s) => s.at <= 17 && s.at + s.length > 17)!;
    expect(at17.gainFrom).toBeLessThan(1);
    // In the end fade both apply, so the level is below either alone.
    const at19 = segments.find((s) => s.at <= 19 && s.at + s.length > 19)!;
    expect(at19.gainFrom!).toBeLessThan(clipEndGain(20, at19.at) + 1e-9);
  });

  it('fades a very short section over a quarter of it', () => {
    const segments = sectionClipSegments([clip(0, 10)], { start: 0, end: 4 });
    const ramp = segments.filter((s) => s.gainFrom !== undefined);
    expect(ramp[0].at).toBeCloseTo(3);
  });

  it('is empty where nothing plays', () => {
    expect(sectionClipSegments([clip(50, 10)], { start: 0, end: 20 })).toEqual([]);
    expect(sectionClipSegments([clip(0, 10)], { start: 5, end: 5 })).toEqual([]);
  });

  it('numbers sections that share a name', () => {
    expect(sectionLabels([{ name: 'Verse' }, { name: 'Chorus' }, { name: 'Verse' }, { name: ' ' }])).toEqual(['Verse', 'Chorus', 'Verse 2', 'Section']);
    expect(sectionLabels([{ name: 'Verse 2' }, { name: 'Verse' }, { name: 'Verse' }])).toEqual(['Verse 2', 'Verse', 'Verse 3']);
  });

  it('is named after the song and the section, cutting a long title rather than the section', () => {
    expect(sectionClipName('Rise', 'Chorus')).toBe('Rise (Chorus)');
    expect(sectionClipName('AC/DC', 'Verse')).toBe('AC-DC (Verse)');
    expect(sectionClipName('', 'Verse')).toBe('Untitled (Verse)');
    const long = sectionClipName('x'.repeat(100), 'Chorus');
    expect(long.endsWith(' (Chorus)')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(80);
  });
});
