/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NodeFiles, StillDownloading } from '../../mcp/src/nodeFiles';
import { TOOLS } from '../../mcp/src/tools';
import { Library } from '../../src/core/library';
import { addTake, addTrack, newSong, newTrack } from '../../src/core/song';
import { OutsideFolderError } from '../../src/core/storedNames';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tinpan-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const files = new NodeFiles();

describe('NodeFiles', () => {
  it('reads, writes and lists, leaving no temporary file behind', async () => {
    await files.makeDir(join(dir, 'a'));
    await files.writeText(join(dir, 'a', 'x.json'), '{}');
    expect(await files.readText(join(dir, 'a', 'x.json'))).toBe('{}');
    expect(readdirSync(join(dir, 'a'))).toEqual(['x.json']);
    expect(await files.list(join(dir, 'a'))).toEqual(['x.json']);
    expect(await files.list(join(dir, 'none'))).toEqual([]);
    expect(await files.readText(join(dir, 'none.json'))).toBeNull();
  });

  it('leaves one whole file when two writes of it run at once', async () => {
    const path = join(dir, 'song.json');
    const texts = Array.from({ length: 8 }, (_, i) => String(i).repeat(20_000 * (i + 1)));
    for (let round = 0; round < 5; round++) {
      await Promise.all(texts.map((t) => files.writeText(path, t)));
      expect(texts.includes(readFileSync(path, 'utf8'))).toBe(true);
    }
    expect(readdirSync(dir)).toEqual(['song.json']);
  });

  it('refuses to move onto a file that is there', async () => {
    writeFileSync(join(dir, 'a'), '1');
    writeFileSync(join(dir, 'b'), '2');
    await expect(files.move(join(dir, 'a'), join(dir, 'b'))).rejects.toThrow('already exists');
    expect(readFileSync(join(dir, 'b'), 'utf8')).toBe('2');
  });

  it('reads an iCloud placeholder as still downloading, not as missing', async () => {
    writeFileSync(join(dir, '.song.json.icloud'), '');
    expect(await files.list(dir)).toEqual(['song.json']);
    await expect(files.readText(join(dir, 'song.json'))).rejects.toBeInstanceOf(StillDownloading);
  });

  it('says a file to copy is still downloading, or missing, by its name', async () => {
    writeFileSync(join(dir, '.take.m4a.icloud'), '');
    await expect(files.copy(join(dir, 'take.m4a'), join(dir, 'b', 'take.m4a'))).rejects.toBeInstanceOf(StillDownloading);
    await expect(files.copy(join(dir, 'gone.m4a'), join(dir, 'b', 'gone.m4a'))).rejects.toThrow("gone.m4a isn't in the folder");
  });

  it('never saves over a song that has not downloaded yet', async () => {
    const lib = new Library(files, dir);
    const song = await lib.saveSong(newSong('One', new Date(2026, 11, 11, 12)), null);
    rmSync(join(dir, song.id, 'song.json'));
    writeFileSync(join(dir, song.id, '.song.json.icloud'), '');
    await expect(lib.saveSong({ ...song, title: 'Two' }, song)).rejects.toBeInstanceOf(StillDownloading);
    const { unreadable } = await lib.listSongs();
    expect(unreadable).toBe(1);
  });

  it('lists a song folder that exists only as a placeholder as unreadable', async () => {
    mkdirSync(join(dir, 'abc123'));
    writeFileSync(join(dir, 'abc123', '.song.json.icloud'), '');
    expect((await new Library(files, dir).listSongs()).unreadable).toBe(1);
  });
});

describe('a song file naming something outside its folder', () => {
  it('is left where it is by every tool given it, and so is what it names', async () => {
    const root = join(dir, 'songs');
    mkdirSync(join(dir, 'outside'));
    writeFileSync(join(dir, 'outside', 'x.m4a'), 'kept');
    mkdirSync(join(root, 'odd'), { recursive: true });
    mkdirSync(join(root, 'odd2'), { recursive: true });
    const now = new Date(2026, 11, 11, 12);
    const take = { id: 't1', file: '../../outside/x.m4a', name: 'Take 1', duration: 3, recordedAt: now.toISOString(), starred: false, note: '' };
    const track = { ...newTrack('Voice', now), id: 'tr1', clips: [{ id: 'c1', takeId: 't1', start: 0, offset: 0, length: 3 }] };
    const song = addTrack(addTake(newSong('One', now), take, now), track, now);
    writeFileSync(join(root, 'odd', 'song.json'), JSON.stringify({ ...newSong('One', now), id: '../outside' }));
    writeFileSync(join(root, 'odd2', 'song.json'), JSON.stringify({ ...song, id: 'odd2' }));
    const read: string[] = [];
    const ctx = { library: new Library(files, root), now, decode: async (path: string) => (read.push(path), new Float32Array(8)) };
    const run = (name: string, args: Record<string, unknown>) => TOOLS.find((t) => t.name === name)!.run(ctx, args);
    for (const id of ['odd', 'odd2']) for (const name of ['get_song', 'trash_song', 'duplicate_song', 'get_levels']) await expect(run(name, { id }), `${name} ${id}`).rejects.toThrow(OutsideFolderError);
    expect(await run('list_songs', {})).toMatchObject({ songs: [], unreadable: 2 });
    expect(read).toEqual([]);
    expect(readFileSync(join(dir, 'outside', 'x.m4a'), 'utf8')).toBe('kept');
    expect(readdirSync(root).sort()).toEqual(['odd', 'odd2']);
    expect(existsSync(join(root, 'odd', 'song.json'))).toBe(true);
  });
});
