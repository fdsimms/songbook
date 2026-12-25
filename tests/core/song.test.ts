import { filterByKind } from '../../src/core/search';
import { describe, expect, it } from 'vitest';
import { MOST_VOLUME } from '../../src/core/volume';
import { reverbSpaceOf } from '../../src/core/effects';
import {
  addTake,
  clipsUsingTake,
  editSong,
  exportFileName,
  isUntouched,
  layerAlongside,
  layerInPlaceOf,
  nameTyped,
  needsName,
  newSong,
  nextTakeName,
  nextTrackName,
  parseSong,
  serializeSong,
  summarize,
  takeToNewTrack,
  tempoToSave,
  meterTempo,
} from '../../src/core/song';
import { gridRefusal, withGrid } from '../../src/core/gridChange';
import { EMPTY_HISTORY, recordEdit, undo } from '../../src/core/history';
import { addClip, addTrack, lyricPreview, newTrack, quotedLyrics, titleFromLyrics } from '../../src/core/song';
import { randomSongName } from '../../src/core/songNames';
import type { Note, Song, TabNote, Take } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);

function take(id: string, name = 'Take 1'): Take {
  return { id, file: `audio/${id}.m4a`, name, duration: 8, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

describe('newSong', () => {
  it('starts empty, as an idea', () => {
    const s = newSong('  ', NOW);
    expect(s.title).toBe('Untitled song');
    expect(s.status).toBe('idea');
    expect(s.createdAt).toBe(NOW.toISOString());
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
});

describe('instrumental', () => {
  it('is a flag that reads back as absent when turned off', () => {
    const on = editSong(newSong('A', NOW), { instrumental: true }, NOW);
    expect(on.instrumental).toBe(true);
    expect(summarize(on).instrumental).toBe(true);
    expect(parseSong(JSON.stringify(on)).instrumental).toBe(true);
    const off = editSong(on, { instrumental: undefined }, NOW);
    expect('instrumental' in off).toBe(false);
    expect(summarize(off).instrumental).toBe(false);
    expect('instrumental' in parseSong(JSON.stringify(off))).toBe(false);
  });

  it('is a filter on the song list', () => {
    const a = summarize(editSong(newSong('Waltz', NOW), { instrumental: true }, NOW));
    const b = summarize(newSong('Porch Light', NOW));
    expect(filterByKind([a, b], 'instrumental').map((s) => s.title)).toEqual(['Waltz']);
    expect(filterByKind([a, b], 'original')).toHaveLength(2);
  });
});

describe('nameTyped', () => {
  it('keeps the name it had while the field is blank', () => {
    expect(nameTyped('Chorus idea', 'Take 1')).toBe('Chorus idea');
    expect(nameTyped('Chorus ', 'Take 1')).toBe('Chorus ');
    expect(nameTyped('', 'Take 1')).toBe('Take 1');
    expect(nameTyped('  ', 'Take 1')).toBe('Take 1');
  });
});

describe('capo', () => {
  it('keeps a capo from 1 to 11, and none leaves no key', () => {
    const s = newSong('A', NOW);
    const on = editSong(s, { capo: 2 }, LATER);
    expect(parseSong(serializeSong(on)).capo).toBe(2);
    expect('capo' in editSong(on, { capo: 0 }, LATER)).toBe(false);
    expect(editSong(s, { capo: 15 }, LATER).capo).toBe(11);
  });
});

describe('tuning', () => {
  it('keeps a tuning other than standard, and standard leaves no key', () => {
    const s = newSong('A', NOW);
    const dropD = editSong(s, { tuning: [2, 9, 2, 7, 11, 4] }, LATER);
    expect(parseSong(serializeSong(dropD)).tuning).toEqual([2, 9, 2, 7, 11, 4]);
    expect('tuning' in editSong(dropD, { tuning: [4, 9, 2, 7, 11, 4] }, LATER)).toBe(false);
    expect('tuning' in editSong(dropD, { tuning: undefined }, LATER)).toBe(false);
  });

  it('reads a tuning that is not six notes as standard', () => {
    const raw = JSON.parse(serializeSong(newSong('A', NOW)));
    expect('tuning' in parseSong(JSON.stringify({ ...raw, tuning: [2, 9, 2] }))).toBe(false);
  });
});

describe('layerAlongside', () => {
  it('puts the new take on a track of its own, wherever the first one plays', () => {
    let s = addTake(addTake(newSong('A', NOW), take('a'), NOW), { ...take('b', 'Synth of Take 1'), duration: 8 }, NOW);
    s = addTrack(s, newTrack('Guitar', NOW), NOW);
    const guitar = s.tracks[0].id;
    s = addClip(s, guitar, { id: 'c2', takeId: 'a', start: 20, offset: 2, length: 6, fadeIn: 1 }, NOW);
    s = addClip(s, guitar, { id: 'c1', takeId: 'a', start: 4, offset: 0, length: 8 }, NOW);
    const out = layerAlongside(s, 'a', 'b', LATER);
    expect(out.tracks).toHaveLength(2);
    const synth = out.tracks[1];
    expect(synth.name).toBe('Synth of Take 1');
    expect(synth.clips.map(({ id: _id, ...c }) => c)).toEqual([
      { takeId: 'b', start: 4, offset: 0, length: 8 },
      { takeId: 'b', start: 20, offset: 2, length: 6, fadeIn: 1 },
    ]);
    expect(new Set(synth.clips.map((c) => c.id)).size).toBe(2);
    expect(synth.clips.every((c) => c.id !== 'c1' && c.id !== 'c2')).toBe(true);
    expect(out.updatedAt).toBe(LATER.toISOString());
  });

  it('keeps a clip within the new take when it is a little shorter', () => {
    let s = addTake(addTake(newSong('A', NOW), take('a'), NOW), { ...take('b'), duration: 7.9 }, NOW);
    s = takeToNewTrack(s, 'a', NOW);
    expect(layerAlongside(s, 'a', 'b', LATER).tracks[1].clips[0].length).toBeCloseTo(7.9);
  });

  it('changes nothing when the first take is not in Layers', () => {
    const s = addTake(addTake(newSong('A', NOW), take('a'), NOW), take('b'), NOW);
    expect(layerAlongside(s, 'a', 'b', LATER)).toBe(s);
    expect(layerAlongside(s, 'a', 'gone', LATER)).toBe(s);
  });
});

describe('layerInPlaceOf', () => {
  it('plays the new take wherever the first one played, on the same tracks', () => {
    let s = addTake(addTake(newSong('A', NOW), take('a'), NOW), take('b', 'Take 1 (cleaned)'), NOW);
    s = addTrack(s, newTrack('Vocal', NOW), NOW);
    const vocal = s.tracks[0].id;
    s = addClip(s, vocal, { id: 'c1', takeId: 'a', start: 4, offset: 0, length: 8, fadeIn: 1 }, NOW);
    s = addClip(s, vocal, { id: 'c2', takeId: 'x', start: 20, offset: 0, length: 2 }, NOW);
    const out = layerInPlaceOf(s, 'a', 'b', LATER);
    expect(out.tracks).toHaveLength(1);
    expect(out.tracks[0].clips).toEqual([
      { id: 'c1', takeId: 'b', start: 4, offset: 0, length: 8, fadeIn: 1 },
      { id: 'c2', takeId: 'x', start: 20, offset: 0, length: 2 },
    ]);
    expect(out.updatedAt).toBe(LATER.toISOString());
  });

  it('changes nothing when the first take is not in Layers', () => {
    const s = addTake(addTake(newSong('A', NOW), take('a'), NOW), take('b'), NOW);
    expect(layerInPlaceOf(s, 'a', 'b', LATER)).toBe(s);
    expect(layerInPlaceOf(takeToNewTrack(s, 'a', NOW), 'a', 'gone', LATER).tracks[0].clips[0].takeId).toBe('a');
  });
});

describe('parseSong', () => {
  it('reads a volume line and a volume past 0 dB, and leaves off a line of no points that is off', () => {
    const s = parseSong(
      JSON.stringify({
        id: 'x',
        tracks: [
          { id: 'a', volume: 2, clips: [], volumeLine: { on: true, points: [{ at: 4, db: -3 }, { at: 1, db: 2 }, { at: 'x', db: 1 }] } },
          { id: 'b', clips: [], volumeLine: { on: false, points: [] } },
        ],
      }),
    );
    expect(s.tracks[0].volume).toBe(2);
    expect(s.tracks[0].volumeLine).toEqual({ on: true, points: [{ at: 1, db: 2 }, { at: 4, db: -3 }] });
    expect(s.tracks[1].volumeLine).toBeUndefined();
  });

  it("reads a track's kept recordings, and keeps one whose take is deleted, not one whose take is gone", () => {
    const t = { file: 'audio/a.m4a', name: 'a', duration: 8, recordedAt: '2026-12-01T10:00:00Z', starred: false, note: '' };
    const s = parseSong(
      JSON.stringify({
        id: 'x',
        takes: [{ ...t, id: 'a' }],
        deletedTakes: [{ id: 'd', take: { ...t, id: 'd' }, clips: [], deletedAt: '2026-12-02T10:00:00Z' }],
        tracks: [
          {
            id: 'tr',
            clips: [],
            lanes: [
              { id: 'l1', takeId: 'a', start: 0, offset: 0, length: 8 },
              { id: 'l2', takeId: 'd', start: 0, offset: 0, length: 8 },
              { id: 'l3', takeId: 'gone', start: 0, offset: 0, length: 8 },
            ],
          },
          { id: 'tr2', clips: [], lanes: [{ id: 'l4', takeId: 'gone', start: 0, offset: 0, length: 8 }] },
        ],
      }),
    );
    expect(s.tracks[0].lanes?.map((l) => l.id)).toEqual(['l1', 'l2']);
    expect(s.tracks[1].lanes).toBeUndefined();
  });

  it('reads back what was written', () => {
    let s = addTake(newSong('A', NOW), take('a'), NOW);
    s = takeToNewTrack(editSong(s, { bpm: 92, key: 'G', tags: ['love'] }, NOW), 'a', NOW);
    expect(parseSong(serializeSong(s))).toEqual(s);
  });

  it('reads back a clip\'s own volume, and leaves it off when there is none or it is 0', () => {
    let s = takeToNewTrack(addTake(newSong('A', NOW), take('a'), NOW), 'a', NOW);
    const [c] = s.tracks[0].clips;
    s = { ...s, tracks: [{ ...s.tracks[0], clips: [{ ...c, db: -4.5 }, { ...c, id: 'flat', db: 0 }] }] };
    const clips = parseSong(serializeSong(s)).tracks[0].clips;
    expect(clips[0].db).toBe(-4.5);
    expect('db' in clips[1]).toBe(false);
    const loud = { ...s, tracks: [{ ...s.tracks[0], clips: [{ ...c, db: 99 }] }] };
    expect(parseSong(serializeSong(loud)).tracks[0].clips[0].db).toBe(12);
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
    expect(s.title).toBe('Untitled song');
    expect(s.status).toBe('idea');
    expect(s.bpm).toBeNull();
    expect(s.takes).toEqual([{ id: 't', file: 'audio/t.m4a', name: 'Take', duration: 0, recordedAt: s.createdAt, starred: false, note: '' }]);
    // Past +12 dB is as loud as a track goes.
    expect(s.tracks[0].volume).toBe(MOST_VOLUME);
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
    expect(s.tracks[0].effects?.reverb).toEqual({ on: true, amount: 0.5, ...reverbSpaceOf('hall') });
    expect('effects' in s.tracks[1]).toBe(false);
  });

  it('refuses a file with no id', () => {
    expect(() => parseSong('{}')).toThrow();
    expect(() => parseSong('not json')).toThrow();
  });
});

describe('lyricPreview', () => {
  it('quotes the first three lines with slashes', () => {
    expect(lyricPreview(['I walked outside', 'I saw the night', 'there was'])).toBe('"I walked outside / I saw the night / there was"');
  });

  it('ends with dots when the song goes on, and quotes a short song whole', () => {
    expect(lyricPreview(['a', 'b', 'c', 'd'])).toBe('"a / b / c..."');
    expect(lyricPreview(['a'])).toBe('"a"');
  });

  it('is empty with no lyrics', () => {
    expect(lyricPreview([])).toBe('');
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

describe('untitled and untouched songs', () => {
  const NOW2 = new Date(2026, 11, 11, 12);
  it('reads a blank title back as Untitled song', () => {
    const s = editSong(newSong('Porch Light', NOW2), { title: '   ' }, NOW2);
    expect(parseSong(JSON.stringify(s)).title).toBe('Untitled song');
  });

  it('knows a song nobody has changed since it was made', () => {
    const s = newSong('', NOW2);
    expect(isUntouched(s)).toBe(true);
    expect(isUntouched(editSong(s, { status: 'writing' }, new Date(2026, 11, 11, 12, 1)))).toBe(false);
    expect(isUntouched({ ...s, lyrics: 'a line' })).toBe(false);
  });

  it('leaves out a piece too short to be a clip when layering a take alongside', () => {
    const song = takeToNewTrack(addTake(newSong('S', NOW2), { id: 'a', file: 'audio/a.m4a', name: 'a', duration: 10, recordedAt: NOW2.toISOString(), starred: false, note: '' }, NOW2), 'a', NOW2);
    const clip = song.tracks[0].clips[0];
    const moved = { ...song, tracks: [{ ...song.tracks[0], clips: [{ ...clip, offset: 4.99, length: 5 }] }] };
    const withShort = addTake(moved, { id: 'b', file: 'audio/b.m4a', name: 'b', duration: 5, recordedAt: NOW2.toISOString(), starred: false, note: '' }, NOW2);
    expect(layerAlongside(withShort, 'a', 'b', NOW2).tracks).toHaveLength(1);
  });
});

describe("a song's lyrics font", () => {
  it('is kept, and following Settings is no key at all', () => {
    const s = newSong('a', NOW);
    expect(parseSong(serializeSong(s)).lyricsFont).toBeUndefined();
    const picked = editSong(s, { lyricsFont: 'caveat' }, NOW);
    expect(parseSong(serializeSong(picked)).lyricsFont).toBe('caveat');
    expect('lyricsFont' in editSong(picked, { lyricsFont: undefined }, NOW)).toBe(false);
    expect(parseSong(JSON.stringify({ ...s, lyricsFont: 'wingdings' })).lyricsFont).toBeUndefined();
  });
});

describe("a song's note loop", () => {
  it('is kept when one of the choices, and just the note is no key at all', () => {
    const s = newSong('a', NOW);
    expect(parseSong(serializeSong(s)).noteLoop).toBeUndefined();
    const picked = editSong(s, { noteLoop: 1 }, NOW);
    expect(parseSong(serializeSong(picked)).noteLoop).toBe(1);
    expect('noteLoop' in editSong(picked, { noteLoop: 0 }, NOW)).toBe(false);
    expect(parseSong(JSON.stringify({ ...s, noteLoop: 3 })).noteLoop).toBeUndefined();
    expect(parseSong(JSON.stringify({ ...s, noteLoop: '1' })).noteLoop).toBeUndefined();
  });
});

describe("a song's color", () => {
  it('is read back when picked, and left out when not or when no longer offered', () => {
    const s = newSong('Song', NOW);
    expect(parseSong(serializeSong(s)).color).toBeUndefined();
    expect(parseSong(serializeSong(editSong(s, { color: 'teal' }, NOW))).color).toBe('teal');
    expect(parseSong(JSON.stringify({ ...s, color: 'chartreuse' })).color).toBeUndefined();
  });

  it('shows in the song list, picked or not', () => {
    const s = newSong('Song', NOW);
    expect(summarize(editSong(s, { color: 'teal' }, NOW)).color).toBe('teal');
    expect(summarize(s).color).toMatch(/^[a-z]+$/);
  });
});

describe('the mix in the song list', () => {
  const clip = (takeId: string, start: number, length: number) => ({ id: `c-${takeId}`, takeId, start, offset: 0, length });

  it('is null until a track has a clip to play, however many takes there are', () => {
    expect(summarize(addTake(newSong('Song', NOW), take('a'), NOW)).mix).toBeNull();
    const withEmptyTrack = addTrack(addTake(newSong('Song', NOW), take('a'), NOW), newTrack('Track 1', NOW), NOW);
    expect(summarize(withEmptyTrack).mix).toBeNull();
  });

  it('runs to where the last clip ends', () => {
    const t = newTrack('Track 1', NOW);
    const s = addClip(addTrack(addTake(newSong('Song', NOW), take('a'), NOW), t, NOW), t.id, clip('a', 2, 6), NOW);
    expect(summarize(s).mix).toEqual({ length: 8 });
  });
});

describe('the latest take in the song list', () => {
  it('is the take recorded last, whatever the order of the list', () => {
    const s = newSong('Song', NOW);
    const older = { ...take('a'), recordedAt: NOW.toISOString() };
    const newer = { ...take('b', 'Take 2'), recordedAt: LATER.toISOString(), duration: 12 };
    expect(summarize({ ...s, takes: [newer, older] }).latestTake).toEqual({ file: 'audio/b.m4a', duration: 12 });
    expect(summarize(s).latestTake).toBeNull();
  });

  it('plays as far turned up as it does in the song', () => {
    const s = newSong('Song', NOW);
    expect(summarize({ ...s, takes: [{ ...take('a'), db: 14 }] }).latestTake).toEqual({ file: 'audio/a.m4a', duration: 8, db: 14 });
  });
});

describe("a take's own level", () => {
  it('is kept through a save, and read back tolerantly', () => {
    const s = { ...newSong('Song', NOW), takes: [{ ...take('a'), db: 17.5 }, take('b')] };
    const back = parseSong(serializeSong(s));
    expect(back.takes[0].db).toBe(17.5);
    expect('db' in back.takes[1]).toBe(false);
    const odd = parseSong(JSON.stringify({ id: 'x', takes: [{ id: 'a', db: 'loud' }, { id: 'b', db: 0 }, { id: 'c', db: 300 }] }));
    expect(odd.takes.map((t) => t.db)).toEqual([undefined, undefined, 24]);
  });
});

describe('a title taken from the first line', () => {
  const fresh = () => newSong('', NOW);

  it('names an untitled song after the first line as it is typed, and follows edits to it', () => {
    let s = editSong(fresh(), { lyrics: 'I' }, NOW);
    expect(s.title).toBe('I');
    s = editSong(s, { lyrics: 'I walked outside,\nI saw the night' }, NOW);
    expect(s.title).toBe('I walked outside');
    s = editSong(s, { lyrics: 'I walked outside\nI saw the night' }, NOW);
    expect(s.title).toBe('I walked outside');
    s = editSong(s, { lyrics: 'I walked inside\nI saw the night' }, NOW);
    expect(s.title).toBe('I walked inside');
  });

  it('replaces a new song\'s made-up name, but not a title the person typed', () => {
    const named = newSong(randomSongName(() => 0), NOW);
    expect(editSong(named, { lyrics: 'I walked outside' }, NOW).title).toBe('I walked outside');
    expect(editSong(editSong(named, { title: 'Night walk' }, NOW), { lyrics: 'I walked outside' }, NOW).title).toBe('Night walk');
  });

  it('skips headings and chords, and goes back to Untitled song when the lyrics are cleared', () => {
    let s = editSong(fresh(), { lyrics: '[Verse]\n[Am]Late train knows my [G]name' }, NOW);
    expect(s.title).toBe('Late train knows my name');
    s = editSong(s, { lyrics: '' }, NOW);
    expect(s.title).toBe('Untitled song');
  });

  it('leaves a title the person set alone', () => {
    let s = editSong(fresh(), { title: 'Block and a half' }, NOW);
    s = editSong(s, { lyrics: 'I walked outside' }, NOW);
    expect(s.title).toBe('Block and a half');
    const t = editSong(editSong(fresh(), { lyrics: 'I walked outside' }, NOW), { title: 'Night walk' }, NOW);
    expect(editSong(t, { lyrics: 'Something else' }, NOW).title).toBe('Night walk');
  });

  it('cuts a long first line at a word', () => {
    const t = titleFromLyrics('I walked outside and I saw the night and there was a sound and a sight');
    expect(t).toBe('I walked outside and I saw the night and there was…');
    expect(t.length).toBeLessThanOrEqual(51);
  });
});

describe('a take the app made', () => {
  const song = () => {
    const s = addTake(newSong('Song', new Date(2026, 11, 11, 12)), { id: 'd', file: 'drums/x.m4a', name: 'Drums', duration: 2, recordedAt: '2026-12-11T12:00:00', starred: false, note: '', made: true }, new Date(2026, 11, 11, 12));
    return s;
  };

  it('reads a take an older file marked `drums: true` as made', () => {
    const old = JSON.parse(serializeSong(song()));
    delete old.takes[0].made;
    expect(old.takes[0].drums).toBe(true);
    expect(parseSong(JSON.stringify(old)).takes[0].made).toBe(true);
    expect(parseSong(JSON.stringify(old)).takes[0]).not.toHaveProperty('drums');
  });

  it('writes `made`, and the old `drums` key beside it for a device not yet updated, and reads it back the same', () => {
    const written = JSON.parse(serializeSong(song()));
    expect(written.takes[0]).toMatchObject({ made: true, drums: true });
    expect(parseSong(serializeSong(song())).takes).toEqual(song().takes);
  });

  it('leaves a recording unmarked', () => {
    const rec = addTake(newSong('Song', new Date(2026, 11, 11, 12)), { id: 'r', file: 'audio/r.m4a', name: 'Take 1', duration: 2, recordedAt: '2026-12-11T12:00:00', starred: false, note: '' }, new Date(2026, 11, 11, 12));
    expect(JSON.parse(serializeSong(rec)).takes[0]).not.toHaveProperty('drums');
    expect(parseSong(serializeSong(rec)).takes[0].made).toBeUndefined();
  });

  it('keeps a made take in the deleted takes marked too', () => {
    const s = song();
    const withDeleted = { ...s, takes: [], deletedTakes: [{ id: 'd', take: s.takes[0], deletedAt: '2026-12-11T12:00:00' }] };
    const back = parseSong(serializeSong(withDeleted as never));
    expect(back.deletedTakes?.[0].take.made).toBe(true);
  });
});

describe('changing the tempo', () => {
  const note = (id: string, start: number, length: number): Note => ({ id, pitch: 60, start, length, velocity: 100 });
  const tabNote = (id: string, start: number): TabNote => ({ id, start, string: 0, fret: 3 });
  /** A song at `bpm` with a Keys track (a note on bar 2, beat 2 in 4/4), a guitar track with tab and a clip, and Drums. */
  function songAt(bpm: number | null): Song {
    const beat = 60 / (bpm ?? 120);
    let s = { ...newSong('Porch Light', NOW), bpm, beatsPerBar: 4 };
    s = addTake(s, take('g'), NOW);
    s = addTrack(s, { ...newTrack('Keys', NOW), id: 'keys', notes: { notes: [note('b', 0, 2 * beat), note('a', 5 * beat, beat)] } }, NOW);
    s = addTrack(s, { ...newTrack('Guitar', NOW), id: 'gtr', clips: [{ id: 'c', takeId: 'g', start: 1.5, offset: 0, length: 4 }], tab: { on: true, notes: [tabNote('t', 3 * beat)] } }, NOW);
    return s;
  }
  const keys = (s: Song) => s.tracks.find((t) => t.id === 'keys')!.notes!.notes;
  const gtr = (s: Song) => s.tracks.find((t) => t.id === 'gtr')!;

  it('keeps Keys notes and tab on their beats going from one tempo to another', () => {
    const at = editSong(songAt(120), { bpm: 90 }, LATER);
    const beat = 60 / 90;
    expect(at.bpm).toBe(90);
    expect(keys(at).find((n) => n.id === 'a')!.start).toBeCloseTo(5 * beat);
    expect(keys(at).find((n) => n.id === 'a')!.length).toBeCloseTo(beat);
    expect(keys(at).find((n) => n.id === 'b')!.length).toBeCloseTo(2 * beat);
    expect(gtr(at).tab!.notes[0].start).toBeCloseTo(3 * beat);
  });

  it('never moves a recording unless told to', () => {
    expect(gtr(editSong(songAt(120), { bpm: 60 }, LATER)).clips).toEqual(gtr(songAt(120)).clips);
  });

  it('leaves the notes where they are when setting a first tempo or clearing it', () => {
    const none = songAt(null);
    expect(keys(editSong(none, { bpm: 90 }, LATER))).toEqual(keys(none));
    const set = songAt(120);
    expect(keys(editSong(set, { bpm: null }, LATER))).toEqual(keys(set));
    expect(withGrid(set, 120, 0, 'stay', () => 'x')).toBe(set);
  });

  it('is one change, so Undo puts the notes back exactly', () => {
    const before = songAt(92);
    const after = editSong(before, { bpm: 137 }, LATER);
    const h = recordEdit(EMPTY_HISTORY, before, after, 1000);
    const back = undo(h, after, LATER)!.song;
    expect(back.bpm).toBe(92);
    expect(keys(back)).toEqual(keys(before));
    expect(gtr(back).tab).toEqual(gtr(before).tab);
  });

  it('moves Keys notes and tab with bar 1, and keeps recordings where they are', () => {
    const before = songAt(120);
    const at = editSong(before, { barOne: 0.75 }, LATER);
    expect(at.barOne).toBe(0.75);
    expect(keys(at).find((n) => n.id === 'a')!.start).toBeCloseTo(0.75 + 2.5);
    expect(keys(at).find((n) => n.id === 'a')!.length).toBeCloseTo(0.5);
    expect(gtr(at).tab!.notes[0].start).toBeCloseTo(0.75 + 1.5);
    expect(gtr(at).clips).toEqual(gtr(before).clips);
    // Back to the start, they're where they were; 0 isn't stored.
    const back = editSong(at, { barOne: 0 }, LATER);
    expect(back.barOne).toBeUndefined();
    expect(keys(back)).toEqual(keys(before));
  });

  it('moves notes with bar 1 and the tempo at once, and keeps bar 1 through a save', () => {
    const at = editSong(editSong(songAt(120), { barOne: 1 }, LATER), { bpm: 60 }, LATER);
    // Beat 5 from bar 1 at 60 BPM is 5 s after it.
    expect(keys(at).find((n) => n.id === 'a')!.start).toBeCloseTo(6);
    expect(parseSong(serializeSong(at))?.barOne).toBe(1);
    expect(editSong(songAt(120), { barOne: -2 }, LATER).barOne).toBeUndefined();
  });

  it('refuses a bar 1 or tempo that would put Keys notes or tab before the song starts, and changes nothing', () => {
    // Bar 1 at 1 s, with a Keys note on the pickup at 0 s: two beats before bar 1.
    const pickup = { ...songAt(120), barOne: 1 };
    expect(gridRefusal(pickup, { barOne: 0.5 })).toBe('Moving bar 1 there would put 1 Keys note before the song starts. Move them first, or pick a later spot.');
    expect(editSong(pickup, { barOne: 0.5 }, LATER)).toBe(pickup);
    // Slower, the pickup's two beats last longer than the time before bar 1.
    expect(gridRefusal(pickup, { bpm: 60 })).toBe('That tempo would put 1 Keys note before the song starts. Move them first, or pick a faster tempo.');
    expect(editSong(pickup, { bpm: 60, title: 'Changed' }, LATER)).toBe(pickup);
    // Bar 1 later, a faster tempo, or the pickup exactly at the start are all fine.
    expect(gridRefusal(pickup, { barOne: 2 })).toBeNull();
    expect(gridRefusal(pickup, { bpm: 240 })).toBeNull();
    expect(keys(editSong(pickup, { barOne: 0.5, bpm: 240 }, LATER)).find((n) => n.id === 'b')!.start).toBeCloseTo(0);
    // Tab counts too, and both are said.
    const both = { ...pickup, tracks: pickup.tracks.map((t) => (t.tab ? { ...t, tab: { ...t.tab, notes: [tabNote('t', 0.2), tabNote('u', 0.4)] } } : t)) };
    expect(gridRefusal(both, { barOne: 0 })).toBe('Moving bar 1 there would put 1 Keys note and 2 tab notes before the song starts. Move them first, or pick a later spot.');
    // Without a tempo before or after, nothing moves, so nothing is refused.
    expect(gridRefusal(pickup, { bpm: null })).toBeNull();
  });

  it('keeps the dotted-quarter click only while it is on', () => {
    const on = editSong(songAt(120), { dottedClick: true }, LATER);
    expect(on.dottedClick).toBe(true);
    expect(parseSong(serializeSong(on))?.dottedClick).toBe(true);
    expect('dottedClick' in editSong(on, { dottedClick: undefined }, LATER)).toBe(false);
  });

  it('keeps the felt pulse when the time signature changes, within what the new one can have', () => {
    const six = editSong(songAt(null), { bpm: 450, beatsPerBar: 12, beatUnit: 8 }, LATER);
    const four = editSong(six, { beatsPerBar: 4, beatUnit: 4 }, LATER);
    expect(four.bpm).toBe(150);
    // The pulse lasts as long as before, so nothing written on it moves.
    expect(keys(four)).toEqual(keys(six));
    expect(editSong(four, { beatsPerBar: 6, beatUnit: 8 }, LATER).bpm).toBe(450);
    // 9/8 to 12/8 counts the same dotted quarters, and 4/4 to 3/4 the same quarter notes.
    expect(editSong(six, { beatsPerBar: 9 }, LATER).bpm).toBe(450);
    expect(editSong(four, { beatsPerBar: 3 }, LATER).bpm).toBe(150);
    // 4/4 at 200 is 600 eighths in 6/8, past the fastest: kept to 160 dotted quarters.
    expect(editSong(editSong(four, { bpm: 200 }, LATER), { beatsPerBar: 6, beatUnit: 8 }, LATER).bpm).toBe(480);
    expect(meterTempo({ bpm: null, beatsPerBar: 4 }, { beatsPerBar: 6, beatUnit: 8 })).toBeNull();
  });

  it('saves a typed tempo only once it is a tempo, and a blank field as none', () => {
    const four = { beatsPerBar: 4 };
    expect(tempoToSave(' 92 ', four)).toEqual({ bpm: 92 });
    expect(tempoToSave('', four)).toEqual({ bpm: null });
    // "9" on the way to "92" isn't a tempo, so nothing is saved (and no note moves).
    expect(tempoToSave('9', four)).toBeNull();
    expect(tempoToSave('abc', four)).toBeNull();
    // In 6/8 it's typed in dotted quarters and saved in eighths.
    expect(tempoToSave('60', { beatsPerBar: 6, beatUnit: 8 })).toEqual({ bpm: 180 });
  });
});

describe('quotedLyrics', () => {
  it('quotes the line a search found instead of the start', () => {
    expect(quotedLyrics(['a', 'b'], null)).toBe('"a / b"');
    expect(quotedLyrics(['a', 'b'], 'b')).toBe('"b"');
  });
});

describe('needsName', () => {
  const made = newSong(randomSongName(), new Date(2026, 11, 1, 12));
  const later = new Date(2026, 11, 1, 12, 5);

  it('asks for a name while a new song is still under the one it was given', () => {
    expect(needsName(made)).toBe(true);
  });

  it('stops once the song has a name or anything in it', () => {
    expect(needsName(editSong(made, { title: 'Harbor' }, later))).toBe(false);
    expect(needsName(editSong(made, { lyrics: 'I saw the lights' }, later))).toBe(false);
  });

  it('leaves a song made with its own title alone', () => {
    expect(needsName(newSong('Harbor', new Date(2026, 11, 1, 12)))).toBe(false);
  });
});

describe('Real room', () => {
  it('is saved with its track and read back, and one that makes no sense is left out', () => {
    const s = songInARoom();
    expect(parseSong(serializeSong(s)).tracks[0]).toMatchObject({ room: s.tracks[0].room, rooms: s.tracks[0].rooms });
    const odd = parseSong(JSON.stringify({ ...s, tracks: [{ ...s.tracks[0], room: { on: true }, rooms: [{ id: 'x', parts: [], passes: [] }] }] })).tracks[0];
    expect(odd).not.toHaveProperty('room');
    expect(odd).not.toHaveProperty('rooms');
  });
});
