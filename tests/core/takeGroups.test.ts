import { describe, expect, it } from 'vitest';
import {
  brightTakes,
  chooseGroups,
  groupNote,
  groupTakes,
  isGroupOpen,
  latestTakeId,
  LOOSE_GROUP,
  parseTakeGroups,
  RECENT_SHOWN,
  REFERENCE_GROUP,
  shownTakes,
  SMALL_SONG,
  takeForEmptySong,
  takeMatches,
  type TakeGroup,
} from '../../src/core/takeGroups';
import type { Clip, Take, Track } from '../../src/core/types';

const take = (id: string, extra: Partial<Take> = {}): Take => ({ id, file: `audio/${id}.m4a`, name: `Take ${id}`, duration: 10, recordedAt: '2026-12-01T10:00:00Z', starred: false, note: '', ...extra });
const clip = (takeId: string, id = `c-${takeId}`): Clip => ({ id, takeId, start: 0, offset: 0, length: 10 });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const ids = (g: TakeGroup) => g.takes.map((t) => t.id);

describe('groupTakes', () => {
  it('puts recordings on no track first, then each track in song order', () => {
    const takes = [take('a'), take('b'), take('c')];
    const song = { takes, tracks: [track('vocal', [clip('b')]), track('guitar', [clip('c')])] };
    const groups = groupTakes(song, takes);
    expect(groups.map((g) => [g.id, ids(g)])).toEqual([
      [LOOSE_GROUP, ['a']],
      ['vocal', ['b']],
      ['guitar', ['c']],
    ]);
    expect(groups.map((g) => g.trackIndex)).toEqual([-1, 0, 1]);
  });

  it('gives a track the takes recorded over (its lanes) as well as the one that plays', () => {
    const takes = [take('new'), take('old')];
    const song = { takes, tracks: [track('vocal', [clip('new')], { lanes: [clip('old', 'l1')] })] };
    const [g] = groupTakes(song, takes);
    expect(ids(g)).toEqual(['new', 'old']);
    expect(g.playing).toEqual(['new']);
  });

  it('gives a track every pass of a loop recording any of its clips plays', () => {
    const takes = [take('p1', { loop: { id: 'L', pass: 1, at: 0 } }), take('p2', { loop: { id: 'L', pass: 2, at: 0 } }), take('p3', { loop: { id: 'L', pass: 3, at: 0 } })];
    const song = { takes, tracks: [track('harmony', [clip('p2')])] };
    const [g] = groupTakes(song, takes);
    expect(ids(g)).toEqual(['p1', 'p2', 'p3']);
    expect(g.playing).toEqual(['p2']);
  });

  it('lists a take once, under the first track that plays it, even when two tracks have it', () => {
    const takes = [take('a')];
    const song = { takes, tracks: [track('one', [clip('a', 'c1')]), track('two', [clip('a', 'c2')])] };
    expect(groupTakes(song, takes).map((g) => g.id)).toEqual(['one']);
  });

  it('prefers the track that plays a take over one that only keeps it', () => {
    const takes = [take('a')];
    const song = { takes, tracks: [track('keeps', [], { lanes: [clip('a', 'l1')] }), track('plays', [clip('a', 'c1')])] };
    expect(groupTakes(song, takes).map((g) => g.id)).toEqual(['plays']);
  });

  it('leaves out empty groups and reference tracks, and only groups the takes it is given', () => {
    const takes = [take('a'), take('b')];
    const song = { takes, tracks: [track('empty', []), track('ref', [clip('a')], { reference: true }), track('vocal', [clip('b')])] };
    expect(groupTakes(song, [takes[1]]).map((g) => g.id)).toEqual(['vocal']);
    expect(groupTakes(song, takes).map((g) => g.id)).toEqual([LOOSE_GROUP, 'vocal']);
  });

  it('keeps the order the takes were given in', () => {
    const takes = [take('c'), take('b'), take('a')];
    const song = { takes, tracks: [track('vocal', takes.map((t) => clip(t.id)))] };
    expect(ids(groupTakes(song, takes)[0])).toEqual(['c', 'b', 'a']);
  });

  it('puts references last, in a group of their own whether or not one is on a track', () => {
    const takes = [take('a'), take('ref', { reference: true }), take('other', { reference: true }), take('b')];
    const song = { takes, tracks: [track('vocal', [clip('b')]), track('harbor', [clip('ref')], { reference: true })] };
    const groups = groupTakes(song, takes);
    expect(groups.map((g) => [g.id, ids(g)])).toEqual([
      [LOOSE_GROUP, ['a']],
      ['vocal', ['b']],
      [REFERENCE_GROUP, ['ref', 'other']],
    ]);
    expect(groups[2]).toMatchObject({ trackIndex: -1, playing: ['ref'] });
  });
});

