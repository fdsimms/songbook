import { describe, expect, it } from 'vitest';
import { Library, MemoryFiles } from '../../src/core/library';
import { CONFLICT_LYRICS, mergeConflict, mergeSong, rebaseOnSave, SONG_FIELDS, TRACK_FIELDS, type SongPart, type TrackPart } from '../../src/core/merge';
import { clipsToTrack } from '../../src/core/clipToTrack';
import { addClip, addTake, editSong, editTake, editTrack, newSong, parseSong, removeClip, removeTrack, replaceClip, serializeSong, takeToNewTrack } from '../../src/core/song';
import { deleteTake, forgetDeleted, restoreTake } from '../../src/core/trash';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { EMPTY_HISTORY, recordEdit, undo } from '../../src/core/history';
import { addSection } from '../../src/core/loop';
import { saveMixVersion, updateMixVersion } from '../../src/core/mixVersions';
import { DEFAULT_WHOLE_MIX, wholeMixOf } from '../../src/core/wholeMix';
import type { DrumBeat, Drums, Song, Take, Track, TrackPlugin, TrackTune } from '../../src/core/types';
import { addPass, addRoom } from '../../src/core/realRoom';
import { recordedRoom, songInARoom } from '../support/realRoom';

const T0 = new Date(2026, 11, 11, 12);
const T1 = new Date(2026, 11, 11, 12, 5);
const T2 = new Date(2026, 11, 11, 12, 6);

function take(id: string): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration: 8, recordedAt: T0.toISOString(), starred: false, note: '' };
}

function base(): Song {
  return takeToNewTrack(addTake(newSong('Song', T0), take('a'), T0), 'a', T0);
}

describe('mergeSong', () => {
  it('keeps lyrics typed on one device and a take recorded on the other', () => {
    const b = base();
    const mac = editSong(b, { lyrics: 'new words' }, T1);
    const phone = addTake(b, take('b'), T2);
    const merged = mergeSong(b, mac, phone);
    expect(merged.lyrics).toBe('new words');
    expect(merged.takes.map((t) => t.id)).toEqual(['a', 'b']);
    expect(merged.updatedAt).toBe(T2.toISOString());
  });

  describe('pitch correction and plugins changed on both devices', () => {
    const plugin = (id: string, state = '') => ({ id, type: 'aufx', subtype: 'abcd', manufacturer: 'Demo', name: id, maker: 'Demo', on: true, state });
    const onTrack = (s: Song, extra: Partial<Song['tracks'][number]>): Song => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, ...extra })) });
    const tuneOf = (extra: Partial<TrackTune>): TrackTune => ({ on: true, tonic: 0, scale: 'major', detailed: false, strength: 2, speed: 2, amount: 4, ...extra });
    const moved = (to: number) => ({ edits: [{ start: 1, end: 2, to, drift: 0, vibrato: 2 }], splits: [] });

    it("keeps notes moved on one and the setting changed on the other, take by take", () => {
      const b = onTrack(base(), { tune: tuneOf({ notes: { a: moved(60) } }) });
      const mac = onTrack(b, { tune: tuneOf({ strength: 3, notes: { a: moved(60) } }) });
      const phone = onTrack(b, { tune: tuneOf({ notes: { a: moved(62), b: moved(64) } }) });
      const kept = tuneOf({ strength: 3, notes: { a: moved(62), b: moved(64) } });
      expect(mergeSong(b, mac, phone).tracks[0].tune).toEqual(kept);
      expect(mergeSong(b, phone, mac).tracks[0].tune).toEqual(kept);
      // Notes put back on one device are gone from both.
      expect(mergeSong(b, onTrack(b, { tune: tuneOf({}) }), mac).tracks[0].tune).toEqual(tuneOf({ strength: 3 }));
    });

    it('keeps a plugin added on one and the settings changed on the other, on a track and on the whole mix', () => {
      const amp = plugin('amp', 'plugins/amp-1.aupreset');
      const changed = plugin('amp', 'plugins/amp-2.aupreset');
      const verb = plugin('verb');
      const on = (s: Song, plugins: TrackPlugin[]): Song => ({ ...onTrack(s, { plugins }), wholeMix: { ...wholeMixOf(s), plugins } });
      const b = on(base(), [amp]);
      const merged = mergeSong(b, on(b, [changed]), on(b, [amp, verb]));
      expect(merged.tracks[0].plugins).toEqual([changed, verb]);
      expect(merged.wholeMix!.plugins).toEqual([changed, verb]);
      // Taken off on one device, it's off both.
      const removed = mergeSong(b, on(b, []), on(b, [amp, verb]));
      expect(removed.tracks[0].plugins).toEqual([verb]);
      expect(removed.wholeMix!.plugins).toEqual([verb]);
    });
  });

  it('keeps recordings to comp from kept on both devices, and drops one whose take is gone', () => {
    const b = addTake(addTake(base(), take('b'), T0), take('c'), T0);
    const lane = (id: string, takeId: string) => ({ id, takeId, start: 0, offset: 0, length: 8 });
    const withLanes = (s: Song, lanes: ReturnType<typeof lane>[]): Song => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, lanes: [...(t.lanes ?? []), ...lanes] })) });
    const mac = withLanes(b, [lane('l1', 'b')]);
    const phone = withLanes({ ...b, takes: b.takes.filter((t) => t.id !== 'c') }, [lane('l2', 'a')]);
    const merged = mergeSong(withLanes(b, [lane('l0', 'c')]), withLanes(mac, [lane('l0', 'c')]), withLanes(phone, [lane('l0', 'c')]));
    expect(merged.tracks[0].lanes?.map((l) => l.id).sort()).toEqual(['l1', 'l2']);
  });

  it('is the same whichever side saves second', () => {
    const b = base();
    const mac = editSong(b, { lyrics: 'new words', bpm: 80 }, T1);
    const phone = addTake(editSong(b, { key: 'D' }, T2), take('b'), T2);
    const one = mergeSong(b, mac, phone);
    const two = mergeSong(b, phone, mac);
    expect(one.lyrics).toBe(two.lyrics);
    expect([one.bpm, one.key]).toEqual([80, 'D']);
    expect([two.bpm, two.key]).toEqual([80, 'D']);
    expect(new Set(one.takes.map((t) => t.id))).toEqual(new Set(two.takes.map((t) => t.id)));
  });

  it('removes what one side removed, along with its clips', () => {
    const b = base();
    const ours = editSong(b, { title: 'Renamed' }, T1);
    const theirs = deleteTake(b, 'a', T2);
    const merged = mergeSong(b, ours, theirs);
    expect(merged.title).toBe('Renamed');
    expect(merged.takes).toEqual([]);
    expect(merged.tracks[0].clips).toEqual([]);
  });

  it('keeps a take deleted on the other side deleted, even one changed here', () => {
    // Its file has moved to deleted/ on that device, so as a take it couldn't play.
    const b = base();
    const ours = editTake(b, 'a', { starred: true }, T1);
    const theirs = deleteTake(b, 'a', T2);
    const merged = mergeSong(b, ours, theirs);
    expect(merged.takes.map((t) => t.id)).toEqual([]);
    expect(merged.deletedTakes?.map((d) => d.id)).toEqual(['a']);
  });

  it('keeps a take put back on one side while the other changed it', () => {
    const deleted = deleteTake(base(), 'a', T1);
    const ours = restoreTake(deleted, 'a', T2);
    const theirs = editSong(deleted, { lyrics: 'new words' }, T2);
    expect(mergeSong(deleted, ours, theirs).takes.map((t) => t.id)).toContain('a');
  });

  it('merges clips inside a track by id', () => {
    const b = addTake(base(), take('b'), T0);
    const trackId = b.tracks[0].id;
    const ours = addClip(b, trackId, { id: 'c-ours', takeId: 'b', start: 4, offset: 0, length: 2 }, T1);
    const theirs = addClip(b, trackId, { id: 'c-theirs', takeId: 'b', start: 8, offset: 0, length: 2 }, T2);
    const ids = mergeSong(b, ours, theirs).tracks[0].clips.map((c) => c.id);
    expect(ids).toHaveLength(3);
    expect(ids).toContain('c-ours');
    expect(ids).toContain('c-theirs');
  });

  it('keeps a fade taken off on one device when the other changed something else', () => {
    const start = base();
    const clipId = start.tracks[0].clips[0].id;
    const withFade = (s: Song, fadeIn?: number): Song => ({
      ...s,
      tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === clipId ? (fadeIn === undefined ? { ...c, fadeIn: undefined } : { ...c, fadeIn }) : c)) })),
    });
    const b = withFade(start, 1);
    const { fadeIn: _gone, ...clipWithout } = b.tracks[0].clips[0];
    const mac: Song = { ...b, tracks: [{ ...b.tracks[0], clips: [clipWithout] }] };
    const phone = editSong(b, { lyrics: 'words' }, T2);
    const merged = mergeSong(b, mac, phone);
    expect(merged.tracks[0].clips[0].fadeIn).toBeUndefined();
    expect('fadeIn' in merged.tracks[0].clips[0]).toBe(false);
    expect(merged.lyrics).toBe('words');
  });
});


