import { describe, expect, it } from 'vitest';
import { groupOf, layerRows } from '../../src/core/groups';
import { mergeSong } from '../../src/core/merge';
import { mergeSongs } from '../../src/core/mergeSongs';
import { editTrack, newSong, parseSong, removeTrack, serializeSong } from '../../src/core/song';
import { canMoveTrack, dropTrack, duplicateTrack, moveTrack, trackColorIndexes, trackDrop, type OverRow } from '../../src/core/trackOrder';
import type { Clip, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 13, 12);
const LATER = new Date(2026, 11, 13, 12, 5);
const LATEST = new Date(2026, 11, 13, 12, 9);

const take = (id: string): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration: 9, recordedAt: NOW.toISOString(), starred: false, note: '' });
const clip = (id: string, takeId: string): Clip => ({ id, takeId, start: 0, offset: 0, length: 9 });
const track = (id: string, extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips: [], ...extra });
const group = (id: string) => track(id, { isGroup: true });
const songOf = (...tracks: Track[]): Song => ({ ...newSong('Porch Light', NOW), takes: [take('t1'), take('t2')], tracks });

/** The rows as the tab shows them, a track in a group as "group/track". */
const rows = (tracks: readonly Track[]) => layerRows(tracks).map((t) => (groupOf(tracks, t) ? `${groupOf(tracks, t)!.id}/${t.id}` : t.id));

/** Guitar, the group (Harmony, Double), an empty group, the reference and Bass. */
const band = () => songOf(track('gtr'), track('har', { group: 'bv' }), track('dbl', { group: 'bv' }), group('bv'), group('empty'), track('ref', { reference: true }), track('bass'));
const START = ['gtr', 'bv', 'bv/har', 'bv/dbl', 'empty', 'ref', 'bass'];

/** What the rows are after dragging a track over a row, `at` of the way down it; null when letting go does nothing. */
function dragged(song: Song, id: string, over: OverRow, folded: string[] = []): string[] | null {
  const drop = trackDrop(song.tracks, id, over, folded);
  return drop && rows(dropTrack(song, id, drop, LATER).tracks);
}

const TOP = 0.1;
const MIDDLE = 0.5;
const BOTTOM = 0.9;

