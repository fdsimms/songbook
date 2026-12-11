import { describe, expect, it } from 'vitest';
import {
  addTake,
  clipsUsingTake,
  editSong,
  exportFileName,
  ideaTitle,
  newSong,
  nextTakeName,
  nextTrackName,
  parseSong,
  removeTake,
  serializeSong,
  summarize,
  takeToNewTrack,
} from '../../src/core/song';
import type { Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);

function take(id: string, name = 'Take 1'): Take {
  return { id, file: `audio/${id}.m4a`, name, duration: 8, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

describe('newSong', () => {
  it('starts empty, as an idea', () => {
    const s = newSong('  ', NOW);
    expect(s.title).toBe('Untitled');
    expect(s.status).toBe('idea');
    expect(s.createdAt).toBe(NOW.toISOString());
  });
  it('titles a quick idea by its day', () => {
    expect(ideaTitle(NOW)).toBe('Idea, Dec 11');
  });
});

describe('changes', () => {
  it('returns a new song with updatedAt moved', () => {
    const s = newSong('A', NOW);
    const e = editSong(s, { lyrics: 'la' }, LATER);
    expect(e.lyrics).toBe('la');
    expect(e.updatedAt).toBe(LATER.toISOString());
    expect(s.lyrics).toBe('');
  });

  it('numbers takes and tracks past the highest used', () => {
    let s = newSong('A', NOW);
    expect(nextTakeName(s)).toBe('Take 1');
    s = addTake(s, take('a', 'Take 4'), NOW);
    s = addTake(s, take('b', 'Chorus idea'), NOW);
    expect(nextTakeName(s)).toBe('Take 5');
    expect(nextTrackName(s)).toBe('Track 1');
  });

  it('removing a take removes the clips that played it', () => {
    let s = addTake(newSong('A', NOW), take('a'), NOW);
    s = takeToNewTrack(s, 'a', NOW);
    expect(s.tracks).toHaveLength(1);
    expect(s.tracks[0].clips[0]).toMatchObject({ takeId: 'a', start: 0, offset: 0, length: 8 });
    expect(clipsUsingTake(s, 'a')).toBe(1);
    s = removeTake(s, 'a', LATER);
    expect(s.takes).toEqual([]);
    expect(s.tracks[0].clips).toEqual([]);
  });
});

describe('parseSong', () => {
  it('reads back what was written', () => {
    let s = addTake(newSong('A', NOW), take('a'), NOW);
    s = takeToNewTrack(editSong(s, { bpm: 92, key: 'G', tags: ['love'] }, NOW), 'a', NOW);
    expect(parseSong(serializeSong(s))).toEqual(s);
  });

  it('fills in what is missing and drops clips with no take', () => {
    const s = parseSong(
      JSON.stringify({
        id: 'x',
        status: 'weird',
        bpm: -3,
        takes: [{ id: 't' }, { name: 'no id' }],
        tracks: [{ id: 'tr', volume: 9, clips: [{ id: 'c1', takeId: 't', length: 2 }, { id: 'c2', takeId: 'gone' }] }],
      }),
    );
    expect(s.title).toBe('Untitled');
    expect(s.status).toBe('idea');
    expect(s.bpm).toBeNull();
    expect(s.takes).toEqual([{ id: 't', file: 'audio/t.m4a', name: 'Take', duration: 0, recordedAt: s.createdAt, starred: false, note: '' }]);
    expect(s.tracks[0].volume).toBe(1);
    expect(s.tracks[0].clips.map((c) => c.id)).toEqual(['c1']);
  });

  it('reads a clip\'s fades, and leaves off one of none', () => {
    const s = parseSong(
      JSON.stringify({
        id: 'x',
        takes: [{ id: 't' }],
        tracks: [{ id: 'tr', clips: [{ id: 'c1', takeId: 't', length: 4, fadeIn: 0.5, fadeOut: 0 }] }],
      }),
    );
    expect(s.tracks[0].clips[0]).toEqual({ id: 'c1', takeId: 't', start: 0, offset: 0, length: 4, fadeIn: 0.5 });
  });

  it('reads a track\'s effects, and leaves them off a track that has none', () => {
    const s = parseSong(
      JSON.stringify({
        id: 'x',
        tracks: [{ id: 'a', clips: [], effects: { reverb: { on: true, kind: 'hall', amount: 0.5 } } }, { id: 'b', clips: [] }],
      }),
    );
    expect(s.tracks[0].effects?.reverb).toEqual({ on: true, kind: 'hall', amount: 0.5 });
    expect('effects' in s.tracks[1]).toBe(false);
  });

  it('refuses a file with no id', () => {
    expect(() => parseSong('{}')).toThrow();
    expect(() => parseSong('not json')).toThrow();
  });
});

describe('summarize', () => {
  it('counts and finds the first line', () => {
    const s = editSong(addTake(newSong('A', NOW), take('a'), NOW), { lyrics: '[Verse]\n[G]Hold [C]on' }, NOW);
    expect(summarize(s)).toMatchObject({ title: 'A', takeCount: 1, trackCount: 0, firstLine: 'Hold on' });
  });

  it('keeps every sung line for search, chords and section names out', () => {
    const s = editSong(newSong('A', NOW), { lyrics: '[Verse]\n[G]Hold [C]on\n\n[Chorus]\nLet it [D]go' }, NOW);
    expect(summarize(s).lyricLines).toEqual(['Hold on', 'Let it go']);
  });
});

describe('exportFileName', () => {
  it('keeps what a file name can hold', () => {
    expect(exportFileName('Porch Light')).toBe('Porch Light');
    expect(exportFileName('AC/DC: "Live"?')).toBe('AC-DC- -Live--');
    expect(exportFileName('  ...hidden ')).toBe('hidden');
    expect(exportFileName('   ')).toBe('Untitled');
  });
});