describe('words written on two devices', () => {
  it('keeps a verse written here and a word fixed there, in the lyrics, the notes and a draft', () => {
    const draft = { id: 'd1', name: 'Darker', lyrics: 'one\ntwo', createdAt: T0.toISOString(), updatedAt: T0.toISOString() };
    const b = { ...editSong(base(), { lyrics: 'one\ntwo', notes: 'Capo 2\nSlower' }, T0), drafts: [draft] };
    const here = { ...editSong(b, { lyrics: 'one\ntwo\nthree', notes: 'Capo 2\nSlower\nTry a waltz' }, T1), drafts: [{ ...draft, lyrics: 'one\ntwo\nthree' }] };
    const there = { ...editSong(b, { lyrics: 'ONE\ntwo', notes: 'Capo 3\nSlower' }, T2), drafts: [{ ...draft, name: 'Dark', lyrics: 'ONE\ntwo' }] };
    for (const merged of [mergeSong(b, here, there), mergeSong(b, there, here)]) {
      expect(merged.lyrics).toBe('ONE\ntwo\nthree');
      expect(merged.notes).toBe('Capo 3\nSlower\nTry a waltz');
      expect(merged.drafts).toMatchObject([{ name: 'Dark', lyrics: 'ONE\ntwo\nthree' }]);
    }
  });
});