describe('brightTakes', () => {
  it('has the takes a track plays, a reference on one included, and the one recorded last', () => {
    const takes = [take('old'), take('plays'), take('kept'), take('ref', { reference: true }), take('last', { recordedAt: '2026-12-02T10:00:00Z' })];
    const song = { takes, tracks: [track('vocal', [clip('plays')], { lanes: [clip('kept', 'l1')] }), track('harbor', [clip('ref')], { reference: true })] };
    expect([...brightTakes(song)].sort()).toEqual(['last', 'plays', 'ref']);
  });
  it('has the only take, and never a reference as the one recorded last', () => {
    expect([...brightTakes({ takes: [take('a'), take('ref', { reference: true, recordedAt: '2026-12-09T10:00:00Z' })], tracks: [] })]).toEqual(['a']);
    expect(brightTakes({ takes: [], tracks: [] }).size).toBe(0);
  });
});

describe('groupNote', () => {
  const group = (id: string, playing: string[], names = ['A', 'B']): TakeGroup => ({ id, trackIndex: 0, name: id, takes: names.map((n) => take(n, { name: n })), playing });
  it('names the one take that plays, counts several, and says nothing when none does', () => {
    expect(groupNote(group('t', ['B']))).toBe('Plays B');
    expect(groupNote(group('t', ['A', 'B']))).toBe('Plays 2 takes');
    expect(groupNote(group('t', []))).toBeNull();
  });
  it('explains the group of recordings on no track', () => {
    expect(groupNote(group(LOOSE_GROUP, []))).toBe("Recordings you haven't put on a track");
  });
  it('says what a reference is left out of, on a track or not', () => {
    expect(groupNote(group(REFERENCE_GROUP, []))).toBe('Stays out of Share mix');
    expect(groupNote(group(REFERENCE_GROUP, ['A']))).toBe('Stays out of Share mix');
  });
});

describe('shownTakes', () => {
  const many = (n: number, playing: number[] = []): TakeGroup => {
    const takes = Array.from({ length: n }, (_, i) => take(`t${i}`));
    return { id: 'x', trackIndex: 0, name: 'x', takes, playing: playing.map((i) => takes[i].id) };
  };
  it('shows the ones that play and the newest few others, and counts the rest', () => {
    const { shown, hidden } = shownTakes(many(14, [6]), false);
    expect(shown.map((t) => t.id)).toEqual(['t0', 't1', 't2', 't6']);
    expect(hidden).toBe(10);
  });
  it('shows everything on request', () => {
    expect(shownTakes(many(14, [6]), true)).toMatchObject({ hidden: 0 });
    expect(shownTakes(many(14, [6]), true).shown).toHaveLength(14);
  });
  it('does not hide a single take, which would cost a tap to save a row', () => {
    expect(shownTakes(many(RECENT_SHOWN + 1), false)).toMatchObject({ hidden: 0 });
    expect(shownTakes(many(RECENT_SHOWN + 2), false)).toMatchObject({ hidden: 2 });
  });
  it('does not count the playing take against the newest few', () => {
    const { shown } = shownTakes(many(10, [0]), false);
    expect(shown.map((t) => t.id)).toEqual(['t0', 't1', 't2', 't3']);
  });
});

describe('takeMatches', () => {
  it('looks in the name and the note, ignoring case and spaces around it', () => {
    expect(takeMatches({ name: 'Chorus idea', note: '' }, ' CHORUS ')).toBe(true);
    expect(takeMatches({ name: 'Take 3', note: 'The keeper. Capo on 2.' }, 'keeper')).toBe(true);
    expect(takeMatches({ name: 'Take 3', note: '' }, 'verse')).toBe(false);
    expect(takeMatches({ name: 'Take 3', note: '' }, '  ')).toBe(true);
  });
});

