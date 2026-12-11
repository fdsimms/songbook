import { describe, expect, it } from 'vitest';
import { searchSongs } from '../../src/core/search';
import type { SongSummary } from '../../src/core/types';

function summary(id: string, title: string, lyricLines: string[], tags: string[] = []): SongSummary {
  return { id, title, status: 'writing', takeCount: 0, trackCount: 0, updatedAt: '', firstLine: lyricLines[0] ?? '', lyricLines, tags };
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