describe('what holds several things merges one at a time', () => {
  const trackId = (s: Song) => s.tracks[0].id;

  it('keeps reverb turned on here and EQ turned on there, on a track that had no effects', () => {
    const b = base();
    const d = DEFAULT_EFFECTS;
    const mac = editTrack(b, trackId(b), { effects: { ...d, reverb: { ...d.reverb, on: true } } }, T1);
    const phone = editTrack(b, trackId(b), { effects: { ...d, eq: { ...d.eq, on: true } } }, T2);
    for (const merged of [mergeSong(b, mac, phone), mergeSong(b, phone, mac)]) {
      expect(merged.tracks[0].effects?.reverb.on).toBe(true);
      expect(merged.tracks[0].effects?.eq.on).toBe(true);
      expect(merged.tracks[0].effects?.echo).toEqual(d.echo);
    }
  });

  it('keeps one effect changed on each device on a track that already had effects, and this side wins the same one', () => {
    const d = DEFAULT_EFFECTS;
    const b0 = base();
    const b = editTrack(b0, trackId(b0), { effects: d }, T0);
    const mac = editTrack(b, trackId(b), { effects: { ...d, echo: { ...d.echo, on: true }, reverb: { ...d.reverb, amount: 0.9 } } }, T1);
    const phone = editTrack(b, trackId(b), { effects: { ...d, gate: { ...d.gate, on: true }, reverb: { ...d.reverb, amount: 0.1 } } }, T2);
    const merged = mergeSong(b, mac, phone);
    expect(merged.tracks[0].effects?.echo.on).toBe(true);
    expect(merged.tracks[0].effects?.gate.on).toBe(true);
    expect(merged.tracks[0].effects?.reverb.amount).toBe(0.9);
  });

  it('leaves a track with no effects on either device without any', () => {
    const b = base();
    const merged = mergeSong(b, editSong(b, { lyrics: 'x' }, T1), editSong(b, { notes: 'y' }, T2));
    expect('effects' in merged.tracks[0]).toBe(false);
    expect('effectLines' in merged.tracks[0]).toBe(false);
  });

  it("keeps a line over one effect drawn here and one over another drawn there", () => {
    const b = base();
    const line = (value: number) => ({ on: true, points: [{ at: 0, value }] });
    const mac = editTrack(b, trackId(b), { effectLines: { reverb: line(0.2) } }, T1);
    const phone = editTrack(b, trackId(b), { effectLines: { echo: line(0.7) } }, T2);
    expect(mergeSong(b, mac, phone).tracks[0].effectLines).toEqual({ reverb: line(0.2), echo: line(0.7) });
    // One taken off here stays off, and the other device's stays.
    const both = mergeSong(b, mac, phone);
    const cleared = editTrack(both, trackId(both), { effectLines: { echo: line(0.7) } }, T2);
    const other = editTrack(both, trackId(both), { effectLines: { reverb: line(0.2), echo: line(0.5) } }, T2);
    expect(mergeSong(both, cleared, other).tracks[0].effectLines).toEqual({ echo: line(0.5) });
  });

  it("keeps a Drums track's beat for one section changed here and another's there", () => {
    const beat = (kick: number[]): DrumBeat => ({ steps: { kick }, swing: 0 });
    const withBeats = (s: Song, beats: Record<string, DrumBeat>, at: Date): Song => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, drums: { beats } })), updatedAt: at.toISOString() });
    const b = withBeats(base(), { other: beat([1, 0, 0, 0]), verse: beat([1, 0, 1, 0]) }, T0);
    const mac = withBeats(b, { other: beat([1, 1, 1, 1]), verse: beat([1, 0, 1, 0]) }, T1);
    const phone = withBeats(b, { other: beat([1, 0, 0, 0]), verse: beat([2, 0, 0, 0]), chorus: beat([1, 0, 0, 1]) }, T2);
    expect(mergeSong(b, mac, phone).tracks[0].drums?.beats).toEqual({ other: beat([1, 1, 1, 1]), verse: beat([2, 0, 0, 0]), chorus: beat([1, 0, 0, 1]) });
  });

  it("keeps both devices' changes to a Drums track's rows, a setting at a time", () => {
    const b = base();
    const rows = (s: Song, r: Drums['rows'], at: Date): Song => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, drums: { beats: {}, rows: r } })), updatedAt: at.toISOString() });
    const from = rows(b, { hat: { db: -3 } }, T0);
    const mac = rows(from, { hat: { db: -6 }, kick: { note: 24 } }, T1);
    const phone = rows(from, { hat: { db: -3, muted: true }, kick: { db: 2 } }, T2);
    expect(mergeSong(from, mac, phone).tracks[0].drums?.rows).toEqual({ hat: { db: -6, muted: true }, kick: { note: 24, db: 2 } });
  });

  it('keeps a tag added on each device, and takes off one either removed', () => {
    const b = editSong(base(), { tags: ['demo', 'old'] }, T0);
    const mac = editSong(b, { tags: ['demo', 'old', 'sad'] }, T1);
    const phone = editSong(b, { tags: ['demo', 'fast'] }, T2);
    expect(mergeSong(b, mac, phone).tags).toEqual(['demo', 'sad', 'fast']);
    expect(mergeSong(b, phone, mac).tags).toEqual(['demo', 'fast', 'sad']);
  });

  it('keeps the whole mix band changed here and the one changed there', () => {
    const d = DEFAULT_EFFECTS;
    const whole = { eq: d.eq, saturation: d.saturation, glue: { on: false, amount: 0.5 }, width: d.width };
    const b: Song = { ...base(), wholeMix: whole };
    const mac: Song = { ...b, wholeMix: { ...whole, glue: { on: true, amount: 0.5 } }, updatedAt: T1.toISOString() };
    const phone: Song = { ...b, wholeMix: { ...whole, eq: { ...d.eq, on: true } }, updatedAt: T2.toISOString() };
    const merged = mergeSong(b, mac, phone);
    expect(merged.wholeMix?.glue.on).toBe(true);
    expect(merged.wholeMix?.eq.on).toBe(true);
  });
});

describe('removed on one device, changed on the other', () => {
  it('keeps a track deleted here when the other device recorded onto it meanwhile', () => {
    const b = base();
    const id = b.tracks[0].id;
    const mac = removeTrack(b, id, T1);
    const phone = addClip(addTake(b, take('b'), T2), id, { id: 'c2', takeId: 'b', start: 20, offset: 0, length: 8 }, T2);
    for (const merged of [mergeSong(b, mac, phone), mergeSong(b, phone, mac)]) {
      expect(merged.tracks.map((t) => t.id)).toEqual([id]);
      expect(merged.tracks[0].clips.map((c) => c.takeId)).toContain('b');
      expect(merged.takes.map((t) => t.id)).toEqual(['a', 'b']);
    }
  });

  it('lets a track deleted here go when the other device only changed its volume', () => {
    const b = base();
    const id = b.tracks[0].id;
    expect(mergeSong(b, removeTrack(b, id, T1), editTrack(b, id, { volume: 0.5 }, T2)).tracks).toEqual([]);
  });

  it("doesn't list a take the other device deleted for good, even one starred here", () => {
    const b = base();
    const purged = forgetDeleted(deleteTake(b, 'a', T1), ['a'], T1);
    const starred = editTake(b, 'a', { starred: true }, T2);
    for (const merged of [mergeSong(b, starred, purged), mergeSong(b, purged, starred)]) {
      expect(merged.takes).toEqual([]);
      expect(merged.deletedTakes).toBeUndefined();
      expect(merged.tracks.flatMap((t) => t.clips)).toEqual([]);
    }
  });
});