describe('isGroupOpen', () => {
  const groups = (n: number): TakeGroup[] => [
    { id: LOOSE_GROUP, trackIndex: -1, name: 'Not on a track', takes: Array.from({ length: 1 }, (_, i) => take(`l${i}`)), playing: [] },
    { id: 'vocal', trackIndex: 0, name: 'Vocal', takes: Array.from({ length: n }, (_, i) => take(`v${i}`)), playing: [] },
  ];
  it('opens everything in a short list', () => {
    const g = groups(SMALL_SONG - 1);
    expect(isGroupOpen(g, 'vocal', undefined)).toBe(true);
  });
  it('opens only the recordings on no track in a long list', () => {
    const g = groups(SMALL_SONG);
    expect(isGroupOpen(g, LOOSE_GROUP, undefined)).toBe(true);
    expect(isGroupOpen(g, 'vocal', undefined)).toBe(false);
  });
  it('opens the references too, which are last', () => {
    const g = [...groups(SMALL_SONG), { id: REFERENCE_GROUP, trackIndex: -1, name: 'Reference', takes: [take('r', { reference: true })], playing: [] }];
    expect(isGroupOpen(g, REFERENCE_GROUP, undefined)).toBe(true);
  });
  it('follows what the person chose, either way', () => {
    expect(isGroupOpen(groups(SMALL_SONG), 'vocal', { vocal: true })).toBe(true);
    expect(isGroupOpen(groups(2), 'vocal', { vocal: false })).toBe(false);
  });
});

describe('chooseGroups', () => {
  it('records a choice for one song and leaves the others alone', () => {
    const next = chooseGroups({ other: { a: true } }, 's1', ['a', 'b'], ['b'], false);
    expect(next).toEqual({ other: { a: true }, s1: { b: false } });
  });
  it('sets several at once', () => {
    expect(chooseGroups({}, 's1', ['a', 'b', 'c'], ['a', 'b', 'c'], true).s1).toEqual({ a: true, b: true, c: true });
  });
  it('drops choices for groups that no longer exist', () => {
    expect(chooseGroups({ s1: { gone: true, a: false } }, 's1', ['a', 'b'], ['b'], true).s1).toEqual({ a: false, b: true });
  });
});

describe('parseTakeGroups', () => {
  it('keeps booleans and drops anything else', () => {
    expect(parseTakeGroups({ s1: { a: true, b: 'no', c: false }, s2: 'x', s3: {}, s4: [true] })).toEqual({ s1: { a: true, c: false } });
    expect(parseTakeGroups(null)).toEqual({});
    expect(parseTakeGroups([1])).toEqual({});
  });
});

describe('Settings.takeGroups', () => {
  it('is read from the settings file, and empty when missing or malformed', async () => {
    const { DEFAULT_SETTINGS, parseSettings } = await import('../../src/core/library');
    expect(DEFAULT_SETTINGS.takeGroups).toEqual({});
    expect(parseSettings(JSON.stringify({ takeGroups: { s1: { vocal: false } } })).takeGroups).toEqual({ s1: { vocal: false } });
    expect(parseSettings(JSON.stringify({ takeGroups: 'x' })).takeGroups).toEqual({});
  });
});

describe('takesOnTrack', () => {
  it('lists what plays, what was recorded over and every loop pass, newest first, and skips references and made takes', async () => {
    const { takesOnTrack } = await import('../../src/core/takeGroups');
    const takes = [
      take('old', { recordedAt: '2026-12-01T09:00:00Z' }),
      take('new', { recordedAt: '2026-12-02T09:00:00Z' }),
      take('ref', { reference: true, recordedAt: '2026-12-03T09:00:00Z' }),
      take('made', { made: true, recordedAt: '2026-12-03T10:00:00Z' }),
    ];
    const t = track('vocal', [clip('new'), clip('ref'), clip('made')], { lanes: [clip('old', 'l1')] });
    expect(takesOnTrack({ takes }, t).map((x) => [x.take.id, x.playing, x.laneKey !== null])).toEqual([
      ['new', true, false],
      ['old', false, true],
    ]);
  });

  it('puts later passes of a loop recording first', async () => {
    const { takesOnTrack } = await import('../../src/core/takeGroups');
    const takes = [1, 2, 3].map((n) => take(`p${n}`, { loop: { id: 'L', pass: n, at: 0 } }));
    expect(takesOnTrack({ takes }, track('h', [clip('p1')])).map((x) => x.take.id)).toEqual(['p3', 'p2', 'p1']);
  });
});

