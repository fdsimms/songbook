import { describe, expect, it } from 'vitest';
import { Library, MemoryFiles } from '../../src/core/library';
import { MOST_VERSIONS, dueVersion, keepBeforeRestore, versionDay, lineChanges, lyricsVersionFile, parseVersion, restoreLyrics, serializeVersion, thinVersions, type LyricsVersion } from '../../src/core/lyricsHistory';
import { mergeSong } from '../../src/core/merge';
import { editSong, newSong } from '../../src/core/song';
import { EMPTY_HISTORY, recordEdit, undo } from '../../src/core/history';

const NOW = new Date(2026, 11, 15, 12);
const version = (id: string, lyrics = id): LyricsVersion => ({ id, keptAt: `${id}T09:00:00`, asOf: `${id}T08:00:00`, lyrics });
const before = { lyrics: 'First words', updatedAt: '2026-12-14T20:00:00' };

describe('when a copy of the lyrics is kept', () => {
  it('keeps the lyrics as they were before the first change of a day', () => {
    expect(dueVersion([], before, { lyrics: 'New words' }, NOW)).toEqual({ id: '2026-12-15', keptAt: NOW.toISOString(), asOf: before.updatedAt, lyrics: 'First words' });
  });

  it('keeps none when the lyrics did not change, were blank, or a copy was taken today', () => {
    expect(dueVersion([], before, { lyrics: 'First words' }, NOW)).toBeNull();
    expect(dueVersion([], { ...before, lyrics: '  \n' }, { lyrics: 'x' }, NOW)).toBeNull();
    expect(dueVersion([version('2026-12-15')], before, { lyrics: 'New words' }, NOW)).toBeNull();
  });

  it('keeps none when the newest copy is already these words, as after a restore', () => {
    expect(dueVersion([version('2026-12-10', 'First words')], before, { lyrics: 'New words' }, NOW)).toBeNull();
  });

  it('counts the day in the phone\'s own time, not UTC', () => {
    expect(dueVersion([], before, { lyrics: 'x' }, new Date(2026, 11, 15, 0, 30))?.id).toBe('2026-12-15');
    expect(dueVersion([], before, { lyrics: 'x' }, new Date(2026, 11, 15, 23, 30))?.id).toBe('2026-12-15');
  });
});

describe('thinning', () => {
  it('keeps everything up to the cap, newest first', () => {
    const list = [version('2026-12-01'), version('2026-12-10')];
    expect(thinVersions(list, NOW).map((v) => v.id)).toEqual(['2026-12-10', '2026-12-01']);
  });

  it('thins copies older than 60 days to one a month past the cap, then drops the oldest', () => {
    const old = [] as LyricsVersion[];
    for (let d = 1; d <= 28; d++) old.push(version(`2026-03-${String(d).padStart(2, '0')}`));
    for (let d = 1; d <= 28; d++) old.push(version(`2026-02-${String(d).padStart(2, '0')}`));
    const recent = Array.from({ length: 20 }, (_, i) => version(`2026-12-${String(i + 1).padStart(2, '0')}`));
    const out = thinVersions([...old, ...recent], NOW);
    expect(out.filter((v) => v.id.startsWith('2026-12'))).toHaveLength(20);
    expect(out.filter((v) => v.id.startsWith('2026-03'))).toHaveLength(1);
    expect(out.filter((v) => v.id.startsWith('2026-03'))[0].id).toBe('2026-03-28');
    expect(thinVersions([], NOW)).toEqual([]);
  });

  it('never keeps more than the cap', () => {
    const many = Array.from({ length: 200 }, (_, i) => version(`2026-12-${String((i % 28) + 1).padStart(2, '0')}`.replace('2026-12', `20${10 + Math.floor(i / 28)}-12`)));
    expect(thinVersions(many, NOW).length).toBeLessThanOrEqual(MOST_VERSIONS);
  });
});

describe('restoring', () => {
  it('puts the old lyrics in as an ordinary edit that Undo takes back', () => {
    const song = editSong(newSong('A', NOW), { lyrics: 'Now words' }, NOW);
    const restored = restoreLyrics(song, version('2026-12-01', 'Old words'), NOW);
    expect(restored.lyrics).toBe('Old words');
    const h = recordEdit(EMPTY_HISTORY, song, restored, 0);
    expect(undo(h, restored, NOW)!.song.lyrics).toBe('Now words');
  });

  it('does not touch a song that already has those words', () => {
    const song = editSong(newSong('A', NOW), { lyrics: 'Same' }, NOW);
    expect(restoreLyrics(song, version('2026-12-01', 'Same'), NOW)).toBe(song);
  });

  it('merges with a change from the other device like any lyrics edit', () => {
    const base = editSong(newSong('A', NOW), { lyrics: 'Now words' }, NOW);
    const ours = restoreLyrics(base, version('2026-12-01', 'Old words'), NOW);
    const theirs = editSong(base, { notes: 'a note' }, NOW);
    expect(mergeSong(base, ours, theirs)).toMatchObject({ lyrics: 'Old words', notes: 'a note' });
  });
});