describe('sections after a merge', () => {
  it("puts a section the other device added where it falls in time", () => {
    let b = addSection(base(), { id: 'verse', name: 'Verse', start: 0, end: 8 }, T0);
    b = addSection(b, { id: 'bridge', name: 'Bridge', start: 20, end: 28 }, T0);
    const mac = editSong(b, { lyrics: 'x' }, T2);
    const phone = addSection(b, { id: 'chorus', name: 'Chorus', start: 10, end: 18 }, T1);
    expect(mergeSong(b, mac, phone).sections.map((s) => s.id)).toEqual(['verse', 'chorus', 'bridge']);
  });
});

describe('a mix version saved over', () => {
  it('goes back to the earlier mix when Update is undone', () => {
    const b = base();
    const id = b.tracks[0].id;
    const saved = saveMixVersion(b, 'Mix 1', T0);
    const version = saved.mixVersions![0];
    const quieter = editTrack(saved, id, { volume: 0.5 }, T1);
    const updated = updateMixVersion(quieter, version.id, T2);
    expect(updated.mixVersions![0].tracks[id].volume).toBe(0.5);
    const undone = undo(recordEdit(EMPTY_HISTORY, quieter, updated, 1000), updated, new Date(2026, 11, 11, 12, 7))!.song;
    expect(undone.mixVersions![0].tracks[id].volume).toBe(version.tracks[id].volume);
    expect(undone.mixVersions![0].savedAt).toBe(version.savedAt);
  });

  it('keeps the later save when both devices updated it', () => {
    const b0 = base();
    const id = b0.tracks[0].id;
    const b = saveMixVersion(b0, 'Mix 1', T0);
    const v = b.mixVersions![0].id;
    const mac = updateMixVersion(editTrack(b, id, { volume: 0.5 }, T1), v, T1);
    const phone = updateMixVersion(editTrack(b, id, { volume: 0.25 }, T2), v, T2);
    expect(mergeSong(b, mac, phone).mixVersions![0].tracks[id].volume).toBe(0.25);
    expect(mergeSong(b, phone, mac).mixVersions![0].tracks[id].volume).toBe(0.25);
  });

  it("says it keeps Real room only when the mix it took does", () => {
    const b0 = base();
    const id = b0.tracks[0].id;
    // Saved by a Tinpan from before versions kept Real room, then updated by it on one device and by a newer one on the other.
    const old = (s: Song): Song => ({ ...s, mixVersions: s.mixVersions!.map(({ keepsRoom: _, ...v }) => v) });
    const b = old(saveMixVersion(b0, 'Mix 1', T0));
    const v = b.mixVersions![0].id;
    const newer = updateMixVersion(editTrack(b, id, { volume: 0.5 }, T1), v, T1);
    const older = old(updateMixVersion(editTrack(b, id, { volume: 0.25 }, T2), v, T2));
    for (const merged of [mergeSong(b, newer, older), mergeSong(b, older, newer)]) {
      expect(merged.mixVersions![0].tracks[id].volume).toBe(0.25);
      expect(merged.mixVersions![0].keepsRoom).toBeUndefined();
    }
  });
});

describe('two devices naming a new take or track', () => {
  const named = (id: string, name: string, at: Date): Take => ({ ...take(id), name, recordedAt: at.toISOString() });

  it('renumbers the later of two new takes that both took the next number', () => {
    const b = addTake(newSong('Song', T0), named('a', 'Take 1', T0), T0);
    const mac = addTake(b, named('m', 'Take 2', T2), T2);
    const phone = addTake(b, named('p', 'Take 2', T1), T1);
    for (const merged of [mergeSong(b, mac, phone), mergeSong(b, phone, mac)]) {
      const names = Object.fromEntries(merged.takes.map((t) => [t.id, t.name]));
      expect(names).toEqual({ a: 'Take 1', p: 'Take 2', m: 'Take 3' });
    }
  });

  it('leaves a name the person typed, and a take that was already there, alone', () => {
    const b = addTake(newSong('Song', T0), named('a', 'Take 1', T0), T0);
    const mac = addTake(b, named('m', 'Chorus idea', T2), T2);
    const phone = addTake(b, named('p', 'Chorus idea', T1), T1);
    expect(mergeSong(b, mac, phone).takes.map((t) => t.name)).toEqual(['Take 1', 'Chorus idea', 'Chorus idea']);
    const twice = addTake(b, named('n', 'Take 1', T1), T1);
    const later = editSong(twice, { bpm: 90 }, T2);
    expect(mergeSong(twice, later, twice).takes.map((t) => t.name)).toEqual(['Take 1', 'Take 1']);
    const clash = addTake(b, named('q', 'Take 1', T1), T1);
    expect(mergeSong(b, clash, b).takes.map((t) => t.name)).toEqual(['Take 1', 'Take 2']);
  });

  it('renumbers a new track the same way', () => {
    const b = base();
    const mac = takeToNewTrack(addTake(b, take('m'), T1), 'm', T1);
    const phone = takeToNewTrack(addTake(b, take('p'), T1), 'p', T1);
    const names = (s: Song) => s.tracks.map((t) => t.name);
    expect(new Set(names(mac)).size + new Set(names(phone)).size).toBe(4);
    const merged = mergeSong(b, mac, phone);
    expect(new Set(names(merged)).size).toBe(3);
  });
});

