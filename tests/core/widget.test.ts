import { describe, expect, it } from 'vitest';
import { shareSongsJson, SHARE_SONGS, widgetJson, widgetSongs, WIDGET_SONGS } from '../../src/core/widget';
import type { SongSummary } from '../../src/core/types';

function summary(id: string, updatedAt: string): SongSummary {
  return { id, title: `Song ${id}`, status: 'idea', color: 'ember', kind: 'original', artist: '', instrumental: false, latestTake: null, mix: null, takeCount: 0, trackCount: 0, updatedAt, firstLine: `Line ${id}`, lyricLines: [], tags: [] };
}

describe('widgetSongs', () => {
  it('gives the songs changed last, newest first, with their first lines', () => {
    const songs = ['1', '2', '3', '4', '5', '6'].map((n) => summary(n, `2026-12-0${n}T10:00`));
    const out = widgetSongs(songs);
    expect(out).toHaveLength(WIDGET_SONGS);
    expect(out[0]).toEqual({ id: '6', title: 'Song 6', line: 'Line 6', status: 'idea' });
    expect(out.map((s) => s.id)).toEqual(['6', '5', '4', '3']);
  });

  it('writes the same text for the same songs in any order', () => {
    const a = [summary('1', '2026-12-01T10:00'), summary('2', '2026-12-02T10:00')];
    expect(widgetJson(a)).toBe(widgetJson([...a].reverse()));
    expect(JSON.parse(widgetJson([]))).toEqual({ version: 1, songs: [] });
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
