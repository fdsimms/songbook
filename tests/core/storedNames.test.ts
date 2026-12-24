import { describe, expect, it } from 'vitest';
import { addToAlbum, coverFile, newAlbum, parseAlbum } from '../../src/core/album';
import { cleanedFile } from '../../src/core/clean';
import { parseKit } from '../../src/core/drumKits';
import { sampleFile } from '../../src/core/drumSamples';
import { drumFile, drumTakeId, hash } from '../../src/core/drums';
import { unreadSongText } from '../../src/core/failure';
import { newId } from '../../src/core/id';
import { Library, MemoryFiles, join } from '../../src/core/library';
import { noteTakeId } from '../../src/core/noteSound';
import { parsePluginPreset } from '../../src/core/pluginPresets';
import { pluginStateFile } from '../../src/core/plugins';
import { recoveredFile } from '../../src/core/recovery';
import { SAMPLE_SONG_ID } from '../../src/core/sampleSong';
import { parseSavedSound } from '../../src/core/savedSounds';
import { newScrap, parseScrap, scrapAudioFile } from '../../src/core/scraps';
import { newSetlist, parseSetlist } from '../../src/core/setlist';
import { addTake, editSong, newSong, parseSong, serializeSong, takeFile } from '../../src/core/song';
import { OutsideFolderError, isInnerPath, isPlainName, isStoredId } from '../../src/core/storedNames';
import { trashedFile } from '../../src/core/trash';
import { tunedFile } from '../../src/core/tune';
import type { Song, Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);
const ROOT = '/icloud/Documents';
const OUTSIDE = ['../../outside', '..', '.', '/etc/x', 'a/../../x', 'a//b', 'audio/', ''];

const take = (file: string, id = 'take1'): Take => ({ id, file, name: 'Take 1', duration: 3, recordedAt: NOW.toISOString(), starred: false, note: '' });

/** A song file as text, with what's passed written over its fields. */
const songText = (song: Song, over: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(serializeSong(song)), ...over });

function setup() {
  const files = new MemoryFiles();
  return { files, lib: new Library(files, ROOT) };
}

describe('what the app has written', () => {
  it('passes for every id it makes', () => {
    const ids = [...Array.from({ length: 500 }, (_, i) => newId(new Date(2026, 0, 1 + i))), SAMPLE_SONG_ID, 'demo', drumTakeId(`${hash('a', 1)}${hash('b', 2)}`), noteTakeId(`n${hash('a', 1)}`)];
    expect(ids.filter((id) => !isStoredId(id))).toEqual([]);
  });

  it('passes for every file it names', () => {
    const id = newId(NOW);
    const made = [takeFile(id), takeFile(id, 'caf'), recoveredFile(id, 'm4a'), recoveredFile(id, 'caf', [0, 1]), drumFile('k1', 'm4a'), tunedFile('k1', 'caf'), cleanedFile('k1', 'm4a'), pluginStateFile(id, NOW), sampleFile(id, 'wav'), trashedFile(takeFile(id)), scrapAudioFile(id, 'm4a'), coverFile(id, NOW, 'jpg')];
    expect(made.filter((file) => !isInnerPath(file))).toEqual([]);
  });

  it('passes for a recording put in the folder by hand, under any name it came with', async () => {
    const { files, lib } = setup();
    const names = ['Voice memo 3 (1).m4a', 'Wait... what.m4a', 'Été, à Paris.wav', 'demo..mp3', 'back\\slash.m4a', '100% #1 & more.flac', '歌.m4a'];
    const song = await lib.saveSong(newSong('Porch Light', NOW), null);
    for (const name of names) await files.writeText(lib.path(song.id, `audio/${name}`), '');
    const strays = await lib.strayRecordings(song);
    expect(strays).toHaveLength(names.length);
    const listed = strays.reduce((s, file, i) => addTake(s, take(file, `t${i}`), LATER), song);
    await lib.saveSong(listed, song);
    expect((await lib.loadSong(song.id))!.takes.map((t) => t.file)).toEqual(expect.arrayContaining(names.map((n) => `audio/${n}`)));
  });

  it('keeps a scrap that is a recording dropped into Scraps by hand, by its file name', async () => {
    const { files, lib } = setup();
    for (const name of ['Humming (kitchen).m4a', 'No... wait.m4a']) await files.writeText(join(ROOT, 'Scraps', name), '');
    const { found } = await lib.listScraps();
    for (const scrap of found) await lib.saveScrap(scrap, null);
    const again = await lib.listScraps();
    expect(again.unreadable).toBe(0);
    expect(again.scraps.map((s) => s.id).sort()).toEqual(['Humming (kitchen)', 'No... wait']);
  });

  it('reads a take that says no file, or a blank one, as its own', () => {
    const song = newSong('Porch Light', NOW);
    const { file: _file, ...bare } = take('');
    expect(parseSong(songText(song, { takes: [bare, take('', 'take2')] })).takes.map((t) => t.file)).toEqual(['audio/take1.m4a', 'audio/take2.m4a']);
  });
});