describe('rebaseOnSave', () => {
  const T3 = new Date(2026, 11, 11, 12, 7);

  it("keeps the other device's change when more was typed while a merging save was written", async () => {
    const lib = new Library(new MemoryFiles(), '/songs');
    const b = await lib.saveSong(base(), null);
    // The Mac saves a new tempo.
    await lib.saveSong(editSong(b, { bpm: 80 }, T1), b);
    // The phone saves a title, which merges with the Mac's tempo, and lyrics are typed while it writes.
    const sent = editSong(b, { title: 'New title' }, T2);
    const written = await lib.saveSong(sent, b);
    expect(written.bpm).toBe(80);
    const typed = editSong(sent, { lyrics: 'more words' }, T3);
    const held = rebaseOnSave(sent, written, typed);
    expect([held.title, held.bpm, held.lyrics]).toEqual(['New title', 80, 'more words']);
    // The next save, based on what was written, keeps all three.
    const next = await lib.saveSong(held, written);
    expect([next.title, next.bpm, next.lyrics]).toEqual(['New title', 80, 'more words']);
    expect((await lib.loadSong(b.id))?.bpm).toBe(80);
  });

  it('is what was written when nothing more was typed', () => {
    const b = base();
    const sent = editSong(b, { title: 'x' }, T1);
    const written = mergeSong(b, sent, editSong(b, { bpm: 90 }, T2));
    expect(rebaseOnSave(sent, written, sent)).toBe(written);
  });
});

describe('saving after a merge', () => {
  it("keeps what this device merged in when the other device, whose change was later, saves next", async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const b = await lib.saveSong(base(), null);
    // The phone stars a take a minute after the Mac typed lyrics; the Mac saves first, then the phone.
    const phoneWrote = await lib.saveSong(editTake(b, 'a', { starred: true }, T2), b);
    const macWrote = await lib.saveSong(editSong(b, { lyrics: 'new words' }, T1), b);
    // The merge keeps the phone's (later) time, so the phone mustn't take the file for its own.
    expect(macWrote.updatedAt).toBe(phoneWrote.updatedAt);
    const phoneAgain = await lib.saveSong(editSong(phoneWrote, { notes: 'later' }, T2), phoneWrote);
    expect(phoneAgain.lyrics).toBe('new words');
    expect((await lib.loadSong(b.id))!.lyrics).toBe('new words');
  });

  it('keeps a hand edit to song.json that left updatedAt alone', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const b = await lib.saveSong(base(), null);
    const path = '/songs/' + b.id + '/song.json';
    await files.writeText(path, JSON.stringify({ ...JSON.parse((await files.readText(path))!), notes: 'typed in a text editor' }));
    const saved = await lib.saveSong(editSong(b, { key: 'G' }, T1), b);
    expect(saved.notes).toBe('typed in a text editor');
    expect(saved.key).toBe('G');
  });
});

