import { describe, expect, it } from 'vitest';
import { duckChoices, duckDips, duckFiles } from '../../src/core/duck';
import { addGroup, canGroupTracks, canJoinGroup, groupDrop, groupLatency, groupSpans, groupTracks, groupOf, layerRows, membersOf, nextGroupName, setGroup } from '../../src/core/groups';
import { addMerge, mergePlan, stemsPlan } from '../../src/core/mixdown';
import { saveMixVersion, switchMixVersion } from '../../src/core/mixVersions';
import { newSong, parseSong, removeTrack, serializeSong, summarize } from '../../src/core/song';
import { mixLength, mixOf } from '../../src/core/timeline';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import type { Clip, Song, Take, Track } from '../../src/core/types';
import { aloneTracks, heardAlone, heardWithKeys, isSilenced, keysTracks, trackGain } from '../../src/core/volume';

const NOW = new Date(2026, 11, 13, 12);
const LATER = new Date(2026, 11, 13, 12, 5);

function take(id: string, duration: number): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}
function track(id: string, clips: Clip[], extra: Partial<Track> = {}): Track {
  return { id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra };
}
function clip(id: string, takeId: string, start: number, length: number): Clip {
  return { id, takeId, start, offset: 0, length };
}
const group = (id: string, extra: Partial<Track> = {}) => track(id, [], { isGroup: true, ...extra });

/** Guitar alone; Harmony and Double in Backing vocals, which sits after them in the song. */
function song(): Song {
  return {
    ...newSong('Porch Light', NOW),
    takes: [take('g', 10), take('h', 8), take('d', 6)],
    tracks: [
      track('gtr', [clip('c1', 'g', 0, 10)]),
      track('har', [clip('c2', 'h', 2, 8)], { group: 'bv' }),
      track('dbl', [clip('c3', 'd', 1, 6)], { group: 'bv' }),
      group('bv', { name: 'Backing vocals' }),
    ],
  };
}
const byId = (s: Song, id: string) => s.tracks.find((t) => t.id === id)!;

describe('who is in a group', () => {
  it('finds a track’s group, and none for a group that is gone or a track that can’t be in one', () => {
    const s = song();
    expect(groupOf(s.tracks, byId(s, 'har'))?.id).toBe('bv');
    expect(groupOf(s.tracks, byId(s, 'gtr'))).toBeNull();
    expect(groupOf(s.tracks, { group: 'gone' })).toBeNull();
    expect(groupOf(s.tracks, { group: 'gtr' })).toBeNull();
    expect(groupOf(s.tracks, { group: 'bv', reference: true })).toBeNull();
    expect(membersOf(s.tracks, 'bv').map((t) => t.id)).toEqual(['har', 'dbl']);
    expect(canJoinGroup(byId(s, 'bv'))).toBe(false);
  });

  it('puts a track in a group or takes it out, and refuses what can’t be', () => {
    let s = setGroup(song(), 'gtr', 'bv', LATER);
    expect(byId(s, 'gtr').group).toBe('bv');
    expect(s.updatedAt).toBe(LATER.toISOString());
    s = setGroup(s, 'har', null, LATER);
    expect('group' in byId(s, 'har')).toBe(false);
    const same = song();
    expect(setGroup(same, 'gtr', 'har', LATER)).toBe(same);
    expect(setGroup(same, 'bv', 'bv', LATER)).toBe(same);
    expect(setGroup(same, 'har', 'bv', LATER)).toBe(same);
  });

  it('adds a numbered group, with a track in it when given', () => {
    const { song: s, group: g } = addGroup(song(), 'gtr', LATER);
    expect(g).toMatchObject({ name: 'Group 2', isGroup: true, clips: [] });
    expect(s.tracks[s.tracks.length - 1].id).toBe(g.id);
    expect(byId(s, 'gtr').group).toBe(g.id);
    expect(nextGroupName([{ name: 'Group 7', isGroup: true }])).toBe('Group 8');
  });

  it('lets a deleted group’s tracks play straight into the mix', () => {
    const s = removeTrack(song(), 'bv', LATER);
    expect(s.tracks.map((t) => t.id)).toEqual(['gtr', 'har', 'dbl']);
    expect(s.tracks.some((t) => 'group' in t)).toBe(false);
  });

  it('shows each group where its first track is, with its tracks under it', () => {
    const s = song();
    expect(layerRows(s.tracks).map((t) => t.id)).toEqual(['gtr', 'bv', 'har', 'dbl']);
    const empty = [...s.tracks, group('empty'), track('bass', [])];
    expect(layerRows(empty).map((t) => t.id)).toEqual(['gtr', 'bv', 'har', 'dbl', 'empty', 'bass']);
    const apart = [track('a', [], { group: 'bv' }), track('b', []), group('bv'), track('c', [], { group: 'bv' })];
    expect(layerRows(apart).map((t) => t.id)).toEqual(['bv', 'a', 'c', 'b']);
  });

  it('isn’t counted as a track in the song list', () => {
    expect(summarize(song()).trackCount).toBe(3);
  });

  it('reads back from the file, and a group never has clips', () => {
    const raw = JSON.parse(serializeSong(song()));
    raw.tracks[3].clips = [{ id: 'x', takeId: 'g', start: 0, offset: 0, length: 1 }];
    raw.tracks[3].group = 'bv';
    const s = parseSong(JSON.stringify(raw));
    expect(byId(s, 'bv')).toMatchObject({ isGroup: true, clips: [] });
    expect('group' in byId(s, 'bv')).toBe(false);
    expect(byId(s, 'har').group).toBe('bv');
  });
});

