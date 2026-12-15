import { describe, expect, it } from 'vitest';
import { Library, MemoryFiles, join } from '../../src/core/library';
import { mergeSong } from '../../src/core/merge';
import { addTake, newSong, parseSong, removeTrack, serializeSong, takeToNewTrack } from '../../src/core/song';
import { daysLeft, deleteTake, deleteTakes, expiredTakes, forgetDeleted, restoreTake, trashedFile } from '../../src/core/trash';
import type { Song, Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);

function take(id: string): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration: 8, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

function song(): Song {
  return takeToNewTrack(addTake(addTake(newSong('A', NOW), take('a'), NOW), take('b'), NOW), 'a', NOW);
}

describe('deleteTakes', () => {
  it('sends each take to Recently Deleted with its clips, and each can be put back', () => {
    const s = song();
    const deleted = deleteTakes(s, ['a', 'b'], LATER);
    expect(deleted.takes).toEqual([]);
    expect(deleted.tracks[0].clips).toEqual([]);
    expect(deleted.deletedTakes!.map((d) => d.id).sort()).toEqual(['a', 'b']);
    expect(restoreTake(deleted, 'a', LATER).tracks[0].clips).toEqual(s.tracks[0].clips);
  });
  it('leaves the song alone for no takes or unknown ones', () => {
    const s = song();
    expect(deleteTakes(s, [], LATER)).toBe(s);
    expect(deleteTakes(s, ['nope'], LATER)).toBe(s);
  });
});

describe('deleteTake and restoreTake', () => {
  it('takes the take and its clips out, and puts both back', () => {
    const s = song();
    const deleted = deleteTake(s, 'a', LATER);
    expect(deleted.takes.map((t) => t.id)).toEqual(['b']);
    expect(deleted.tracks[0].clips).toEqual([]);
    expect(deleted.deletedTakes).toHaveLength(1);
    expect(deleted.deletedTakes![0]).toMatchObject({ id: 'a', deletedAt: LATER.toISOString() });
    const back = restoreTake(deleted, 'a', LATER);
    expect(back.takes.map((t) => t.id)).toEqual(['b', 'a']);
    expect(back.tracks[0].clips).toEqual(s.tracks[0].clips);
    expect(back.deletedTakes).toBeUndefined();
  });

  it('puts a clip whose track is gone on a new track with that name', () => {
    const s = song();
    const trackName = s.tracks[0].name;
    const deleted = removeTrack(deleteTake(s, 'a', LATER), s.tracks[0].id, LATER);
    const back = restoreTake(deleted, 'a', LATER);
    expect(back.tracks).toHaveLength(1);
    expect(back.tracks[0].name).toBe(trackName);
    expect(back.tracks[0].id).not.toBe(s.tracks[0].id);
    expect(back.tracks[0].clips).toEqual(s.tracks[0].clips);
  });

  it('does nothing for a take that is not there', () => {
    const s = song();
    expect(deleteTake(s, 'nope', LATER)).toBe(s);
    expect(restoreTake(s, 'nope', LATER)).toBe(s);
  });

  it('reads back from the file, and drops an entry whose take is back in the list', () => {
    const deleted = deleteTake(song(), 'a', LATER);
    expect(parseSong(serializeSong(deleted))).toEqual(deleted);
    const both = { ...deleted, takes: [...deleted.takes, take('a')] };
    expect(parseSong(serializeSong(both)).deletedTakes).toBeUndefined();
  });

  it('merges takes deleted on two devices, and a put-back wins over a delete', () => {
    const b = song();
    const ours = deleteTake(b, 'a', LATER);
    const theirs = deleteTake(b, 'b', LATER);
    const merged = mergeSong(b, ours, theirs);
    expect(merged.takes).toEqual([]);
    expect(merged.deletedTakes!.map((d) => d.id).sort()).toEqual(['a', 'b']);
    const restored = restoreTake(ours, 'a', LATER);
    expect(mergeSong(ours, restored, ours).deletedTakes).toBeUndefined();
  });
});

describe('expiry', () => {
  it('keeps a deleted take for 30 days', () => {
    const deleted = deleteTake(song(), 'a', NOW);
    expect(daysLeft(deleted.deletedTakes![0].deletedAt, NOW)).toBe(30);
    expect(expiredTakes(deleted, new Date(2027, 0, 9, 12))).toEqual([]);
    expect(expiredTakes(deleted, new Date(2027, 0, 11, 12)).map((d) => d.id)).toEqual(['a']);
    expect(daysLeft(deleted.deletedTakes![0].deletedAt, new Date(2027, 1, 1))).toBe(0);
    expect(forgetDeleted(deleted, ['a'], LATER).deletedTakes).toBeUndefined();
  });
});

describe('the files', () => {
  it('moves a deleted take out of audio, so it is not a stray, and back', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const s = await lib.saveSong(song(), null);
    await files.writeText(join(lib.folder(s.id), 'audio/a.m4a'), 'sound');
    const deleted = deleteTake(s, 'a', LATER);
    await lib.trashFile(s.id, 'audio/a.m4a');
    expect(await files.exists(lib.path(s.id, trashedFile('audio/a.m4a')))).toBe(true);
    expect(await lib.strayRecordings(deleted)).toEqual([]);
    await lib.untrashFile(s.id, 'audio/a.m4a');
    expect(await files.readText(lib.path(s.id, 'audio/a.m4a'))).toBe('sound');
    // Still a take in the song as saved: the file stays.
    await lib.removeTrashed(s.id, 'audio/a.m4a');
    expect(await files.exists(lib.path(s.id, 'audio/a.m4a'))).toBe(true);
    // Once the song as saved has it deleted, it goes, from audio or from deleted.
    await lib.saveSong(deleted, s);
    await lib.removeTrashed(s.id, 'audio/a.m4a');
    expect(await files.exists(lib.path(s.id, 'audio/a.m4a'))).toBe(false);
  });

  it("keeps the file of a take the other device put back while this one was emptying it", async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const s = await lib.saveSong(song(), null);
    await files.writeText(join(lib.folder(s.id), 'audio/a.m4a'), 'sound');
    const deleted = await lib.saveSong(deleteTake(s, 'a', LATER), s);
    await lib.trashFile(s.id, 'audio/a.m4a');
    // The other device: Put back, saved. This device still holds `deleted`, past its 30 days.
    await lib.untrashFile(s.id, 'audio/a.m4a');
    await lib.saveSong(restoreTake(deleted, 'a', LATER), deleted);
    await lib.removeTrashed(s.id, 'audio/a.m4a');
    expect(await files.readText(lib.path(s.id, 'audio/a.m4a'))).toBe('sound');
  });

  it('does not offer a deleted take whose file never moved as a stray', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const s = await lib.saveSong(song(), null);
    await files.writeText(join(lib.folder(s.id), 'audio/a.m4a'), 'sound');
    expect(await lib.strayRecordings(deleteTake(s, 'a', LATER))).toEqual([]);
  });
});