describe('mergeConflict', () => {
  it('keeps everything either version added, and the later version wins a field both changed', () => {
    const b = base();
    const phone = addTake(editSong(b, { key: 'D' }, T1), take('b'), T1);
    const mac = addTake(editSong(b, { key: 'E' }, T2), take('c'), T2);
    const merged = mergeConflict(phone, mac);
    expect(merged.takes.map((t) => t.id).sort()).toEqual(['a', 'b', 'c']);
    expect(merged.key).toBe('E');
    expect(merged.updatedAt).toBe(T2.toISOString());
  });

  it("keeps a drum sound of its own that only the earlier version has, and its row's settings", () => {
    const own = { sample: { file: 'samples/a.wav', name: 'Stomp', duration: 1 } };
    const withRows = (rows: Drums['rows'], at: Date): Song => ({ ...base(), updatedAt: at.toISOString(), tracks: [{ ...base().tracks[0], id: 't', clips: [], drums: { beats: {}, rows } }] });
    const merged = mergeConflict(withRows({ 'own-abc': own, kick: { db: -3 }, snare: { pan: 0.5 } }, T1), withRows({ kick: { db: -6 } }, T2));
    expect(merged.tracks[0].drums!.rows).toEqual({ kick: { db: -6 }, snare: { pan: 0.5 }, 'own-abc': own });
  });

  it('keeps clips added to the same track on both, and marks on the same take', () => {
    const b = addTake(base(), take('b'), T0);
    const trackId = b.tracks[0].id;
    const phone = addClip(b, trackId, { id: 'c-phone', takeId: 'b', start: 4, offset: 0, length: 2 }, T1);
    const mac = addClip(b, trackId, { id: 'c-mac', takeId: 'b', start: 8, offset: 0, length: 2 }, T2);
    const ids = mergeConflict(phone, mac).tracks[0].clips.map((c) => c.id);
    expect(ids).toContain('c-phone');
    expect(ids).toContain('c-mac');
  });

  it('keeps a recording kept to comp from that only the earlier version has', () => {
    const b = addTake(base(), take('b'), T0);
    const earlier: Song = { ...b, tracks: b.tracks.map((t) => ({ ...t, lanes: [{ id: 'l1', takeId: 'b', start: 0, offset: 0, length: 8 }] })), updatedAt: T1.toISOString() };
    const later = editSong(b, { title: 'Renamed' }, T2);
    expect(mergeConflict(later, earlier).tracks[0].lanes?.map((l) => l.id)).toEqual(['l1']);
    expect(mergeConflict(earlier, later).tracks[0].lanes?.map((l) => l.id)).toEqual(['l1']);
  });

  it('keeps tab notes, a section\'s beat and tags that only one version has, whichever was saved last', () => {
    const b = base();
    const tabNote = (id: string, start: number) => ({ id, string: 0, fret: 3, start });
    const beat = { steps: { kick: [1, 0, 0, 0] } };
    const version = (own: string, at: Date): Song => ({
      ...b,
      tags: ['shared', own],
      tracks: [
        { ...b.tracks[0], tab: { notes: [tabNote('both', 0), tabNote(own, own === 'phone' ? 1 : 2)] } },
        { ...b.tracks[0], id: 'drums', name: 'Drums', clips: [], drums: { beats: { '': beat, [own]: beat }, swing: 0 } },
      ] as unknown as Song['tracks'],
      updatedAt: at.toISOString(),
    });
    for (const merged of [mergeConflict(version('phone', T1), version('mac', T2)), mergeConflict(version('phone', T2), version('mac', T1))]) {
      expect([...merged.tags].sort()).toEqual(['mac', 'phone', 'shared']);
      expect(merged.tracks[0].tab!.notes.map((n) => n.id).sort()).toEqual(['both', 'mac', 'phone']);
      expect(Object.keys(merged.tracks[1].drums!.beats).sort()).toEqual(['', 'mac', 'phone']);
    }
  });

  it('keeps a tab only the earlier version has', () => {
    const b = base();
    const earlier = { ...b, updatedAt: T1.toISOString(), tracks: b.tracks.map((t) => ({ ...t, tab: { notes: [{ id: 'n1', string: 0, fret: 3, start: 0 }] } })) } as unknown as Song;
    expect(mergeConflict(earlier, editSong(b, { title: 'Renamed' }, T2)).tracks[0].tab?.notes.map((n) => n.id)).toEqual(['n1']);
  });

  it('keeps plugins, pitch correction, effects and lines only the earlier version has', () => {
    const b = base();
    const id = b.tracks[0].id;
    const plugin = (pid: string) => ({ id: pid, name: pid, maker: 'm', type: 'aufx', code: pid, on: true });
    const line = (v: number) => ({ on: true, points: [{ at: 0, v }] });
    const own = {
      plugins: [plugin('phone')], tune: { on: true, notes: { a: { edits: [] } } }, volumeLine: line(-3), panLine: line(1), songReverbSend: 0.4, duck: { by: 'x', amount: 6 },
      effects: { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true } }, effectLines: { reverb: line(0.5) },
    };
    const withTrack = (on: object, at: Date): Song => ({ ...b, tracks: b.tracks.map((t) => (t.id === id ? { ...t, ...on } : t)), updatedAt: at.toISOString() }) as unknown as Song;
    // Nothing of the kind on the later version: all of it stays.
    expect(mergeConflict(withTrack(own, T1), withTrack({ name: 'Voice' }, T2)).tracks[0]).toMatchObject({ ...own, name: 'Voice' });
    // Some on both: each plugin, effect, line and take's notes is kept, and the later version wins where both have one.
    const mac = {
      plugins: [plugin('mac')], tune: { on: false, notes: { b: { edits: [] } } }, volumeLine: line(-6),
      effects: { ...DEFAULT_EFFECTS, eq: { ...DEFAULT_EFFECTS.eq, on: true } }, effectLines: { echo: line(0.2) },
    };
    const merged = mergeConflict(withTrack(own, T1), withTrack(mac, T2)).tracks[0];
    expect(merged.plugins!.map((p) => p.id).sort()).toEqual(['mac', 'phone']);
    expect(merged.tune).toEqual({ on: false, notes: { a: { edits: [] }, b: { edits: [] } } });
    expect(merged.volumeLine).toEqual(line(-6));
    expect([merged.effects!.reverb.on, merged.effects!.eq.on]).toEqual([true, true]);
    expect(Object.keys(merged.effectLines!).sort()).toEqual(['echo', 'reverb']);
  });

  it("keeps the song's own reverb and echo, and each part of the whole mix, from the earlier version", () => {
    const b = base();
    const reverb = { on: true, size: 0.5 };
    const glued = { ...DEFAULT_WHOLE_MIX, glue: { on: true, amount: 0.7 }, plugins: [{ id: 'phone' }] };
    const earlier = { ...b, songReverb: reverb, songEcho: { on: true, beats: 1 }, wholeMix: glued, updatedAt: T1.toISOString() } as unknown as Song;
    expect(mergeConflict(earlier, editSong(b, { title: 'Renamed' }, T2))).toMatchObject({ title: 'Renamed', songReverb: reverb, songEcho: { on: true, beats: 1 }, wholeMix: glued });
    const later = { ...b, songReverb: { on: false, size: 0.2 }, wholeMix: { ...DEFAULT_WHOLE_MIX, width: { on: true, amount: 0.9 }, plugins: [{ id: 'mac' }] }, updatedAt: T2.toISOString() } as unknown as Song;
    const merged = mergeConflict(earlier, later);
    expect(merged.songReverb).toEqual({ on: false, size: 0.2 });
    expect(merged.wholeMix).toMatchObject({ glue: { on: true, amount: 0.7 }, width: { on: true, amount: 0.9 } });
    expect(merged.wholeMix!.plugins!.map((p) => p.id).sort()).toEqual(['mac', 'phone']);
  });

  it('keeps the details only the earlier version has, and the later version of one both have', () => {
    const b = base();
    const details = { kind: 'cover', artist: 'Demo Artist', capo: 3, color: 'teal' } as const;
    const earlier = { ...editSong(b, { bpm: 92 }, T1), ...details };
    const later = { ...editSong(b, { bpm: 99 }, T2), capo: 5 };
    for (const merged of [mergeConflict(earlier, later), mergeConflict(later, earlier)]) expect(merged).toMatchObject({ ...details, capo: 5, bpm: 99 });
  });

  it("keeps a take's words and level from the earlier version, and its note from the later", () => {
    const b = base();
    const withTake = (on: object, at: Date): Song => ({ ...b, takes: b.takes.map((t) => ({ ...t, ...on })), updatedAt: at.toISOString() });
    expect(mergeConflict(withTake({ words: [], db: -3, note: 'old' }, T1), withTake({ note: 'new' }, T2)).takes[0]).toMatchObject({ words: [], db: -3, note: 'new' });
  });

  it('keeps a clip moved to another track on one track, where the later version has it', () => {
    const b = takeToNewTrack(addTake(base(), take('b'), T0), 'b', T0);
    const id = b.tracks[0].clips[0].id;
    const moved = (at: Date) => clipsToTrack(b, [id], b.tracks[1].id, 30, true, () => 'x', at);
    const where = (s: Song) => s.tracks.filter((t) => t.clips.some((c) => c.id === id)).map((t) => t.id);
    expect(where(mergeConflict(editSong(b, { title: 'Renamed' }, T1), moved(T2)))).toEqual([b.tracks[1].id]);
    expect(where(mergeConflict(moved(T1), editSong(b, { title: 'Renamed' }, T2)))).toEqual([b.tracks[0].id]);
  });

  it('keeps the earlier lyrics in the notes when both versions changed them', () => {
    const b = editSong(base(), { lyrics: 'old', notes: 'Capo 2' }, T0);
    const merged = mergeConflict(editSong(b, { lyrics: 'from the plane' }, T1), editSong(b, { lyrics: 'from the Mac' }, T2));
    expect(merged.lyrics).toBe('from the Mac');
    expect(merged.notes).toBe(`Capo 2\n\n${CONFLICT_LYRICS}\nfrom the plane`);
    // Merging the same pair again doesn't add them twice.
    expect(mergeConflict(merged, editSong(b, { lyrics: 'from the plane' }, T1)).notes).toBe(merged.notes);
  });
});