describe('mute and solo through a group', () => {
  const gain = (s: Song, id: string) => trackGain(byId(s, id), s.tracks);

  it('silences what the timeline draws faded: by the group’s mute and by another’s solo, never by its own group’s solo or a volume of 0', () => {
    const withTracks = (changes: Record<string, object>) => song().tracks.map((t) => ({ ...t, ...changes[t.id] }));
    const silenced = (tracks: Song['tracks']) => tracks.filter((t) => isSilenced(t, tracks)).map((t) => t.id).sort();
    expect(silenced(withTracks({}))).toEqual([]);
    expect(silenced(withTracks({ bv: { solo: true } }))).toEqual(['gtr']);
    expect(silenced(withTracks({ bv: { muted: true } }))).toEqual(['bv', 'dbl', 'har']);
    expect(silenced(withTracks({ har: { solo: true } }))).toEqual(['dbl', 'gtr']);
    expect(silenced(withTracks({ gtr: { volume: 0 } }))).toEqual([]);
  });

  it('plays one track alone through its group, even with the track or its group muted and another soloed', () => {
    const s = { ...song(), tracks: song().tracks.map((t) => (t.id === 'bv' || t.id === 'har' ? { ...t, muted: true } : t.id === 'gtr' ? { ...t, solo: true } : t)) };
    const alone = { ...s, tracks: aloneTracks(s.tracks, 'har') };
    expect([gain(alone, 'gtr'), gain(alone, 'har'), gain(alone, 'dbl'), gain(alone, 'bv')]).toEqual([0, 1, 0, 1]);
    // The song itself is left as it was.
    expect(byId(s, 'har').muted).toBe(true);
    expect(byId(s, 'gtr').solo).toBe(true);
  });

  it('hears the song as it is when no track plays alone, and with only that track when one does', () => {
    const s = song();
    expect(heardAlone(s, null)).toBe(s);
    expect(heardAlone(s, 'gtr').tracks.map((t) => t.solo)).toEqual([true, false, false, false]);
  });

  it('hears an open keyboard’s track alongside the rest, muted or not soloed, its group too', () => {
    const s = { ...song(), tracks: song().tracks.map((t) => (t.id === 'bv' || t.id === 'har' ? { ...t, muted: true } : t.id === 'gtr' ? { ...t, solo: true } : t)) };
    const keys = { ...s, tracks: keysTracks(s.tracks, 'har') };
    // Guitar stays soloed and Double stays out of it: only the keyboard's track joins what's heard.
    expect([gain(keys, 'gtr'), gain(keys, 'har'), gain(keys, 'dbl'), gain(keys, 'bv')]).toEqual([1, 1, 0, 1]);
    expect(byId(s, 'har').muted).toBe(true);
  });

  it('leaves the tracks as they are with no solo, and the song as it is with no keyboard open', () => {
    const s = song();
    expect(keysTracks(s.tracks, 'gtr').map((t) => [t.muted, t.solo])).toEqual(s.tracks.map((t) => [t.muted, t.solo]));
    expect(heardWithKeys(s, null)).toBe(s);
    expect(heardWithKeys(s, 'gone').tracks).toEqual(s.tracks);
  });

  it('silences a muted group’s tracks', () => {
    const s = { ...song(), tracks: song().tracks.map((t) => (t.id === 'bv' ? { ...t, muted: true } : t)) };
    expect([gain(s, 'gtr'), gain(s, 'har'), gain(s, 'dbl'), gain(s, 'bv')]).toEqual([1, 0, 0, 0]);
  });

  it('lets a soloed group’s tracks play', () => {
    const s = { ...song(), tracks: song().tracks.map((t) => (t.id === 'bv' ? { ...t, solo: true } : t)) };
    expect([gain(s, 'gtr'), gain(s, 'har'), gain(s, 'dbl'), gain(s, 'bv')]).toEqual([0, 1, 1, 1]);
  });

  it('lets the group play for a soloed track in it, and not its other tracks', () => {
    const s = { ...song(), tracks: song().tracks.map((t) => (t.id === 'har' ? { ...t, solo: true } : t)) };
    expect([gain(s, 'gtr'), gain(s, 'har'), gain(s, 'dbl'), gain(s, 'bv')]).toEqual([0, 1, 0, 1]);
  });
});

