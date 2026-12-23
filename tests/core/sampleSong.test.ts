import { describe, expect, it } from 'vitest';
import { parseLine } from '../../src/core/chords';
import { drumPlan, drumsRefusal } from '../../src/core/drums';
import { DEFAULT_SETTINGS, Library, MemoryFiles, parseSettings } from '../../src/core/library';
import { notePlan } from '../../src/core/noteSound';
import { SAMPLE_MELODY, SAMPLE_SECONDS, addsSample, isSampleSong, sampleLine, sampleSong } from '../../src/core/sampleSong';
import { nativeBeat } from '../../src/core/songBeat';

const now = new Date(2026, 11, 23, 12);

describe('sampleSong', () => {
  const song = sampleSong(now);

  it('has something on every tab: chords in the lyrics, and tracks the app can play itself', () => {
    expect(song.lyrics.split('\n').some((l) => { const p = parseLine(l, false); return p.kind === 'lyric' && p.segments.some((s) => s.chord); })).toBe(true);
    expect(song.tracks.map((t) => t.name)).toEqual(['Melody', 'Keys', 'Bass', 'Drums']);
    for (const t of song.tracks.filter((x) => x.notes)) expect(notePlan(t, nativeBeat(song))).not.toBeNull();
    expect(drumsRefusal(song)).toBeNull();
    expect(drumPlan(song, song.tracks[3])).not.toBeNull();
  });

  it('keeps its melody inside the song, one note at a time', () => {
    const end = song.sections[1].end;
    SAMPLE_MELODY.forEach((n, i) => {
      expect(n.start + n.length).toBeLessThanOrEqual(end + 0.001);
      const next = SAMPLE_MELODY[i + 1];
      if (next) expect(n.start + n.length).toBeLessThanOrEqual(next.start + 0.001);
    });
    expect(new Set(SAMPLE_MELODY.map((n) => n.id)).size).toBe(SAMPLE_MELODY.length);
    expect(SAMPLE_SECONDS).toBeGreaterThan(end);
  });

  it('is saved, listed and deleted like any song, and two devices share one', async () => {
    const library = new Library(new MemoryFiles(), '/songs');
    await library.saveSong(song, null);
    expect((await library.listSongs()).songs.map((s) => s.title)).toEqual(['Porch Light']);
    expect(sampleSong(new Date(2026, 11, 24)).id).toBe(song.id);
    await library.deleteSong(song.id);
    expect((await library.listSongs()).songs).toEqual([]);
  });
});

describe('addsSample', () => {
  const first = { added: false, walkthroughSeen: false, listed: true, songs: 0, unreadable: 0, web: false };
  it('is for a first launch with no songs, once', () => {
    expect(addsSample(first)).toBe(true);
    expect(addsSample({ ...first, added: true })).toBe(false);
    expect(addsSample({ ...first, walkthroughSeen: true })).toBe(false);
    expect(addsSample({ ...first, listed: false })).toBe(false);
    expect(addsSample({ ...first, songs: 3 })).toBe(false);
    expect(addsSample({ ...first, unreadable: 1 })).toBe(false);
    expect(addsSample({ ...first, web: true })).toBe(false);
  });
  it('is remembered', () => {
    expect(DEFAULT_SETTINGS.sampleAdded).toBe(false);
    expect(parseSettings(JSON.stringify({ sampleAdded: true })).sampleAdded).toBe(true);
  });
});

it('says what it is in the list until its first note is put away', () => {
  const song = sampleSong(now);
  expect(isSampleSong(song)).toBe(true);
  expect(sampleLine(song, [])).toBe('Open it to see what a song can hold');
  expect(sampleLine(song, ['sampleLyrics'])).toBeNull();
  expect(sampleLine({ id: 'other' }, [])).toBeNull();
});