describe('a clip moved to another track', () => {
  const three = () => takeToNewTrack(takeToNewTrack(addTake(addTake(base(), take('b'), T0), take('c'), T0), 'b', T0), 'c', T0);
  const where = (s: Song, id: string) => s.tracks.filter((t) => t.clips.some((c) => c.id === id)).map((t) => t.id);
  const at = (s: Song, id: string) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id);
  const move = (s: Song, id: string, to: string, by = 30) => clipsToTrack(s, [id], to, by, true, () => 'x', T1);

  it('is on that track alone, with what the other device changed on it', () => {
    const b = three();
    const id = b.tracks[0].clips[0].id;
    const louder = replaceClip(b, { ...b.tracks[0].clips[0], db: 3 }, T2);
    for (const merged of [mergeSong(b, move(b, id, b.tracks[1].id), louder), mergeSong(b, louder, move(b, id, b.tracks[1].id))]) {
      expect(where(merged, id)).toEqual([b.tracks[1].id]);
      expect(at(merged, id)).toMatchObject({ start: 30, db: 3 });
    }
  });

  it('goes where this side put it when both moved it', () => {
    const b = three();
    const id = b.tracks[0].clips[0].id;
    const merged = mergeSong(b, move(b, id, b.tracks[1].id), move(b, id, b.tracks[2].id));
    expect(where(merged, id)).toEqual([b.tracks[1].id]);
  });

  it('stays removed when it was removed here, and stays when it was only removed there', () => {
    const b = three();
    const id = b.tracks[0].clips[0].id;
    expect(where(mergeSong(b, removeClip(b, id, T2), move(b, id, b.tracks[1].id)), id)).toEqual([]);
    expect(where(mergeSong(b, move(b, id, b.tracks[1].id), removeClip(b, id, T2)), id)).toEqual([b.tracks[1].id]);
  });
});

describe('a song saved by a device that still writes `drums: true` on a made take', () => {
  const made: Take = { ...take('m'), file: 'drums/x.m4a', made: true };
  const common = () => addTake(base(), made, T0);
  const asOldDevice = (s: Song): Song => {
    const raw = JSON.parse(serializeSong(s));
    for (const t of raw.takes) if (t.made) delete t.made;
    return parseSong(JSON.stringify(raw));
  };

  it('merges with a new device\'s edit, the take staying made', () => {
    const b = parseSong(serializeSong(common()));
    const old = editSong(asOldDevice(b), { lyrics: 'from the old device' }, T1);
    const next = editSong(b, { bpm: 90 }, T2);
    const merged = mergeSong(b, old, next);
    expect(merged.lyrics).toBe('from the old device');
    expect(merged.bpm).toBe(90);
    expect(merged.takes.find((t) => t.id === 'm')?.made).toBe(true);
    expect(JSON.parse(serializeSong(merged)).takes.find((t: Take) => t.id === 'm')).toMatchObject({ made: true, drums: true });
  });

  it('merges when the other device saved before it was updated and the base is the old file', () => {
    const old = asOldDevice(common());
    const b = parseSong(serializeSong(old));
    expect(b.takes.find((t) => t.id === 'm')?.made).toBe(true);
    const merged = mergeSong(b, editSong(b, { lyrics: 'x' }, T1), editSong(parseSong(serializeSong(b)), { bpm: 70 }, T2));
    expect(merged.takes.find((t) => t.id === 'm')?.made).toBe(true);
  });
});

describe('Real room', () => {
  it('keeps rooms recorded on both devices, and a time through added on one', () => {
    const b = songInARoom();
    const phone = addPass(addRoom(b, 'v', recordedRoom('jar', 'Glass jar', 1), T1), 'v', 'jar', { file: 'rooms/jar-2.m4a', start: 0.6, db: 0 }, T1);
    const mac = addRoom(b, 'v', recordedRoom('hall', 'Hallway', 1), T2);
    const merged = mergeSong(b, mac, phone);
    expect(merged.tracks[0].rooms?.map((r) => [r.id, r.passes.length]).sort()).toEqual([['hall', 1], ['jar', 2], ['stair', 3]]);
  });

  it('keeps a track deleted on one device when a room was recorded on it on the other', () => {
    const b = songInARoom();
    const phone = addRoom(b, 'v', recordedRoom('jar', 'Glass jar', 1), T1);
    const mac = removeTrack(b, 'v', T2);
    expect(mergeSong(b, phone, mac).tracks.map((t) => t.id)).toEqual(['v']);
    expect(mergeSong(b, mac, phone).tracks.map((t) => t.id)).toEqual(['v']);
  });

  it('keeps every room when two copies of a song are put together', () => {
    const a = songInARoom();
    const merged = mergeConflict(addRoom(a, 'v', recordedRoom('jar'), T1), addRoom(a, 'v', recordedRoom('hall'), T2));
    expect(merged.tracks[0].rooms?.map((r) => r.id).sort()).toEqual(['hall', 'jar', 'stair']);
  });
});