describe('a file naming something outside its folder', () => {
  it('is not a name or an inner path', () => {
    expect(OUTSIDE.filter((p) => isInnerPath(p))).toEqual([]);
    expect(OUTSIDE.filter((p) => isPlainName(p))).toEqual([]);
    expect([...OUTSIDE, 'a b', 'a.b', 'é'].filter((p) => isStoredId(p))).toEqual([]);
  });

  it('is refused as it is read: a song', () => {
    const song = newSong('Porch Light', NOW);
    for (const id of ['../../outside', 'a/b', 'a b']) expect(() => parseSong(songText(song, { id })), id).toThrow(OutsideFolderError);
    for (const file of OUTSIDE.filter((f) => f !== '')) {
      expect(() => parseSong(songText(song, { takes: [take(file)] })), file).toThrow(OutsideFolderError);
      expect(() => parseSong(songText(song, { deletedTakes: [{ id: 'take1', take: take(file), clips: [], deletedAt: NOW.toISOString() }] })), file).toThrow(OutsideFolderError);
    }
    // A take that says no file is looked for under its id, so the id is checked as one.
    expect(() => parseSong(songText(song, { takes: [{ id: '../../x' }] }))).toThrow(OutsideFolderError);
  });

  it('is refused as it is read: a scrap, a setlist, an album, a saved sound, a kit and a preset', () => {
    const scrap = newScrap('la la', [], NOW, { file: 'x.m4a', duration: 1 });
    expect(() => parseScrap(JSON.stringify({ ...scrap, id: '../x' }))).toThrow(OutsideFolderError);
    expect(() => parseScrap(JSON.stringify({ ...scrap, audio: '../x.m4a' }))).toThrow(OutsideFolderError);
    expect(() => parseSetlist(JSON.stringify({ ...newSetlist('Friday', NOW), id: '../x' }))).toThrow(OutsideFolderError);
    expect(() => parseAlbum(JSON.stringify({ ...newAlbum(NOW), id: '../x' }))).toThrow(OutsideFolderError);
    expect(() => parseSavedSound(JSON.stringify({ id: '../x', name: 'Mine' }))).toThrow(OutsideFolderError);
    expect(() => parseKit(JSON.stringify({ id: '../x', name: 'Mine', sounds: [] }))).toThrow(OutsideFolderError);
    expect(() => parsePluginPreset(JSON.stringify({ id: '../x', name: 'Mine', type: 'aufx', subtype: 'abcd', manufacturer: 'efgh' }))).toThrow(OutsideFolderError);
  });

  it('counts as a song that could not be read, with nothing moved or written', async () => {
    const { files, lib } = setup();
    const song = await lib.saveSong(newSong('Porch Light', NOW), null);
    await files.writeText(join(ROOT, 'odd', 'song.json'), songText(song, { id: '../../outside' }));
    await files.writeText(join(ROOT, 'odd2', 'song.json'), songText(song, { id: 'odd2', takes: [take('../../../x.m4a')] }));
    // The app's own folder, by any case: a Mac takes the two for one.
    await files.writeText(join(ROOT, 'odd3', 'song.json'), songText(song, { id: 'scraps' }));
    const before = new Map(files.data);
    const { songs, unreadable } = await lib.listSongs();
    expect(songs.map((s) => s.id)).toEqual([song.id]);
    expect(unreadable).toBe(3);
    expect(files.data).toEqual(before);
    const e = await lib.loadSong('odd').catch((x: unknown) => x);
    expect(unreadSongText(e)).toContain('damaged');
  });

  it('is never saved over: a song changed that way since it was opened', async () => {
    const { files, lib } = setup();
    const base = await lib.saveSong(newSong('Porch Light', NOW), null);
    const path = lib.path(base.id, 'song.json');
    const refused = songText(base, { takes: [take('../../../x.m4a')] });
    await files.writeText(path, refused);
    await expect(lib.saveSong(editSong(base, { notes: 'mine' }, LATER), base)).rejects.toThrow(OutsideFolderError);
    expect(files.data.get(path)).toBe(refused);
    // A damaged one still is: ours is the better copy.
    await files.writeText(path, '{oops');
    await lib.saveSong(editSong(base, { notes: 'mine' }, LATER), base);
    expect((await lib.loadSong(base.id))!.notes).toBe('mine');
  });

  it('is never marked dealt with as a version iCloud kept aside', async () => {
    const { files, lib } = setup();
    const base = await lib.saveSong(newSong('Porch Light', NOW), null);
    const path = lib.path(base.id, 'song.json');
    const before = files.data.get(path);
    files.conflictData.set(path, [songText(base, { takes: [take('../../../x.m4a')] })]);
    expect(await lib.loadSong(base.id)).toEqual(base);
    expect(files.conflictData.get(path)).toHaveLength(1);
    expect(files.data.get(path)).toBe(before);
  });

  it('is never saved over: a scrap, a setlist, an album, a saved sound, a kit and a preset', async () => {
    const { files, lib } = setup();
    const refuses = async (path: string, value: object, save: () => Promise<unknown>) => {
      const refused = JSON.stringify({ ...value, id: '../x' });
      await files.writeText(path, refused);
      await expect(save()).rejects.toThrow(OutsideFolderError);
      expect(files.data.get(path)).toBe(refused);
    };
    const scrap = await lib.saveScrap(newScrap('la la', [], NOW), null);
    await refuses(lib.scrapPath(`${scrap.id}.json`), scrap, () => lib.saveScrap({ ...scrap, text: 'la' }, scrap));
    expect(await lib.listScraps()).toMatchObject({ scraps: [], unreadable: 1 });
    const setlist = await lib.saveSetlist(newSetlist('Friday', NOW), null);
    await refuses(join(ROOT, 'Setlists', `${setlist.id}.json`), setlist, () => lib.saveSetlist({ ...setlist, name: 'Saturday' }, setlist));
    const album = await lib.saveAlbum(newAlbum(NOW), null);
    await refuses(join(ROOT, 'Albums', `${album.id}.json`), album, () => lib.saveAlbum(addToAlbum(album, 's1', LATER), album));
    const sound = parseSavedSound(JSON.stringify({ id: 'mine', name: 'Mine' }))!;
    await refuses(join(ROOT, 'Sounds', 'mine.json'), sound, () => lib.renameSound({ ...sound, name: 'Yours' }));
    const kit = parseKit(JSON.stringify({ id: 'mine', name: 'Mine', sounds: [] }))!;
    await refuses(join(ROOT, 'Kits', 'mine.json'), kit, () => lib.renameKit({ ...kit, name: 'Yours' }));
    const preset = parsePluginPreset(JSON.stringify({ id: 'mine', name: 'Mine', type: 'aufx', subtype: 'abcd', manufacturer: 'efgh' }))!;
    await refuses(join(ROOT, 'Plugin presets', 'mine.json'), preset, () => lib.renamePluginPreset({ ...preset, name: 'Yours' }));
  });

  it('is left in Recently Deleted, listed as one that could not be read', async () => {
    const { files, lib } = setup();
    const song = newSong('Porch Light', NOW);
    await files.writeText(join(ROOT, 'Recently Deleted', 'odd', 'song.json'), songText(song, { id: '../../outside' }));
    const before = new Map(files.data);
    expect(await lib.deletedSongs()).toEqual({ songs: [], unreadable: ['odd'] });
    await expect(lib.restoreSong('odd')).rejects.toThrow(OutsideFolderError);
    expect(files.data).toEqual(before);
  });
});

