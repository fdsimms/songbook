import { describe, expect, it } from 'vitest';
import { shareSongsJson, SHARE_SONGS, WIDGET_BARS, WIDGET_SONGS, widgetJson, widgetSongs, widgetWave, widgetWaveSong } from '../../src/core/widget';
import type { SongSummary } from '../../src/core/types';

function summary(id: string, updatedAt: string): SongSummary {
  return { id, title: `Song ${id}`, status: 'idea', color: 'ember', kind: 'original', artist: '', instrumental: false, latestTake: null, mix: null, takeCount: 0, trackCount: 0, updatedAt, firstLine: `Line ${id}`, lyricLines: [], tags: [] };
}

describe('widgetSongs', () => {
  it('gives the songs changed last, newest first, with their first lines and colors', () => {
    const songs = ['1', '2', '3', '4', '5', '6'].map((n) => summary(n, `2026-12-0${n}T10:00`));
    const out = widgetSongs(songs);
    expect(out).toHaveLength(WIDGET_SONGS);
    expect(out[0]).toEqual({ id: '6', title: 'Song 6', line: 'Line 6', status: 'idea', color: '#FF8F63' });
    expect(out.map((s) => s.id)).toEqual(['6', '5', '4', '3']);
  });

  it("says a cover's artist, or Instrumental, in place of the lyrics", () => {
    const line = (changes: Partial<SongSummary>) => widgetSongs([{ ...summary('1', '2026-12-01T10:00'), ...changes }])[0].line;
    expect(line({ kind: 'cover', artist: 'The Band' })).toBe('The Band');
    expect(line({ instrumental: true })).toBe('Instrumental');
    expect(line({ firstLine: '' })).toBe('');
  });

  it('writes the same text for the same songs in any order', () => {
    const a = [summary('1', '2026-12-01T10:00'), summary('2', '2026-12-02T10:00')];
    expect(widgetJson(a, null)).toBe(widgetJson([...a].reverse(), null));
    expect(JSON.parse(widgetJson([], null))).toEqual({ version: 2, songs: [] });
  });
});

describe("the widget's waveform", () => {
  const take = { file: 'a.m4a', duration: 3 } as SongSummary['latestTake'];

  it('is of the newest song, when it has something recorded', () => {
    const older = { ...summary('1', '2026-12-01T10:00'), latestTake: take };
    const newer = summary('2', '2026-12-02T10:00');
    expect(widgetWaveSong([older, { ...newer, latestTake: take }])?.id).toBe('2');
    expect(widgetWaveSong([older, newer])).toBeNull();
    expect(widgetWaveSong([])).toBeNull();
  });

  it('has the bars each size draws, the loudest at full height', () => {
    const wave = widgetWave(Array.from({ length: 300 }, (_, i) => (i + 1) / 600))!;
    for (const size of ['small', 'medium', 'large'] as const) {
      expect(wave[size]).toHaveLength(WIDGET_BARS[size]);
      expect(Math.max(...wave[size])).toBe(1);
      expect(Math.min(...wave[size])).toBeGreaterThan(0);
    }
    expect(JSON.parse(widgetJson([summary('1', '2026-12-01T10:00')], wave)).wave).toEqual(wave);
  });

  it('is left out with nothing to draw', () => {
    expect(widgetWave([])).toBeNull();
    expect(widgetWave([0, 0, 0])).toBeNull();
    expect(widgetJson([summary('1', '2026-12-01T10:00')], null)).not.toContain('wave');
  });
});

describe('shareSongsJson', () => {
  it('gives the songs changed last, with both colors for the dot', () => {
    const songs = Array.from({ length: 10 }, (_, i) => summary(String(i), `2026-12-0${i}T10:00`));
    const out = JSON.parse(shareSongsJson(songs)) as { songs: { id: string; title: string; light: string; dark: string }[] };
    expect(out.songs).toHaveLength(SHARE_SONGS);
    expect(out.songs[0]).toEqual({ id: '9', title: 'Song 9', light: '#C9501D', dark: '#FF8F63' });
  });

  it('writes the same text for the same songs in any order', () => {
    const a = [summary('1', '2026-12-01T10:00'), summary('2', '2026-12-02T10:00')];
    expect(shareSongsJson(a)).toBe(shareSongsJson([...a].reverse()));
    expect(JSON.parse(shareSongsJson([]))).toEqual({ version: 1, songs: [] });
  });
});