describe('every field that merges in parts', () => {
  // Something only the earlier version has and something only the later one has, in each field marked `parts`. The
  // merge keeps both only if the field has a merge of its own and `conflictBase` empties it.
  type Pair<T> = [earlier: NonNullable<T>, later: NonNullable<T>];
  const clip = (id: string) => ({ id, takeId: 'a', start: 0, offset: 0, length: 2 });
  const line = (value: number) => ({ on: true, points: [{ at: 0, value }] });
  const plugin = (id: string): TrackPlugin => ({ id, type: 'aufx', subtype: 'abcd', manufacturer: 'Demo', name: id, maker: 'Demo', on: true });
  const beat: DrumBeat = { steps: { kick: [1, 0, 0, 0] }, swing: 0 };
  const tune = (takeId: string): TrackTune => ({ on: true, tonic: 0, scale: 'major', detailed: false, strength: 2, speed: 2, amount: 4, notes: { [takeId]: { edits: [], splits: [] } } });
  const item = { line: 'I walk the line', at: T0.toISOString() };

  const onTrack: { [K in TrackPart]-?: Pair<Track[K]> } = {
    clips: [[clip('earlier')], [clip('later')]],
    lanes: [[clip('earlier')], [clip('later')]],
    rooms: [[recordedRoom('earlier')], [recordedRoom('later')]],
    plugins: [[plugin('earlier')], [plugin('later')]],
    effects: [
      { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, amount: 0.111 } },
      { ...DEFAULT_EFFECTS, saturation: { on: true, amount: 0.222 } },
    ],
    effectLines: [{ reverb: line(0.111) }, { echo: line(0.222) }],
    notes: [{ notes: [{ id: 'earlier', pitch: 60, start: 0, length: 1, velocity: 1 }] }, { notes: [{ id: 'later', pitch: 62, start: 1, length: 1, velocity: 1 }] }],
    tab: [{ on: true, notes: [{ id: 'earlier', string: 0, fret: 3, start: 0 }] }, { on: true, notes: [{ id: 'later', string: 0, fret: 5, start: 1 }] }],
    drums: [{ beats: { earlier: beat } }, { beats: { later: beat } }],
    tune: [tune('earlier'), tune('later')],
  };

  const onSong: { [K in SongPart]-?: Pair<Song[K]> } = {
    tags: [['earlier'], ['later']],
    takes: [[take('earlier')], [take('later')]],
    tracks: [[{ ...base().tracks[0], id: 'earlier' }], [{ ...base().tracks[0], id: 'later' }]],
    sections: [[{ id: 'earlier', name: 'Verse', start: 0, end: 8 }], [{ id: 'later', name: 'Chorus', start: 8, end: 16 }]],
    recall: [[{ id: 'earlier', streak: 1, at: item.at }], [{ id: 'later', streak: 1, at: item.at }]],
    alternates: [[{ id: 'earlier', line: item.line, options: [] }], [{ id: 'later', line: item.line, options: [] }]],
    drafts: [
      [{ id: 'earlier', name: 'A', lyrics: '', createdAt: item.at, updatedAt: item.at }],
      [{ id: 'later', name: 'B', lyrics: '', createdAt: item.at, updatedAt: item.at }],
    ],
    rhymeOverrides: [[{ id: 'earlier', line: item.line, with: null }], [{ id: 'later', line: item.line, with: null }]],
    sureness: [[{ id: 'earlier', line: item.line, level: 'done' }], [{ id: 'later', line: item.line, level: 'done' }]],
    deletedTakes: [
      [{ id: 'earlier', take: take('earlier'), clips: [], deletedAt: item.at }],
      [{ id: 'later', take: take('later'), clips: [], deletedAt: item.at }],
    ],
    workOn: [[{ id: 'earlier', text: 'Bridge', addedAt: item.at }], [{ id: 'later', text: 'Outro', addedAt: item.at }]],
    wholeMix: [
      { ...DEFAULT_WHOLE_MIX, glue: { on: true, amount: 0.111 } },
      { ...DEFAULT_WHOLE_MIX, width: { on: true, amount: 0.222 } },
    ],
    mixVersions: [[{ id: 'earlier', name: 'Loud', savedAt: item.at, tracks: {} }], [{ id: 'later', name: 'Quiet', savedAt: item.at, tracks: {} }]],
  };

  const inParts = (fields: Record<string, string>) => Object.keys(fields).filter((field) => fields[field] === 'parts');
  const expectBoth = (value: unknown) => {
    expect(JSON.stringify(value)).toMatch(/earlier|0\.111/);
    expect(JSON.stringify(value)).toMatch(/later|0\.222/);
  };

  it.each(inParts(TRACK_FIELDS) as TrackPart[])("keeps both versions' %s on a track", (field) => {
    const b = base();
    const version = (which: 0 | 1, at: Date): Song => ({ ...b, tracks: b.tracks.map((t) => ({ ...t, [field]: onTrack[field][which] })), updatedAt: at.toISOString() });
    expectBoth(mergeConflict(version(0, T1), version(1, T2)).tracks[0][field]);
  });

  it.each(inParts(SONG_FIELDS) as SongPart[])("keeps both versions' %s on a song", (field) => {
    const b = base();
    const version = (which: 0 | 1, at: Date): Song => ({ ...b, [field]: onSong[field][which], updatedAt: at.toISOString() });
    expectBoth(mergeConflict(version(0, T1), version(1, T2))[field]);
  });
});