describe('a list with files that could not be read', () => {
  // One damaged, one naming something outside its folder, one that's JSON and not what the folder holds, and one iCloud hasn't brought down.
  const BAD = { damaged: '{oops', outside: JSON.stringify({ id: '../x', name: 'Mine', sounds: [], type: 'aufx', subtype: 'abcd', manufacturer: 'efgh' }), other: '{}' };

  it('counts them, beside the ones it can read', async () => {
    const { files, lib } = setup();
    const setlist = await lib.saveSetlist(newSetlist('Friday', NOW), null);
    const album = await lib.saveAlbum(newAlbum(NOW), null);
    const sound = parseSavedSound(JSON.stringify({ id: 'mine', name: 'Mine' }))!;
    await lib.saveSound(sound, 's1', []);
    const kit = parseKit(JSON.stringify({ id: 'mine', name: 'Mine', sounds: [] }))!;
    await lib.saveKit(kit, 's1', []);
    const preset = parsePluginPreset(JSON.stringify({ id: 'mine', name: 'Mine', type: 'aufx', subtype: 'abcd', manufacturer: 'efgh' }))!;
    await files.writeText(join(ROOT, 'Plugin presets', 'mine.json'), JSON.stringify(preset));
    for (const folder of ['Setlists', 'Albums', 'Sounds', 'Kits', 'Plugin presets']) {
      for (const [name, text] of Object.entries(BAD)) await files.writeText(join(ROOT, folder, `${name}.json`), text);
      await files.writeText(join(ROOT, folder, 'away.json'), 'x');
    }
    const read = files.readText.bind(files);
    files.readText = async (path) => {
      if (path.endsWith('/away.json')) throw new Error('still in iCloud');
      return read(path);
    };
    expect(await lib.listSetlists()).toEqual({ setlists: [setlist], unreadable: 4 });
    expect(await lib.listAlbums()).toEqual({ albums: [album], unreadable: 4 });
    expect(await lib.listSounds()).toEqual({ sounds: [sound], unreadable: 4 });
    expect(await lib.listKits()).toEqual({ kits: [kit], unreadable: 4 });
    expect(await lib.listPluginPresets()).toEqual({ presets: [preset], unreadable: 4 });
  });

  it('counts nothing for a file deleted since the folder was listed, or one that is no list entry', async () => {
    const { files, lib } = setup();
    await files.writeText(join(ROOT, 'Setlists', 'gone.json'), 'x');
    await files.writeText(join(ROOT, 'Setlists', '.hidden.json'), 'x');
    await files.writeText(join(ROOT, 'Setlists', 'notes.txt'), 'x');
    files.readText = async () => null;
    expect(await lib.listSetlists()).toEqual({ setlists: [], unreadable: 0 });
  });
});