describe('keeping the lyrics before a restore', () => {
  const now = { lyrics: 'Now words', updatedAt: '2026-12-15T10:00:00' };

  it('keeps them as the day\'s copy, or as a second one with the time when the day has its copy', () => {
    expect(keepBeforeRestore([], now, NOW)?.id).toBe('2026-12-15');
    const second = keepBeforeRestore([version('2026-12-15', 'Older')], now, new Date(2026, 11, 15, 14, 30, 5));
    expect(second).toMatchObject({ id: '2026-12-15-143005', lyrics: 'Now words', asOf: now.updatedAt });
    expect(versionDay(second!)).toBe('2026-12-15');
  });

  it('keeps nothing blank, or what the newest copy already holds', () => {
    expect(keepBeforeRestore([], { ...now, lyrics: ' ' }, NOW)).toBeNull();
    expect(keepBeforeRestore([version('2026-12-14', 'Now words')], now, NOW)).toBeNull();
  });

  it('is read back from its file, and counts as the day\'s copy for the automatic one', () => {
    const copy = keepBeforeRestore([version('2026-12-15', 'Older')], now, new Date(2026, 11, 15, 14, 30, 5))!;
    expect(parseVersion(serializeVersion(copy))).toEqual(copy);
    expect(dueVersion([copy], { lyrics: 'a', updatedAt: '' }, { lyrics: 'b' }, NOW)).toBeNull();
  });

  it('survives a restart: the library still has the lyrics a restore replaced', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const s0 = await lib.saveSong(editSong(newSong('A', NOW), { lyrics: 'First words' }, NOW), null);
    const s1 = await lib.saveSong(editSong(s0, { lyrics: 'Second words' }, NOW), s0);
    const kept = await lib.keepBeforeRestore(s1);
    expect(kept.map((v) => v.lyrics).sort()).toEqual(['First words', 'Second words']);
    expect((await new Library(files, '/songs').lyricsVersions(s1.id)).map((v) => v.lyrics).sort()).toEqual(['First words', 'Second words']);
    expect((await lib.keepBeforeRestore(s1)).length).toBe(2);
  });
});

describe('files', () => {
  it('reads back what it wrote, and refuses what is not a copy', () => {
    const v = version('2026-12-01', 'Words\n[G]more');
    expect(parseVersion(serializeVersion(v))).toEqual(v);
    expect(parseVersion('{oops')).toBeNull();
    expect(parseVersion('{"id":"x","lyrics":"a"}')).toBeNull();
    expect(lyricsVersionFile('2026-12-01')).toBe('lyrics/2026-12-01.json');
  });

  it('is kept by saving a song, once a day, and read back newest first', async () => {
    const lib = new Library(new MemoryFiles(), '/songs');
    const s0 = await lib.saveSong(editSong(newSong('A', NOW), { lyrics: 'First words' }, NOW), null);
    expect(await lib.lyricsVersions(s0.id)).toEqual([]);
    const s1 = await lib.saveSong(editSong(s0, { lyrics: 'Second words' }, NOW), s0);
    const s2 = await lib.saveSong(editSong(s1, { lyrics: 'Third words' }, NOW), s1);
    const kept = await lib.lyricsVersions(s2.id);
    expect(kept).toHaveLength(1);
    expect(kept[0].lyrics).toBe('First words');
    // A save that does not change the lyrics keeps nothing new.
    await lib.saveSong(editSong(s2, { notes: 'n' }, NOW), s2);
    expect(await lib.lyricsVersions(s2.id)).toHaveLength(1);
  });
});

describe('what changed since a copy', () => {
  it('counts the lines restoring would take out and bring back', () => {
    expect(lineChanges({ lyrics: 'a\nb\nc' }, 'a\nc\nd\ne')).toEqual({ removed: 2, added: 1 });
    expect(lineChanges({ lyrics: 'a' }, 'a')).toEqual({ removed: 0, added: 0 });
  });
});
