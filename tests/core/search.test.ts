import { describe, expect, it } from 'vitest';
import { isStale, searchSongs, sortSongs } from '../../src/core/search';
import type { SongSummary } from '../../src/core/types';

function summary(id: string, title: string, lyricLines: string[], tags: string[] = []): SongSummary {
  return { id, title, status: 'writing', color: 'ember', kind: 'original', artist: '', latestTake: null, takeCount: 0, trackCount: 0, updatedAt: '', firstLine: lyricLines[0] ?? '', lyricLines, tags };
}

const songs = [
  summary('a', 'Porch Light', ['Leave the porch light on for me', "I'll be late but I'll be home", 'All the roads I know by heart']),
  summary('b', 'Rivers', ['Down by the water', 'Where the river bends'], ['slow']),
];

describe('searchSongs', () => {
  it('finds a line anywhere in the lyrics, not only the first, and shows it', () => {
    expect(searchSongs(songs, 'roads i know')).toEqual([{ song: songs[0], line: 'All the roads I know by heart' }]);
  });

  it('ignores case, curly quotes and extra spaces', () => {
    expect(searchSongs(songs, 'I’ll  BE late').map((m) => m.line)).toEqual(["I'll be late but I'll be home"]);
  });

  it('needs every word, but not next to each other', () => {
    expect(searchSongs(songs, 'porch heart').map((m) => m.song.id)).toEqual(['a']);
    expect(searchSongs(songs, 'porch river')).toEqual([]);
  });

  it('shows no extra line for a title, a tag or the first line, which the row already says', () => {
    expect(searchSongs(songs, 'rivers')[0].line).toBeNull();
    expect(searchSongs(songs, 'slow')[0].line).toBeNull();
    expect(searchSongs(songs, 'leave the')[0].line).toBeNull();
  });

  it('lists every song for an empty search', () => {
    expect(searchSongs(songs, '  ')).toHaveLength(2);
  });
});

describe('sortSongs', () => {
  const at = (iso: string, title: string, status: SongSummary['status']): SongSummary => ({ ...summary(title, title, []), updatedAt: iso, status });
  const list = [
    at('2026-12-01T10:00', 'The Rivers', 'demo'),
    at('2026-12-03T10:00', 'Song 10', 'idea'),
    at('2026-12-02T10:00', 'song 2', 'idea'),
    at('2026-11-01T10:00', 'Porch Light', 'writing'),
  ];

  it('puts the latest change first', () => {
    expect(sortSongs(list, 'edited').map((s) => s.title)).toEqual(['Song 10', 'song 2', 'The Rivers', 'Porch Light']);
  });

  it('sorts titles the way people read them', () => {
    expect(sortSongs(list, 'title').map((s) => s.title)).toEqual(['Porch Light', 'The Rivers', 'song 2', 'Song 10']);
  });

  it('groups by status, ideas first, newest first in each', () => {
    expect(sortSongs(list, 'status').map((s) => s.title)).toEqual(['Song 10', 'song 2', 'Porch Light', 'The Rivers']);
  });
});

describe('isStale', () => {
  const now = new Date(2026, 11, 11, 12);
  it('is an idea or a song being written left for over a month', () => {
    expect(isStale({ status: 'idea', updatedAt: new Date(2026, 10, 1).toISOString() }, now)).toBe(true);
    expect(isStale({ status: 'writing', updatedAt: new Date(2026, 10, 1).toISOString() }, now)).toBe(true);
    expect(isStale({ status: 'idea', updatedAt: new Date(2026, 11, 1).toISOString() }, now)).toBe(false);
  });
  it('leaves demos, finished songs and unreadable dates alone', () => {
    expect(isStale({ status: 'done', updatedAt: new Date(2025, 1, 1).toISOString() }, now)).toBe(false);
    expect(isStale({ status: 'demo', updatedAt: new Date(2025, 1, 1).toISOString() }, now)).toBe(false);
    expect(isStale({ status: 'idea', updatedAt: '' }, now)).toBe(false);
  });
});
