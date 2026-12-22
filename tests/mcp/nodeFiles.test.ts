/// <reference types="node" />
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NodeFiles, StillDownloading } from '../../mcp/src/nodeFiles';
import { Library } from '../../src/core/library';
import { newSong } from '../../src/core/song';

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
