import { describe, expect, it } from 'vitest';
import { asReference, isCover, ownTakes, referenceTakes, withoutReference } from '../../src/core/cover';
import { filterByKind, searchSongs } from '../../src/core/search';
import { addTake, editSong, newSong, parseSong, serializeSong, summarize, takeToNewTrack } from '../../src/core/song';
import { mergeSong } from '../../src/core/merge';
import { mergePlan } from '../../src/core/mixdown';
import { scheduleOf } from '../../src/core/timeline';
import type { Take } from '../../src/core/types';

const now = new Date(2026, 10, 11, 12);
const take = (id: string, extra: Partial<Take> = {}): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration: 10, recordedAt: now.toISOString(), starred: false, note: '', ...extra });

function cover() {
  return editSong(newSong('Wonderwall', now), { kind: 'cover', artist: 'Oasis', originalKey: 'F#m' }, now);
}

describe('a cover', () => {
  it('is a song marked as someone else\'s, with an artist and the original key', () => {
    const song = cover();
    expect(isCover(song)).toBe(true);
    expect(song.artist).toBe('Oasis');
    expect(song.originalKey).toBe('F#m');
  });

  it('goes back to an original, and a blank artist or key is no field at all', () => {
    const back = editSong(editSong(cover(), { artist: '  ', originalKey: '' }, now), { kind: undefined }, now);
    expect(isCover(back)).toBe(false);
    expect('kind' in back).toBe(false);
    expect('artist' in back).toBe(false);
    expect('originalKey' in back).toBe(false);
  });

  it('reads back from its file, and a song with none of it reads back as before', () => {
    const song = addTake(cover(), asReference(take('orig')), now);
    expect(parseSong(serializeSong(song))).toEqual(song);
    const plain = newSong('Plain', now);
    const text = serializeSong(plain);
    expect(text).not.toMatch(/kind|artist|originalKey|reference/);
    expect(parseSong(text)).toEqual(plain);
  });
});

describe('reference takes', () => {
  const song = addTake(addTake(cover(), asReference(take('orig')), now), take('mine'), now);

  it('are told apart from the person\'s own takes', () => {
    expect(referenceTakes(song).map((t) => t.id)).toEqual(['orig']);
    expect(ownTakes(song).map((t) => t.id)).toEqual(['mine']);
  });

  it('go in Layers on a reference track, and a take of the person\'s own does not', () => {
    expect(takeToNewTrack(song, 'orig', now).tracks[0].reference).toBe(true);
    expect(takeToNewTrack(song, 'mine', now).tracks[0].reference).toBeUndefined();
  });

  it('are left out of what Share mix and Merge tracks work from', () => {
    const layered = takeToNewTrack(takeToNewTrack(song, 'orig', now), 'mine', now);
    expect(layered.tracks).toHaveLength(2);
    const mixed = withoutReference(layered);
    expect(mixed.tracks.map((t) => t.name)).toEqual(['mine']);
    expect(scheduleOf(mixed).map((c) => c.file)).toEqual(['audio/mine.m4a']);
    // Even picked on purpose, a reference track is not merged.
    expect(mergePlan(layered, layered.tracks.map((t) => t.id), {})?.schedule.map((c) => c.file)).toEqual(['audio/mine.m4a']);
    expect(withoutReference(song)).toBe(song);
  });

  it('keep their reference mark on the track through a save and a read', () => {
    const layered = takeToNewTrack(song, 'orig', now);
    expect(parseSong(serializeSong(layered)).tracks[0].reference).toBe(true);
  });

  it('don\'t count as a take or as the latest take in the song list', () => {
    const only = addTake(cover(), asReference(take('orig')), now);
    expect(summarize(only).takeCount).toBe(0);
    expect(summarize(only).latestTake).toBeNull();
    expect(summarize(song).takeCount).toBe(1);
    expect(summarize(song).latestTake?.file).toBe('audio/mine.m4a');
  });

  it('keep their mark through a merge of two devices', () => {
    const withRef = addTake(cover(), asReference(take('orig')), now);
    const merged = mergeSong(cover(), withRef, editSong(cover(), { artist: 'Oasis (live)' }, now));
    expect(merged.takes[0].reference).toBe(true);
    expect(merged.artist).toBe('Oasis (live)');
  });
});

describe('the song list', () => {
  const a = summarize(cover());
  const b = summarize(newSong('Porch Light', now));

  it('shows the artist only for a cover', () => {
    expect(a).toMatchObject({ kind: 'cover', artist: 'Oasis' });
    expect(summarize(editSong(editSong(newSong('X', now), { kind: 'cover', artist: 'Oasis' }, now), { kind: undefined }, now)).artist).toBe('');
  });

  it('filters by whose song it is', () => {
    expect(filterByKind([a, b], 'all')).toHaveLength(2);
    expect(filterByKind([a, b], 'cover').map((s) => s.title)).toEqual(['Wonderwall']);
    expect(filterByKind([a, b], 'original').map((s) => s.title)).toEqual(['Porch Light']);
  });

  it('finds a cover by its artist', () => {
    expect(searchSongs([a, b], 'oasis').map((m) => m.song.title)).toEqual(['Wonderwall']);
  });
});