describe('the mix', () => {
  it('sends each track in a group into it, and the group into the mix', () => {
    const into = Object.fromEntries(mixOf(song(), {}).map((e) => [e.trackId, e.into]));
    expect(into).toEqual({ gtr: '', har: 'bv', dbl: 'bv', bv: '' });
  });

  it('lets a group’s echo ring on after its tracks end', () => {
    const s = song();
    const echo = { ...DEFAULT_EFFECTS, echo: { ...DEFAULT_EFFECTS.echo, on: true, amount: 50, repeats: 0 } };
    const withEcho = { ...s, tracks: [track('gtr', [clip('c1', 'g', 0, 4)]), ...s.tracks.slice(1, 3), group('bv', { effects: echo })] };
    expect(mixLength(withEcho)).toBeGreaterThan(10);
  });

  it('starts a track early by its own plugins’ delay and its group’s', () => {
    const mix = [{ trackId: 'gtr', into: '' }, { trackId: 'har', into: 'bv' }, { trackId: 'dbl', into: 'bv' }, { trackId: 'bv', into: '' }];
    expect(groupLatency(mix, { har: 0.01, bv: 0.02 })).toEqual({ har: 0.03, dbl: 0.02, bv: 0.02 });
  });
});

describe('stems', () => {
  it('makes one file of a picked group, its tracks through it', () => {
    const plan = stemsPlan(song(), ['bv'], 'mix', {})!;
    expect(plan.stems).toHaveLength(1);
    expect(plan.stems[0].name).toContain('Backing vocals');
    expect(plan.stems[0].schedule.map((c) => c.trackId).sort()).toEqual(['dbl', 'har']);
    expect(plan.stems[0].mix.map((e) => [e.trackId, e.into])).toEqual([['har', 'bv'], ['dbl', 'bv'], ['bv', '']]);
  });

  it('plays a track picked by itself through its group', () => {
    const plan = stemsPlan(song(), ['har', 'gtr'], 'mix', {})!;
    expect(plan.stems.map((s) => s.trackId)).toEqual(['gtr', 'har']);
    expect(plan.stems[1].mix.map((e) => [e.trackId, e.into])).toEqual([['har', 'bv'], ['bv', '']]);
  });

  it('leaves groups out as recorded', () => {
    const plan = stemsPlan(song(), ['bv'], 'dry', {})!;
    expect(plan.stems[0].mix.map((e) => [e.trackId, e.into])).toEqual([['har', ''], ['dbl', '']]);
  });

  it('makes nothing of a group with no recordings', () => {
    expect(stemsPlan({ ...song(), tracks: [group('bv')] }, ['bv'], 'mix', {})).toBeNull();
  });
});