describe('dragging a track to another place', () => {
  it('goes above or below the row it is let go over', () => {
    expect(rows(band().tracks)).toEqual(START);
    expect(dragged(band(), 'bass', { id: 'gtr', at: TOP })).toEqual(['bass', 'gtr', 'bv', 'bv/har', 'bv/dbl', 'empty', 'ref']);
    expect(dragged(band(), 'bass', { id: 'gtr', at: BOTTOM })).toEqual(['gtr', 'bass', 'bv', 'bv/har', 'bv/dbl', 'empty', 'ref']);
    expect(dragged(band(), 'gtr', { id: 'bass', at: BOTTOM })).toEqual(['bv', 'bv/har', 'bv/dbl', 'empty', 'ref', 'bass', 'gtr']);
  });

  it('goes last over New track', () => {
    expect(dragged(band(), 'gtr', { id: null, at: MIDDLE })).toEqual(['bv', 'bv/har', 'bv/dbl', 'empty', 'ref', 'bass', 'gtr']);
    expect(dragged(band(), 'bass', { id: null, at: MIDDLE })).toBeNull();
  });

  it('joins a group over the middle of its row, or of one of its tracks', () => {
    const joins = { kind: 'join', group: expect.objectContaining({ id: 'bv' }) };
    expect(trackDrop(band().tracks, 'gtr', { id: 'bv', at: MIDDLE }, [])).toEqual(joins);
    expect(trackDrop(band().tracks, 'gtr', { id: 'har', at: MIDDLE }, [])).toEqual(joins);
    expect(dragged(band(), 'bass', { id: 'bv', at: MIDDLE })).toEqual(['gtr', 'bv', 'bv/har', 'bv/dbl', 'bv/bass', 'empty', 'ref']);
    expect(dragged(band(), 'bass', { id: 'empty', at: MIDDLE })).toEqual(['gtr', 'bv', 'bv/har', 'bv/dbl', 'empty', 'empty/bass', 'ref']);
  });

  it('goes between two tracks of a group, into the group', () => {
    expect(dragged(band(), 'gtr', { id: 'dbl', at: TOP })).toEqual(['bv', 'bv/har', 'bv/gtr', 'bv/dbl', 'empty', 'ref', 'bass']);
    expect(dragged(band(), 'gtr', { id: 'dbl', at: BOTTOM })).toEqual(['bv', 'bv/har', 'bv/dbl', 'bv/gtr', 'empty', 'ref', 'bass']);
    // Just under the group's own row is its first place.
    expect(dragged(band(), 'bass', { id: 'bv', at: BOTTOM })).toEqual(['gtr', 'bv', 'bv/bass', 'bv/har', 'bv/dbl', 'empty', 'ref']);
  });

  it('goes after a group, not into it, when its tracks are folded away or it has none', () => {
    expect(dragged(band(), 'gtr', { id: 'bv', at: BOTTOM }, ['bv'])).toEqual(['bv', 'bv/har', 'bv/dbl', 'gtr', 'empty', 'ref', 'bass']);
    expect(dragged(band(), 'gtr', { id: 'empty', at: BOTTOM })).toEqual(['bv', 'bv/har', 'bv/dbl', 'empty', 'gtr', 'ref', 'bass']);
  });

  it('changes places in its own group, and leaves it above the group or beside a track in none', () => {
    expect(dragged(band(), 'dbl', { id: 'har', at: TOP })).toEqual(['gtr', 'bv', 'bv/dbl', 'bv/har', 'empty', 'ref', 'bass']);
    expect(dragged(band(), 'dbl', { id: 'har', at: 0.4 })).toEqual(['gtr', 'bv', 'bv/dbl', 'bv/har', 'empty', 'ref', 'bass']);
    expect(dragged(band(), 'dbl', { id: 'bv', at: BOTTOM })).toEqual(['gtr', 'bv', 'bv/dbl', 'bv/har', 'empty', 'ref', 'bass']);
    expect(dragged(band(), 'har', { id: 'bv', at: TOP })).toEqual(['gtr', 'har', 'bv', 'bv/dbl', 'empty', 'ref', 'bass']);
    expect(dragged(band(), 'har', { id: 'bass', at: MIDDLE })).toEqual(['gtr', 'bv', 'bv/dbl', 'empty', 'ref', 'bass', 'har']);
    const drop = trackDrop(band().tracks, 'har', { id: 'gtr', at: TOP }, []);
    expect(drop).toMatchObject({ kind: 'place', beside: 'gtr', edge: 'above', group: null, from: { id: 'bv' } });
  });

  it('leaves its group where it already sits last in the song', () => {
    const s = songOf(track('gtr'), track('har', { group: 'bv' }), group('bv'));
    expect(dragged(s, 'har', { id: null, at: MIDDLE })).toEqual(['gtr', 'bv', 'har']);
  });

  it('moves a group with its tracks, past the whole of another group', () => {
    expect(dragged(band(), 'bv', { id: 'gtr', at: TOP })).toEqual(['bv', 'bv/har', 'bv/dbl', 'gtr', 'empty', 'ref', 'bass']);
    expect(dragged(band(), 'empty', { id: 'bv', at: BOTTOM })).toEqual(['gtr', 'empty', 'bv', 'bv/har', 'bv/dbl', 'ref', 'bass']);
    expect(dragged(band(), 'empty', { id: 'har', at: TOP })).toEqual(['gtr', 'empty', 'bv', 'bv/har', 'bv/dbl', 'ref', 'bass']);
    // Its lower half: where it is already.
    expect(dragged(band(), 'empty', { id: 'dbl', at: TOP })).toBeNull();
    expect(dragged(band(), 'bv', { id: 'har', at: MIDDLE })).toBeNull();
  });

  it('never puts a reference in a group', () => {
    expect(dragged(band(), 'ref', { id: 'bv', at: MIDDLE })).toEqual(['gtr', 'ref', 'bv', 'bv/har', 'bv/dbl', 'empty', 'bass']);
    expect(dragged(band(), 'ref', { id: 'dbl', at: MIDDLE })).toEqual(['gtr', 'bv', 'bv/har', 'bv/dbl', 'ref', 'empty', 'bass']);
  });

  it('does nothing over itself, where it already is, or for a track that is gone', () => {
    expect(trackDrop(band().tracks, 'gtr', { id: 'gtr', at: TOP }, [])).toBeNull();
    expect(trackDrop(band().tracks, 'gtr', { id: 'bv', at: TOP }, [])).toBeNull();
    expect(trackDrop(band().tracks, 'har', { id: 'dbl', at: TOP }, [])).toBeNull();
    expect(trackDrop(band().tracks, 'nope', { id: 'gtr', at: TOP }, [])).toBeNull();
    expect(trackDrop(band().tracks, 'gtr', { id: 'nope', at: TOP }, [])).toBeNull();
  });
});

