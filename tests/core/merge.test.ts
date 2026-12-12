import { describe, expect, it } from 'vitest';
import { Library, MemoryFiles } from '../../src/core/library';
import { CONFLICT_LYRICS, mergeConflict, mergeSong, rebaseOnSave } from '../../src/core/merge';
import { addClip, addTake, editSong, editTake, newSong, takeToNewTrack } from '../../src/core/song';
import { deleteTake, restoreTake } from '../../src/core/trash';
import type { Song, Take } from '../../src/core/types';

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

  it('keeps clips added to the same track on both, and marks on the same take', () => {
    const b = addTake(base(), take('b'), T0);
    const trackId = b.tracks[0].id;
    const phone = addClip(b, trackId, { id: 'c-phone', takeId: 'b', start: 4, offset: 0, length: 2 }, T1);
    const mac = addClip(b, trackId, { id: 'c-mac', takeId: 'b', start: 8, offset: 0, length: 2 }, T2);
    const ids = mergeConflict(phone, mac).tracks[0].clips.map((c) => c.id);
    expect(ids).toContain('c-phone');
    expect(ids).toContain('c-mac');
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
