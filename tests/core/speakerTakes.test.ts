import { describe, expect, it } from 'vitest';
import { lanesOf } from '../../src/core/comp';
import { addTake, newSong, newTrack, nextTakeName } from '../../src/core/song';
import { couldntTakeOutText, isWithoutSong, keepsPlayed, playedUnder, swapBack, swapTakes, takenOutText, withoutSong, worthKeeping } from '../../src/core/speakerTakes';
import type { Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 20, 12);
const take = (id: string, more: Partial<Take> = {}): Take => ({ id, file: `audio/${id}.m4a`, name: `Take ${id}`, duration: 8, recordedAt: NOW.toISOString(), starred: false, note: '', ...more });
const track = (id: string, more: Partial<Track> = {}): Track => ({ ...newTrack(id, NOW), id, ...more });
const clip = (id: string, takeId: string, start = 0) => ({ id, takeId, start, offset: 0, length: 4 });
const songWith = (takes: Take[], tracks: Track[]): Song => ({ ...newSong('Song', NOW), takes, tracks });

describe('playedUnder', () => {
  const tracks = [track('a'), track('b')];
  const schedule = [{ trackId: 'a' }, { trackId: 'b' }];
  const segments = [{ clip: 0, at: 0, length: 4 }];

  it('is the song when a track is heard from where the recording begins', () => {
    expect(playedUnder({ schedule, segments, clicks: [{ time: 0 }] }, tracks, 2)).toBe('song');
  });

  it('is the click once nothing else is heard, and nothing after a count-in alone', () => {
    const clicks = [{ time: 3 }, { time: 5 }];
    expect(playedUnder({ schedule, segments, clicks }, tracks, 4)).toBe('click');
    expect(playedUnder({ schedule, segments, clicks }, [track('a', { muted: true }), track('b')], 0)).toBe('click');
    expect(playedUnder({ schedule, segments, clicks }, tracks, 6)).toBeNull();
  });

  it('leaves out the track the recording silences', () => {
    expect(playedUnder({ schedule, segments, clicks: [] }, tracks, 0, 'a')).toBeNull();
    expect(playedUnder({ schedule, segments, clicks: [] }, tracks, 0, 'b')).toBe('song');
  });
});

it('keeps what plays only on the speaker, with the setting on', () => {
  expect(keepsPlayed(true, 'speaker', 'song')).toBe(true);
  expect(keepsPlayed(true, 'speaker', null)).toBe(false);
  expect(keepsPlayed(false, 'speaker', 'song')).toBe(false);
  expect(keepsPlayed(true, 'wired', 'song')).toBe(false);
  expect(keepsPlayed(true, 'bluetooth', 'song')).toBe(false);
});

it('keeps a version only when it differs from the recording', () => {
  expect(worthKeeping({ recording: 0.1, taken: 0.05 })).toBe(true);
  expect(worthKeeping({ recording: 0.1, taken: 0.001 })).toBe(false);
  expect(worthKeeping({ recording: 0.1, taken: 0.2 })).toBe(false);
  expect(worthKeeping({ recording: 0, taken: 0 })).toBe(false);
});

describe('withoutSong', () => {
  const made = take('v', { name: 'whatever', db: 3 });

  it('is the recording again, with its marks and a level of its own', () => {
    const marks = [{ id: 'm', at: 2, text: 'great line' }];
    const version = withoutSong(made, take('7', { marks, db: 9 }), 'song', 'l2', 12);
    expect(version).toMatchObject({ id: 'v', name: 'Take 7, song taken out', note: 'Made from Take 7, with the song the microphone heard from the speaker taken out.', marks, db: 12 });
    expect(version.loop).toBeUndefined();
    expect(withoutSong(made, take('7'), 'click', 'l2', undefined).db).toBeUndefined();
    expect(withoutSong(made, take('7', { loop: { id: 'l1', pass: 2, at: 0.1 } }), 'song', 'l2', 1).loop).toEqual({ id: 'l2', pass: 2, at: 0.1 });
  });

  it("doesn't use up the next take's number", () => {
    const version = withoutSong(made, take('1'), 'click', 'l2', undefined);
    expect(isWithoutSong(version)).toBe(true);
    expect(isWithoutSong(take('1'))).toBe(false);
    expect(nextTakeName(addTake(songWith([take('1')], []), version, NOW))).toBe('Take 2');
  });
});

describe('swapTakes', () => {
  it('plays the version wherever the recording plays, kept lanes too, and back', () => {
    const song = songWith([take('1'), take('2'), take('v')], [track('a', { clips: [clip('c1', '1'), clip('c2', '2', 4)], lanes: [clip('c3', '1')] }), track('b', { clips: [clip('c4', '1')] })]);
    const swaps = [{ from: '1', to: 'v' }];
    const swapped = swapTakes(song, swaps, NOW);
    expect(swapped.tracks.map((t) => t.clips.map((c) => c.takeId))).toEqual([['v', '2'], ['v']]);
    expect(swapped.tracks[0].lanes?.map((c) => c.takeId)).toEqual(['v']);
    expect('lanes' in swapped.tracks[1]).toBe('lanes' in song.tracks[1]);
    expect(swapTakes(swapped, swapBack(swaps), NOW).tracks).toEqual(song.tracks);
  });

  it('keeps the passes of a loop together, so the track chooses between the versions', () => {
    const passes = [take('p1', { loop: { id: 'l1', pass: 1, at: 0 } }), take('p2', { loop: { id: 'l1', pass: 2, at: 0 } })];
    const versions = passes.map((p, i) => withoutSong(take(`v${i + 1}`), p, 'song', 'l2', undefined));
    const song = songWith([...passes, ...versions], [track('a', { clips: [clip('c', 'p2')] })]);
    const swaps = [{ from: 'p1', to: 'v1' }, { from: 'p2', to: 'v2' }];
    const swapped = swapTakes(song, swaps, NOW);
    expect(lanesOf(swapped, swapped.tracks[0]).map((l) => l.takeId)).toEqual(['v1', 'v2']);
    const back = swapTakes(swapped, swapBack(swaps), NOW);
    expect(lanesOf(back, back.tracks[0]).map((l) => l.takeId)).toEqual(['p1', 'p2']);
    expect(back.takes).toEqual(song.takes);
  });

  it('leaves the song alone when either take is gone', () => {
    const song = songWith([take('1')], [track('a', { clips: [clip('c', '1')] })]);
    expect(swapTakes(song, [{ from: '1', to: 'gone' }], NOW)).toBe(song);
  });
});

it('says what was done in a sentence', () => {
  expect(takenOutText(['Take 7'], 'song')).toBe('The song was taken out of Take 7.');
  expect(takenOutText(['a', 'b', 'c'], 'click')).toBe('The click was taken out of 3 takes.');
  expect(couldntTakeOutText(['Take 7'], 'song')).toBe("Couldn't take the song out of Take 7. The recording is as the microphone heard it.");
});