describe('Move up and Move down', () => {
  it('pass the next track or whole group', () => {
    expect(rows(moveTrack(band(), 'gtr', 1, LATER).tracks)).toEqual(['bv', 'bv/har', 'bv/dbl', 'gtr', 'empty', 'ref', 'bass']);
    expect(rows(moveTrack(band(), 'empty', -1, LATER).tracks)).toEqual(['gtr', 'empty', 'bv', 'bv/har', 'bv/dbl', 'ref', 'bass']);
    expect(rows(moveTrack(band(), 'bv', 1, LATER).tracks)).toEqual(['gtr', 'empty', 'bv', 'bv/har', 'bv/dbl', 'ref', 'bass']);
  });

  it('stay in the group', () => {
    expect(rows(moveTrack(band(), 'har', 1, LATER).tracks)).toEqual(['gtr', 'bv', 'bv/dbl', 'bv/har', 'empty', 'ref', 'bass']);
    const { tracks } = band();
    const can = (id: string, by: -1 | 1) => canMoveTrack(tracks, tracks.find((t) => t.id === id)!, by);
    expect([can('har', -1), can('har', 1), can('dbl', 1), can('gtr', -1), can('bass', 1), can('bass', -1)]).toEqual([false, true, false, false, false, true]);
    const s = band();
    expect(moveTrack(s, 'gtr', -1, LATER)).toBe(s);
  });
});

describe('Duplicate', () => {
  let made = 0;
  const id = () => `new${++made}`;
  const plugin = { id: 'p1', type: 'aufx', subtype: 'ampx', manufacturer: 'demo', name: 'Amp', maker: 'Demo', on: true, state: 'plugins/p1-a.aupreset' };

  it('puts a copy under the track, with ids of its own and the same takes and sound', () => {
    const s = songOf(track('Vocals', { volume: 0.5, clips: [clip('c1', 't1')], lanes: [clip('l1', 't2')], plugins: [plugin], effectOrder: ['eq', 'plugin:p1', 'echo'] }), track('Bass'));
    const out = duplicateTrack(s, 'Vocals', id, LATER);
    expect(out.song.tracks.map((t) => t.name)).toEqual(['Vocals', 'Vocals 2', 'Bass']);
    const [was, copy] = out.song.tracks;
    expect(copy.id).toBe(out.id);
    expect(copy.volume).toBe(0.5);
    expect([copy.clips[0].takeId, copy.lanes![0].takeId]).toEqual(['t1', 't2']);
    expect(out.song.takes).toEqual(s.takes);
    const own = (t: Track) => [t.id, t.clips[0].id, t.lanes![0].id, t.plugins![0].id];
    expect(new Set([...own(was), ...own(copy)]).size).toBe(8);
    expect(copy.effectOrder).toEqual(['eq', `plugin:${copy.plugins![0].id}`, 'echo']);
    expect(copy.plugins![0].state).toBe(plugin.state);
  });

  it('keeps every color and gives the copy a free one', () => {
    const out = duplicateTrack(songOf(track('a'), track('b'), track('c')), 'a', id, LATER);
    const colors = trackColorIndexes(out.song.tracks);
    expect(out.song.tracks.map((t) => [t.name, colors.get(t.id)])).toEqual([['a', 0], ['a 2', 3], ['b', 1], ['c', 2]]);
    expect(colors.get(null)).toBe(4);
  });

  it('copies a group with its tracks, which play through the copy and duck under each other', () => {
    const s = songOf(track('lead', { group: 'bv', duck: { on: true, under: 'dbl', db: -6 } }), track('dbl', { group: 'bv', duck: { on: true, under: 'kick', db: -3 } }), group('bv'), track('kick'));
    const out = duplicateTrack(s, 'bv', id, LATER);
    expect(out.song.tracks.map((t) => t.name)).toEqual(['bv', 'lead', 'dbl', 'bv 2', 'lead 2', 'dbl 2', 'kick']);
    const [bv, lead, dbl] = out.song.tracks.slice(3);
    expect(bv.id).toBe(out.id);
    expect([lead.group, dbl.group]).toEqual([bv.id, bv.id]);
    expect([lead.duck!.under, dbl.duck!.under]).toEqual([dbl.id, 'kick']);
  });

  it('goes under its original inside a group, and does nothing for a track that is gone', () => {
    const out = duplicateTrack(band(), 'har', id, LATER);
    expect(layerRows(out.song.tracks).map((t) => t.name)).toEqual(['gtr', 'bv', 'har', 'har 2', 'dbl', 'empty', 'ref', 'bass']);
    const s = band();
    expect(duplicateTrack(s, 'nope', id, LATER)).toEqual({ song: s, id: null });
  });
});