describe('Library paths', () => {
  it('never lead out of the folder they are for', async () => {
    const { files, lib } = setup();
    await files.writeText('/icloud/other/x', 'kept');
    for (const bad of ['../other', '..', '/other', '']) {
      expect(() => lib.folder(bad), bad).toThrow(OutsideFolderError);
      expect(() => lib.path('s1', bad), bad).toThrow(OutsideFolderError);
      expect(() => lib.scrapPath(bad), bad).toThrow(OutsideFolderError);
      expect(() => lib.coverPath(bad), bad).toThrow(OutsideFolderError);
      await expect(lib.deleteSong(bad), bad).rejects.toThrow(OutsideFolderError);
      await expect(lib.emptyDeleted([bad]), bad).rejects.toThrow(OutsideFolderError);
      await expect(lib.removeFile('s1', bad), bad).rejects.toThrow(OutsideFolderError);
    }
    await expect(lib.deleteSetlist('../../other/x')).rejects.toThrow(OutsideFolderError);
    await expect(lib.deleteSound('../../other/x')).rejects.toThrow(OutsideFolderError);
    await expect(lib.deleteKit('../../other/x')).rejects.toThrow(OutsideFolderError);
    await expect(lib.saveKit({ id: '../../other/x', name: 'Mine', savedAt: '', sounds: [] }, 's1', [])).rejects.toThrow(OutsideFolderError);
    expect(files.data.get('/icloud/other/x')).toBe('kept');
  });

  it('read an id no song can have as a song that is not here', async () => {
    const { lib } = setup();
    for (const id of ['../x', '..', 'a/b', 'Scraps', 'scraps', 'Kits', '']) expect(await lib.loadSong(id), id).toBeNull();
  });

  it('put a recording left by a crash in Scraps when its note names no song folder', async () => {
    const { files, lib } = setup();
    await files.writeText('/tmp/take-1.m4a', 'sound');
    await files.writeText('/tmp/take-1.json', JSON.stringify({ version: 1, target: { kind: 'song', songId: '../other' }, startedAt: NOW.toISOString() }));
    const out = await lib.rescueRecordings('/tmp', ['take-1.m4a', 'take-1.json'], NOW);
    expect(out).toHaveLength(1);
    expect(files.data.get(lib.scrapPath(out[0]))).toBe('sound');
  });
});
