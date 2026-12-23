import { describe, expect, it } from 'vitest';
import { isNewerThan, keepUnknown, withId } from '../../src/core/keepUnknown';
import { addTake, addTrack, editSong, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { deleteTake } from '../../src/core/trash';
import type { Song, Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);

const take = (id: string): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration: 4, recordedAt: NOW.toISOString(), starred: false, note: '' });
const clip = (id: string, takeId: string) => ({ id, takeId, start: 0, offset: 0, length: 4 });

function song(): Song {
  let s = editSong(newSong('Porch', NOW), { lyrics: 'one' }, NOW);
  s = addTake(addTake(s, take('t1'), NOW), take('t2'), NOW);
  s = addTrack(addTrack(s, { ...newTrack('Guitar', NOW), id: 'g', clips: [clip('c1', 't1')], effects: DEFAULT_EFFECTS }, NOW), { ...newTrack('Voice', NOW), id: 'v', clips: [clip('c2', 't2')] }, NOW);
  return s;
}

/** The song's file with `change` made to it, as a newer version might have written it. */
function file(s: Song, change: (raw: any) => void): string {
  const raw = JSON.parse(serializeSong(s));
  change(raw);
  return JSON.stringify(raw, null, 2) + '\n';
}

const save = (raw: string, fn: (s: Song) => Song) => {
  const next = fn(parseSong(raw));
  const text = keepUnknown(raw, next, parseSong, serializeSong);
  // Whatever else is kept, this version reads back exactly the song it was saving.
  expect(parseSong(text)).toEqual(parseSong(serializeSong(next)));
  return JSON.parse(text);
};

describe('keepUnknown', () => {
  it('writes the song as it is when the file holds nothing else', () => {
    const s = song();
    expect(keepUnknown(serializeSong(s), editSong(s, { title: 'Y' }, LATER), parseSong, serializeSong)).toBe(serializeSong(editSong(s, { title: 'Y' }, LATER)));
    expect(keepUnknown(null, s, parseSong, serializeSong)).toBe(serializeSong(s));
    expect(keepUnknown('{"half', s, parseSong, serializeSong)).toBe(serializeSong(s));
  });

  it('keeps fields it does not know on the song, a take, a track, a clip and an effect', () => {
    const raw = file(song(), (r) => {
      r.mood = 'blue';
      r.takes[0].room = 'kitchen';
      r.tracks[0].lamp = { on: true };
      r.tracks[0].clips[0].warp = [1, 2];
      r.tracks[0].effects.reverb.shimmer = 0.4;
      r.tracks[0].effects.vocoder = { on: true };
    });
    const out = save(raw, (s) => ({ ...editSong(s, { title: 'Y' }, LATER), tracks: s.tracks.map((t) => (t.id === 'g' ? { ...t, volume: 0.5 } : t)) }));
    expect(out).toMatchObject({ title: 'Y', mood: 'blue' });
    expect(out.takes[0].room).toBe('kitchen');
    expect(out.tracks[0]).toMatchObject({ volume: 0.5, lamp: { on: true }, clips: [{ warp: [1, 2] }], effects: { reverb: { shimmer: 0.4 }, vocoder: { on: true } } });
  });

  it('keeps a value it read as something else, until it is changed here', () => {
    const raw = file(song(), (r) => (r.status = 'released'));
    expect(parseSong(raw).status).toBe('idea');
    expect(save(raw, (s) => editSong(s, { title: 'Y' }, LATER)).status).toBe('released');
    expect(save(raw, (s) => editSong(s, { status: 'done' }, LATER)).status).toBe('done');
  });

  it("takes a deleted take's fields along with it, and a clip's to another track", () => {
    const raw = file(song(), (r) => {
      r.takes[0].room = 'kitchen';
      r.tracks[1].clips[0].warp = 2;
    });
    const deleted = save(raw, (s) => deleteTake(s, 't1', LATER));
    expect(deleted.takes.map((t: Take) => t.id)).toEqual(['t2']);
    expect(deleted.deletedTakes[0].take).toMatchObject({ id: 't1', room: 'kitchen' });
    const moved = save(raw, (s) => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.id === 'g' ? s.tracks.flatMap((x) => x.clips) : [] })) }));
    expect(moved.tracks[0].clips).toMatchObject([{ id: 'c1' }, { id: 'c2', warp: 2 }]);
    expect(moved.tracks[1].clips).toEqual([]);
  });

  it('puts back a thing it could not read, and not one removed here', () => {
    const raw = file(song(), (r) => r.sections.push({ id: 's9', name: 'Free', bars: 4 }));
    expect(parseSong(raw).sections).toEqual([]);
    const out = save(raw, (s) => ({ ...s, tracks: s.tracks.filter((t) => t.id !== 'v') }));
    expect(out.sections).toEqual([{ id: 's9', name: 'Free', bars: 4 }]);
    expect(out.tracks.map((t: { id: string }) => t.id)).toEqual(['g']);
  });

  it('never brings an old way of saying something back as a change', () => {
    // The low cut an old version saved on an EQ nobody touched, a take marked `drums`, and the EQ's three old knobs.
    const raw = file(song(), (r) => {
      r.mood = 'blue';
      r.takes[1].drums = true;
      r.tracks[0].effects.eq = { on: false, lowCut: true, bass: 0, middle: 0, treble: 0, middleAt: 300 };
      r.tracks[1].effects = { eq: { on: true, lowCut: true, bass: 3, middle: 0, treble: -2 } };
      delete r.tags;
    });
    const read = parseSong(raw);
    expect(read.tracks[0].effects!.eq.lowCut).toBe(false);
    const out = save(raw, (s) => ({ ...editSong(s, { title: 'Y' }, LATER), tracks: s.tracks.map((t) => ({ ...t, muted: true })) }));
    expect(out.mood).toBe('blue');
    expect(out.tracks[0].effects.eq.lowCut).toBe(false);
  });
});

describe('isNewerThan', () => {
  it('reads the version in the file', () => {
    expect(isNewerThan('{"version":2}', 1)).toBe(true);
    expect(isNewerThan('{"version":1}', 1)).toBe(false);
    expect(isNewerThan('{}', 1)).toBe(false);
    expect(isNewerThan('{"vers', 1)).toBe(false);
  });
});

describe('withId', () => {
  it('changes nothing but the id', () => {
    const raw = file(song(), (r) => (r.mood = 'blue'));
    expect(JSON.parse(withId(raw, 'new'))).toEqual({ ...JSON.parse(raw), id: 'new' });
  });
});
