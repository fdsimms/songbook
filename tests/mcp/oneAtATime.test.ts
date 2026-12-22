import { describe, expect, it } from 'vitest';
import { change } from '../../mcp/src/access';
import { oneAtATime } from '../../mcp/src/oneAtATime';
import { Library, MemoryFiles } from '../../src/core/library';
import { editSong, newSong } from '../../src/core/song';

const NOW = new Date(2026, 11, 22, 12);

describe('oneAtATime', () => {
  it('keeps both of two changes to one song asked for at once', async () => {
    const library = new Library(new MemoryFiles(), '/songs');
    const song = await library.saveSong(newSong('Porch Light', NOW), null);
    const writing = oneAtATime();
    await Promise.all([
      writing(() => change(library, song.id, (s) => editSong(s, { key: 'G' }, NOW))),
      writing(() => change(library, song.id, (s) => editSong(s, { status: 'done' }, NOW))),
    ]);
    expect(await library.loadSong(song.id)).toMatchObject({ key: 'G', status: 'done' });
  });

  it('runs in the order asked, and goes on after one fails', async () => {
    const writing = oneAtATime();
    const ran: number[] = [];
    const first = writing(async () => {
      await new Promise((r) => setTimeout(r, 5));
      ran.push(1);
      throw new Error('no');
    });
    const second = writing(async () => ran.push(2));
    await expect(first).rejects.toThrow('no');
    await second;
    expect(ran).toEqual([1, 2]);
  });
});