describe('track colors', () => {
  it('go by place until the order changes, then stay with their track', () => {
    const s = songOf(track('a'), track('b'), track('c'));
    expect([...trackColorIndexes(s.tracks)]).toEqual([['a', 0], ['b', 1], ['c', 2], [null, 3]]);
    const moved = moveTrack(s, 'c', -1, LATER);
    expect([...trackColorIndexes(moved.tracks)]).toEqual([['a', 0], ['c', 2], ['b', 1], [null, 3]]);
    // One added after a track is gone doesn't take a color still in use.
    const added = { ...moved, tracks: [...removeTrack(moved, 'a', LATER).tracks, track('d')] };
    expect(trackColorIndexes(added.tracks).get('d')).toBe(3);
  });

  it('are saved with the song, and left out where they are not a color', () => {
    const moved = moveTrack(songOf(track('a'), track('b')), 'a', 1, LATER);
    expect(parseSong(serializeSong(moved)).tracks.map((t) => [t.id, t.color])).toEqual([['b', 1], ['a', 0]]);
    const odd = JSON.parse(serializeSong(moved)) as { tracks: { color: unknown }[] };
    odd.tracks[0].color = 'red';
    odd.tracks[1].color = -2;
    expect(parseSong(JSON.stringify(odd)).tracks.map((t) => 'color' in t)).toEqual([false, false]);
  });

  it('stay with the song they were given in when it is merged into another', () => {
    const from = moveTrack(songOf(track('x'), track('y')), 'x', 1, LATER);
    const into = { ...songOf(track('a')), id: 'other' };
    expect([...trackColorIndexes(mergeSongs(into, from, LATER).tracks).values()]).toEqual([0, 1, 2, 3]);
  });
});

describe('tracks put in another order on one device', () => {
  const s = songOf(track('a'), track('b'), track('c'));
  const ids = (song: Song) => song.tracks.map((t) => t.id);

  it('stay in that order whichever side saves second', () => {
    const moved = moveTrack(s, 'c', -1, LATER);
    const louder = editTrack(s, 'a', { volume: 0.5 }, LATEST);
    for (const merged of [mergeSong(s, moved, louder), mergeSong(s, louder, moved)]) {
      expect(ids(merged)).toEqual(['a', 'c', 'b']);
      expect(merged.tracks[0].volume).toBe(0.5);
    }
  });

  it("keep this device's order when both changed it", () => {
    expect(ids(mergeSong(s, moveTrack(s, 'c', -1, LATER), moveTrack(s, 'a', 1, LATEST)))).toEqual(['a', 'c', 'b']);
  });

  it('put a track added on the other device after the one it follows there', () => {
    let n = 0;
    const copied = duplicateTrack(s, 'a', () => `copy${++n}`, LATEST).song;
    expect(ids(mergeSong(s, moveTrack(s, 'c', -1, LATER), copied))).toEqual(['a', 'copy1', 'c', 'b']);
    const added = (id: string) => ({ ...s, tracks: [...s.tracks, track(id)] });
    expect(ids(mergeSong(s, added('mine'), added('theirs')))).toEqual(['a', 'b', 'c', 'mine', 'theirs']);
  });

  it("don't bring back a track deleted on the other device", () => {
    const merged = mergeSong(s, moveTrack(s, 'c', -1, LATER), removeTrack(s, 'b', LATEST));
    expect(ids(merged)).toEqual(['a', 'c']);
  });
});
