import { describe, expect, it } from 'vitest';
import { editAlbum, newAlbum } from '../../src/core/album';
import { newScrap } from '../../src/core/scraps';
import { newSetlist } from '../../src/core/setlist';
import { INLINE_LIMIT, nameTier, rememberSearch, RECENT_LIMIT, scrapTitle, SHEET_SONG_LIMIT, sheetSongs, spotlightHits, type SpotlightHit, type SpotlightSources } from '../../src/core/spotlight';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/library';
import type { SongSummary } from '../../src/core/types';

const now = new Date(2026, 11, 15, 12);

function summary(id: string, title: string, lyricLines: string[] = []): SongSummary {
  return { id, title, status: 'writing', color: 'ember', kind: 'original', artist: '', instrumental: false, latestTake: null, mix: null, takeCount: 0, trackCount: 0, updatedAt: '', firstLine: lyricLines[0] ?? '', lyricLines, tags: [] };
}

const none: SpotlightSources = { commands: [], offers: [], parts: [], scraps: [], setlists: [], albums: [] };

/** A hit as a short label, to compare lists by. */
function label(h: SpotlightHit): string {
  switch (h.kind) {
    case 'offer':
      return `offer:${h.offer.id}`;
    case 'part':
      return `part:${h.part.id}`;
    case 'command':
      return `command:${h.command.id}`;
    case 'screen':
      return `screen:${h.screen.id}`;
    case 'setting':
      return `setting:${h.entry.id}`;
    case 'setlist':
      return `setlist:${h.setlist.name}`;
    case 'album':
      return `album:${h.album.name}`;
    case 'scrap':
      return `scrap:${h.scrap.text}`;
  }
}

const labels = (query: string, sources = none, limit = 20) => spotlightHits(query, sources, limit).hits.map(label);

describe('nameTier', () => {
  it('ranks words that start the name over words inside it, over words only in its other words', () => {
    expect(nameTier('Recently Deleted', ['rec'])).toBe(3);
    expect(nameTier('Recently Deleted', ['ntly'])).toBe(2);
    expect(nameTier('Speaker', ['latency'], ['delay', 'latency'])).toBe(1);
    expect(nameTier('Speaker', ['guitar'], ['delay'])).toBe(0);
  });

  it('needs every word', () => {
    expect(nameTier('Click volume', ['click', 'volume'])).toBe(3);
    expect(nameTier('Click volume', ['click', 'tempo'])).toBe(0);
  });
});

describe('spotlightHits', () => {
  it('finds a setting by the words someone might use for it', () => {
    expect(labels('latency')).toContain('setting:bluetooth');
    expect(labels('dark mode')).toEqual(['setting:theme']);
  });

  it('finds screens, and the screens a Settings row opens', () => {
    expect(labels('ear')).toContain('screen:ear');
    expect(labels('font')).toContain('setting:font');
    expect(labels('trash')).toEqual(['setting:deleted']);
  });

  it('puts a name that starts with the search over one that only holds it', () => {
    // "Microphone" comes first in Settings, but only holds "phone"; the other starts a word with it.
    const got = labels('phone');
    expect(got.indexOf('setting:rawInput')).toBeLessThan(got.indexOf('setting:microphone'));
  });

  it('finds setlists and albums by name, and an album with no name by "Untitled album"', () => {
    const sources = { ...none, setlists: [newSetlist('Friday at the Crow', now)], albums: [newAlbum(now), editAlbum(newAlbum(now), { name: 'Kitchen Tapes' }, now)] };
    expect(labels('crow', sources)).toEqual(['setlist:Friday at the Crow']);
    expect(labels('kitchen', sources)).toEqual(['album:Kitchen Tapes']);
    expect(labels('untitled', sources)).toEqual(['album:Untitled album']);
  });

  it('finds scraps the way Scraps does, by their words or tags', () => {
    const sources = { ...none, scraps: [newScrap('Leave the porch light on for me', ['chorus'], now), newScrap('Rain on the tin roof', [], now)] };
    expect(labels('porch', sources)).toEqual(['scrap:Leave the porch light on for me']);
    expect(labels('chorus', sources)).toEqual(['scrap:Leave the porch light on for me']);
  });

  it('searches nothing but songs for a single letter', () => {
    expect(spotlightHits('a', none, 20)).toEqual({ hits: [], total: 0 });
    expect(spotlightHits('  ', none, 20)).toEqual({ hits: [], total: 0 });
  });

  it('cuts to the limit and counts what it cut', () => {
    const { hits, total } = spotlightHits('delay', none, INLINE_LIMIT);
    expect(hits).toHaveLength(INLINE_LIMIT);
    expect(total).toBeGreaterThan(INLINE_LIMIT);
  });
});

