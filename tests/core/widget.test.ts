import { describe, expect, it } from 'vitest';
import { widgetJson, widgetSongs, WIDGET_SONGS } from '../../src/core/widget';
import type { SongSummary } from '../../src/core/types';

function summary(id: string, updatedAt: string): SongSummary {
  return { id, title: `Song ${id}`, status: 'idea', color: 'ember', kind: 'original', artist: '', instrumental: false, latestTake: null, takeCount: 0, trackCount: 0, updatedAt, firstLine: `Line ${id}`, lyricLines: [], tags: [] };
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