describe('merging tracks in a group', () => {
  it('merges them without the group and puts the merge in it', () => {
    const plan = mergePlan(song(), ['har', 'dbl'], {})!;
    expect(plan.mix.every((e) => e.into === '')).toBe(true);
    const merged = addMerge(song(), ['har', 'dbl'], take('m', 9), 1, 1, LATER);
    expect(merged.tracks.find((t) => t.name === 'm')?.group).toBe('bv');
  });

  it('puts the merge in no group when the tracks weren’t in one together', () => {
    const merged = addMerge(song(), ['gtr', 'har'], take('m', 10), 0, 1, LATER);
    expect(merged.tracks.find((t) => t.name === 'm')?.group).toBeUndefined();
  });
});

describe('turning down under a group', () => {
  const levels = { 'audio/h.m4a': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 'audio/d.m4a': [1, 1, 1, 1, 1] };

  it('offers every other track and group but the track’s own group, and a group none of its tracks', () => {
    const s = song();
    expect(duckChoices(s.tracks, byId(s, 'gtr')).map((t) => t.id)).toEqual(['har', 'dbl', 'bv']);
    expect(duckChoices(s.tracks, byId(s, 'har')).map((t) => t.id)).toEqual(['gtr', 'dbl']);
    expect(duckChoices(s.tracks, byId(s, 'bv')).map((t) => t.id)).toEqual(['gtr']);
  });

  it('dips while any of the group’s tracks sounds', () => {
    const s = { ...song(), tracks: song().tracks.map((t) => (t.id === 'gtr' ? { ...t, duck: { on: true, under: 'bv', db: 6 } } : t)) };
    const schedule = [
      { trackId: 'har', file: 'audio/h.m4a', start: 2, offset: 0, length: 8 },
      { trackId: 'dbl', file: 'audio/d.m4a', start: 1, offset: 0, length: 6 },
    ] as never;
    expect(duckFiles(s, schedule).sort()).toEqual(['audio/d.m4a', 'audio/h.m4a']);
    expect(duckDips(s, byId(s, 'gtr'), schedule, levels).some((p) => p.db < 0)).toBe(true);
  });
});

describe('mix versions', () => {
  it('keep each track’s group, and don’t put back one deleted since', () => {
    let s = saveMixVersion(song(), 'Grouped', NOW);
    const id = s.mixVersion!;
    s = setGroup(s, 'har', null, LATER);
    s = switchMixVersion(s, id, LATER);
    expect(byId(s, 'har').group).toBe('bv');
    s = switchMixVersion(removeTrack(s, 'bv', LATER), id, LATER);
    expect('group' in byId(s, 'har')).toBe(false);
  });
});