describe('playTakeOnTrack', () => {
  const now = new Date(2026, 11, 15, 12);
  let n = 0;
  const id = () => `n${++n}`;
  const song = (tracks: Track[], takes: Take[]) => ({ ...({} as object), takes, tracks, updatedAt: '' }) as unknown as import('../../src/core/types').Song;

  it('plays the chosen take over the stretch the track plays, and keeps what it replaced to go back to', async () => {
    const { playTakeOnTrack, takesOnTrack } = await import('../../src/core/takeGroups');
    const takes = [take('a', { recordedAt: '2026-12-01T09:00:00Z' }), take('b', { recordedAt: '2026-12-02T09:00:00Z' })];
    const s = song([track('vocal', [clip('a')], { lanes: [{ ...clip('b', 'lb'), length: 12 }] })], takes);
    const key = takesOnTrack(s, s.tracks[0]).find((x) => x.take.id === 'b')!.laneKey!;
    const next = playTakeOnTrack(s, 'vocal', key, id, now);
    const t = next.tracks[0];
    expect(t.clips.map((c) => [c.takeId, c.start, c.length])).toEqual([['b', 0, 10]]);
    // The take that played is still on the track, so it can be picked again.
    expect(takesOnTrack(next, t).map((x) => [x.take.id, x.playing])).toEqual([
      ['b', true],
      ['a', false],
    ]);
    const back = playTakeOnTrack(next, 'vocal', takesOnTrack(next, t).find((x) => x.take.id === 'a')!.laneKey!, id, now);
    expect(back.tracks[0].clips.map((c) => c.takeId)).toEqual(['a']);
  });

  it('changes nothing when the track already plays only that take, or the lane is not on it', async () => {
    const { playTakeOnTrack } = await import('../../src/core/takeGroups');
    const s = song([track('vocal', [clip('a')])], [take('a')]);
    expect(playTakeOnTrack(s, 'vocal', 'a@0', id, now)).toBe(s);
    expect(playTakeOnTrack(s, 'vocal', 'nope', id, now)).toBe(s);
    expect(playTakeOnTrack(s, 'missing', 'a@0', id, now)).toBe(s);
  });

  it('switches between the passes of a loop recording without listing them twice', async () => {
    const { playTakeOnTrack, takesOnTrack } = await import('../../src/core/takeGroups');
    const takes = [1, 2, 3].map((n) => take(`p${n}`, { loop: { id: 'L', pass: n, at: 0 } }));
    const s = song([track('h', [clip('p1')])], takes);
    const key = takesOnTrack(s, s.tracks[0]).find((x) => x.take.id === 'p3')!.laneKey!;
    const next = playTakeOnTrack(s, 'h', key, id, now);
    expect(next.tracks[0].clips.map((c) => c.takeId)).toEqual(['p3']);
    expect(takesOnTrack(next, next.tracks[0]).map((x) => x.take.id)).toEqual(['p3', 'p2', 'p1']);
    expect(next.tracks[0].lanes).toBeUndefined();
  });
});

describe('latestTakeId', () => {
  it('is the take recorded last, whatever its place in the list', () => {
    const takes = [take('a', { recordedAt: '2026-12-15T18:03:00Z' }), take('b', { recordedAt: '2026-12-15T18:01:00Z' }), take('c', { recordedAt: '2026-12-15T18:02:00Z' })];
    expect(latestTakeId(takes)).toBe('a');
  });
  it('is none with fewer than two takes, since nothing is older', () => {
    expect(latestTakeId([])).toBeNull();
    expect(latestTakeId([take('a')])).toBeNull();
  });
  it('takes the later one in the list when two were recorded at the same moment', () => {
    expect(latestTakeId([take('a'), take('b')])).toBe('b');
  });
});

describe('takeForEmptySong', () => {
  const song = (takes: Take[], tracks: Track[]) => ({ takes, tracks }) as Parameters<typeof takeForEmptySong>[0];
  it('is the latest take when no track has a clip', () => {
    const takes = [take('a', { recordedAt: '2026-12-16T15:27:00' }), take('b', { recordedAt: '2026-12-16T16:33:00' })];
    expect(takeForEmptySong(song(takes, []))?.id).toBe('b');
  });
  it('is null once a track plays something, so Play plays the song', () => {
    const takes = [take('a'), take('b')];
    expect(takeForEmptySong(song(takes, [track('vocal', [clip('a')])]))).toBeNull();
  });
  it('is null with no takes, and skips references and made takes', () => {
    expect(takeForEmptySong(song([], []))).toBeNull();
    expect(takeForEmptySong(song([take('r', { reference: true }), take('m', { made: true })], []))).toBeNull();
  });
});