describe('commands in spotlightHits', () => {
  const commands = [
    { id: 'new-song', title: 'New song', keywords: ['start', 'write'] },
    { id: 'record-idea', title: 'Record an idea', subtitle: 'Saves it to Scraps', keywords: ['voice memo'] },
  ];
  const withCommands = { ...none, commands };

  it('finds a command by its name or its other words', () => {
    expect(labels('new song', withCommands)).toEqual(['command:new-song']);
    expect(labels('voice memo', withCommands)).toEqual(['command:record-idea']);
  });

  it('puts a command before a screen or setting that matches as well', () => {
    expect(labels('rec', withCommands)[0]).toBe('command:record-idea');
    expect(labels('rec', withCommands)).toContain('setting:deleted');
  });

  it('puts the picked track\'s command before the screen\'s own that match as well', () => {
    const both = { ...none, commands: [{ id: 'song-record', title: 'Record a take', keywords: [] }, { id: 'track-arm', title: 'Record on Vocals', keywords: [], context: 'Vocals' }] };
    expect(labels('record', both).slice(0, 2)).toEqual(['command:track-arm', 'command:song-record']);
  });

  it('puts what matches in the song first, keeping the order it came in', () => {
    const parts = [
      { id: 'section:a', kind: 'section' as const, title: 'Chorus', target: { tab: 'layers' as const, open: { kind: 'section' as const, id: 'a' } } },
      { id: 'workOn:b', kind: 'workOn' as const, title: 'Rushed the chorus', target: { tab: 'lyrics' as const, at: 'workOn' as const } },
    ];
    const loop = { id: 'section-loop:a', title: 'Loop the Chorus', keywords: [] };
    const got = labels('chorus', { ...none, parts, commands: [loop] });
    expect(got[0]).toBe('part:section:a');
    expect(got.indexOf('part:section:a')).toBeLessThan(got.indexOf('part:workOn:b'));
    expect(got).toContain('command:section-loop:a');
  });

  it('puts an offer before everything, and counts it in the limit', () => {
    const offer = { id: 'tempo' as const, title: 'Set the tempo to 92 BPM', subtitle: 'Now 84 BPM', changes: { bpm: 92 } };
    const hits = spotlightHits('tempo 92', { ...withCommands, offers: [offer] }, 1);
    expect(hits.hits.map(label)).toEqual(['offer:tempo']);
  });
});

describe('sheetSongs', () => {
  it('shows nothing for an empty search, rather than every song', () => {
    expect(sheetSongs([summary('a', 'Porch Light')], ' ')).toEqual({ shown: [], more: 0 });
  });

  it('finds songs as the song list does, and counts the ones past the first few', () => {
    const songs = Array.from({ length: SHEET_SONG_LIMIT + 2 }, (_, i) => summary(String(i), `Light ${i}`));
    const { shown, more } = sheetSongs(songs, 'light');
    expect(shown).toHaveLength(SHEET_SONG_LIMIT);
    expect(more).toBe(2);
    expect(sheetSongs([summary('a', 'Porch Light', ['Leave it on', 'All the roads I know'])], 'roads').shown[0].line).toBe('All the roads I know');
  });
});

describe('rememberSearch', () => {
  it('puts the newest first, once, and keeps a few', () => {
    expect(rememberSearch(['capo', 'delay'], 'Delay ')).toEqual(['Delay', 'capo']);
    expect(rememberSearch([], '  ')).toEqual([]);
    const many = Array.from({ length: RECENT_LIMIT }, (_, i) => `q${i}`);
    expect(rememberSearch(many, 'new')).toEqual(['new', ...many.slice(0, RECENT_LIMIT - 1)]);
  });
});

describe('recent searches in settings', () => {
  it('start empty, and keep only text, at most a few', () => {
    expect(DEFAULT_SETTINGS.recentSearches).toEqual([]);
    expect(parseSettings(JSON.stringify({ recentSearches: ['capo', 3, '', 'delay'] })).recentSearches).toEqual(['capo', 'delay']);
    expect(parseSettings(JSON.stringify({ recentSearches: 'capo' })).recentSearches).toEqual([]);
    expect(parseSettings(JSON.stringify({ recentSearches: Array.from({ length: 9 }, (_, i) => `q${i}`) })).recentSearches).toHaveLength(RECENT_LIMIT);
  });
});

describe('scrapTitle', () => {
  it('is the first line of words, or Recording for a scrap with none', () => {
    expect(scrapTitle({ text: 'Rain on the roof\nand more' })).toBe('Rain on the roof');
    expect(scrapTitle({ text: '  ' })).toBe('Recording');
  });
});