describe('grouping several tracks at once', () => {
  const t = (id: string, extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips: [], ...extra });
  const start: Song = { ...newSong('Sails', LATER), tracks: [t('a'), t('b'), t('c'), t('ref', { reference: true })] };

  it('makes one group with the picked tracks in it', () => {
    const s = groupTracks(start, ['a', 'c'], 'Harmonies', LATER);
    const g = s.tracks.find((x) => x.isGroup)!;
    expect(g.name).toBe('Harmonies');
    expect(membersOf(s.tracks, g.id).map((x) => x.id)).toEqual(['a', 'c']);
  });

  it('names it Group 1 when the name is blank', () => {
    expect(groupTracks(start, ['a', 'b'], '  ', LATER).tracks.find((x) => x.isGroup)?.name).toBe('Group 1');
  });

  it('moves a track out of the group it was in', () => {
    const first = addGroup(start, 'a', LATER);
    const s = groupTracks(first.song, ['a', 'b'], 'New', LATER);
    expect(membersOf(s.tracks, first.group.id)).toEqual([]);
  });

  it('leaves no empty group when none of the tracks can be grouped', () => {
    expect(groupTracks(start, ['ref', 'gone'], '', LATER)).toBe(start);
  });

  it('is offered from two tracks that can be in a group', () => {
    expect(canGroupTracks([t('a'), t('ref', { reference: true }), t('g', { isGroup: true })])).toBe(false);
    expect(canGroupTracks([t('a'), t('b')])).toBe(true);
  });
});

describe('dropping a track dragged in Layers', () => {
  const tracks = [track('guitar', []), track('a', [], { group: 'g' }), track('b', [], { group: 'g' }), group('g'), group('h'), track('c', [], { group: 'h' }), track('ref', [], { reference: true })];

  it('joins the group of the row it is let go over, a group row or one of its tracks', () => {
    expect(groupDrop(tracks, 'guitar', 'g')).toEqual({ kind: 'join', group: tracks[3] });
    expect(groupDrop(tracks, 'guitar', 'b')).toEqual({ kind: 'join', group: tracks[3] });
    expect(groupDrop(tracks, 'a', 'h')).toEqual({ kind: 'join', group: tracks[4] });
  });

  it('leaves its group over a track in none, or over New track', () => {
    expect(groupDrop(tracks, 'a', 'guitar')).toEqual({ kind: 'leave', from: tracks[3] });
    expect(groupDrop(tracks, 'a', null)).toEqual({ kind: 'leave', from: tracks[3] });
  });

  it('does nothing when it would change nothing', () => {
    expect(groupDrop(tracks, 'a', 'a')).toBeNull();
    expect(groupDrop(tracks, 'a', 'g')).toBeNull();
    expect(groupDrop(tracks, 'a', 'b')).toBeNull();
    expect(groupDrop(tracks, 'guitar', null)).toBeNull();
  });

  it('never moves a group or a reference, or a track that is gone', () => {
    expect(groupDrop(tracks, 'g', 'h')).toBeNull();
    expect(groupDrop(tracks, 'ref', 'g')).toBeNull();
    expect(groupDrop(tracks, 'nope', 'g')).toBeNull();
  });

  it('applies through setGroup', () => {
    const s = { ...song(), tracks };
    const drop = groupDrop(tracks, 'guitar', 'g');
    const next = setGroup(s, 'guitar', drop?.kind === 'join' ? drop.group.id : null, LATER);
    expect(next.tracks.find((t) => t.id === 'guitar')?.group).toBe('g');
  });
});

describe('where a group has sound', () => {
  it('merges clips that overlap or touch, and keeps gaps apart', () => {
    const tracks = [
      group('g'),
      track('a', [clip('1', 't', 0, 4), clip('2', 't', 10, 2)], { group: 'g' }),
      track('b', [clip('3', 't', 3, 3), clip('4', 't', 6, 1)], { group: 'g' }),
      track('other', [clip('5', 't', 0, 99)]),
    ];
    expect(groupSpans(tracks, 'g')).toEqual([
      { start: 0, end: 7, members: ['a', 'b'] },
      { start: 10, end: 12, members: ['a'] },
    ]);
  });

  it('is empty for a group with no clips under it', () => {
    expect(groupSpans([group('g'), track('a', [], { group: 'g' })], 'g')).toEqual([]);
  });
});
