import { describe, expect, it } from 'vitest';
import { Library, MemoryFiles } from '../../src/core/library';
import { MOST_VERSIONS } from '../../src/core/lyricsHistory';
import { mergeSongInto } from '../../src/core/mergeSongs';
import { newSavedLyrics, parseSaved, savedLyricsFile, serializeSaved } from '../../src/core/savedLyrics';
import { editSong, newSong } from '../../src/core/song';

const NOW = new Date(2026, 11, 16, 12);
const LATER = new Date(2026, 11, 16, 13);

describe('saved lyrics', () => {
  it('takes the name given, or the day when none is', () => {
    expect(newSavedLyrics('  Before   verse 2 ', 'words', NOW)).toMatchObject({ name: 'Before verse 2', lyrics: 'words', savedAt: NOW.toISOString() });
    expect(newSavedLyrics('', 'words', NOW).name).toBe('Saved Dec 16');
  });

  it('reads back what it wrote, and refuses what is not one', () => {
    const v = newSavedLyrics('Name', 'Words\n[G]more', NOW);
    expect(parseSaved(serializeSaved(v))).toEqual(v);
    expect(parseSaved('{oops')).toBeNull();
    expect(parseSaved('{"id":"../x","lyrics":"a"}')).toBeNull();
    expect(savedLyricsFile('abc')).toBe('lyrics/saved/abc.json');
  });

  it('is kept until deleted, never thinned with the copies kept each day, newest first', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    let s = await lib.saveSong(editSong(newSong('A', NOW), { lyrics: 'First' }, NOW), null);
    const first = newSavedLyrics('First', 'First', NOW);
    const second = newSavedLyrics('Second', 'Second', LATER);
    await lib.saveLyrics(s.id, first);
    await lib.saveLyrics(s.id, second);
    // More day copies than the cap: thinning removes some, and none of the saved ones.
    for (let i = 0; i < MOST_VERSIONS + 5; i++) {
      s = editSong(s, { lyrics: `Words ${i}` }, NOW);
      await lib.keepBeforeRestore(s);
    }
    expect((await lib.savedLyrics(s.id)).map((v) => v.name)).toEqual(['Second', 'First']);
    expect((await lib.lyricsVersions(s.id)).every((v) => !['First', 'Second'].includes(v.id))).toBe(true);
    await lib.deleteSavedLyrics(s.id, first.id);
    expect((await new Library(files, '/songs').savedLyrics(s.id)).map((v) => v.name)).toEqual(['Second']);
  });

  it('comes along when the song is merged into another', async () => {
    const lib = new Library(new MemoryFiles(), '/songs');
    const from = await lib.saveSong(editSong(newSong('Words', NOW), { lyrics: 'The words' }, NOW), null);
    const into = await lib.saveSong(newSong('Music', NOW), null);
    await lib.saveLyrics(from.id, newSavedLyrics('Kept', 'Earlier words', NOW));
    await mergeSongInto(lib, from.id, into.id, LATER);
    expect((await lib.savedLyrics(into.id)).map((v) => v.lyrics)).toEqual(['Earlier words']);
  });
});
