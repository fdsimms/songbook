import { describe, expect, it } from 'vitest';
import { boardOf, pasteBoard, takesToBring } from '../../src/core/clipboard';
import { cleanWork } from '../../src/core/clean';
import { newId } from '../../src/core/id';
import { Library, MemoryFiles, SongGoneError, join } from '../../src/core/library';
import { addMark, removeMark } from '../../src/core/marks';
import { notesTakes } from '../../src/core/notes';
import { clipsUsingTake, editTake, newSong, parseSong, removeClip, serializeSong } from '../../src/core/song';
import { isPlayed, parseStretched, recordingId, stretchedFiles } from '../../src/core/stretchedTakes';
import { withoutUnusedMade } from '../../src/core/drums';
import { brightTakes, groupTakes, takesOnTrack } from '../../src/core/takeGroups';
import { withTakeWords } from '../../src/core/transcript';
import { deleteTake, restoreTake } from '../../src/core/trash';
import { stretchedTo, unstretched } from '../support/stretched';

const NOW = new Date(2026, 11, 24, 13);
const sound = (song: ReturnType<typeof stretchedTo>) => song.takes.find((t) => t.id === 's1')!;

describe('a stretched take', () => {
  it('is something played, unlike the sounds the app makes', () => {
    const song = stretchedTo(5);
    expect(song.takes.map(isPlayed)).toEqual([true, true]);
    expect(isPlayed({ made: true })).toBe(false);
    expect(song.takes.map(recordingId)).toEqual(['vox', 'vox']);
    expect(notesTakes(song, song.tracks[0]).map((t) => t.id)).toEqual(['s1']);
    expect(cleanWork(song, { ...song.tracks[0], clean: { on: true, hiss: 2, hum: null } }).map((w) => w.take.id)).toEqual(['s1']);
  });

  it("follows the recording's name, marks and words", () => {
    let song = editTake(stretchedTo(5), 'vox', { name: 'Verse' }, NOW);
    expect(sound(song).name).toBe('Verse');
    song = removeMark(addMark(song, 'vox', { id: 'n', at: 7, text: 'flat' }, NOW), 'vox', 'm', NOW);
    expect(sound(song).marks).toEqual([{ id: 'n', at: 2.5, text: 'flat' }]);
    song = withTakeWords(song, 'vox', [{ text: 'Later', at: 20, length: 0.4 }], NOW);
    expect(sound(song).words).toBeUndefined();
    song = withTakeWords(song, 'vox', [{ text: 'Lamp', at: 7, length: 0.4 }], NOW);
    expect(sound(song).words).toEqual([{ text: 'Lamp', at: 2.5, length: 0.5 }]);
  });

  it('shows in Takes as the recording it is from, playing on its track', () => {
    const song = stretchedTo(5);
    const own = song.takes.filter((t) => !t.made);
    expect(groupTakes(song, own)).toMatchObject([{ id: 'v', playing: ['vox'] }]);
    expect(takesOnTrack(song, song.tracks[0])).toMatchObject([{ take: { id: 'vox' }, playing: true }]);
    expect([...brightTakes(song)]).toEqual(['vox']);
    expect(clipsUsingTake(song, 'vox')).toBe(1);
  });

  it('is let go once nothing plays it, but not while its track keeps it as a lane', () => {
    const song = stretchedTo(5);
    const bare = removeClip(song, 'c', NOW);
    expect(withoutUnusedMade(bare).takes.map((t) => t.id)).toEqual(['vox']);
    const kept = { ...bare, tracks: [{ ...bare.tracks[0], lanes: song.tracks[0].clips }] };
    expect(withoutUnusedMade(kept)).toBe(kept);
  });

  it('goes to Recently Deleted with its recording, and comes back with it', () => {
    const song = stretchedTo(5);
    const deleted = deleteTake(song, 'vox', NOW);
    expect(deleted.takes).toEqual([]);
    expect(deleted.tracks[0].clips).toEqual([]);
    expect([...stretchedFiles(deleted)]).toEqual(['stretched/s1.m4a']);
    const back = restoreTake(parseSong(serializeSong(deleted)), 'vox', NOW);
    expect(back.takes).toEqual(song.takes);
    expect(back.tracks[0].clips).toEqual(song.tracks[0].clips);
  });

  it('is pasted back after a cut, and brings its recording into another song', () => {
    const song = stretchedTo(5);
    const board = boardOf(song, ['c'])!;
    const cut = withoutUnusedMade(removeClip(song, 'c', NOW));
    expect(takesToBring(cut, board, null).map((t) => t.id)).toEqual(['s1']);
    const pasted = pasteBoard(cut, board, 2, null, false, () => 'p', NOW).song;
    expect(pasted.takes.map((t) => t.id)).toEqual(['vox', 's1']);
    expect(pasted.tracks[0].clips).toMatchObject([{ id: 'p', takeId: 's1', start: 2 }]);
    expect(takesToBring(song, board, null)).toEqual([]);
    expect(takesToBring(newSong('Other', NOW), board, null).map((t) => t.id)).toEqual(['vox', 's1']);
  });
});

describe('Take.stretched in a song file', () => {
  it('is left out when it cannot be read', () => {
    expect(parseStretched({ takeId: 'vox', offset: 5, length: 4, speed: 0.8, more: 1 })).toEqual({ stretched: { takeId: 'vox', offset: 5, length: 4, speed: 0.8 } });
    for (const bad of [undefined, null, 'x', {}, { takeId: '', offset: 0, length: 1, speed: 1 }, { takeId: 'vox', offset: -1, length: 1, speed: 1 }, { takeId: 'vox', offset: 0, length: 0, speed: 1 }, { takeId: 'vox', offset: 0, length: 1, speed: 0 }])
      expect(parseStretched(bad)).toEqual({});
  });
});

describe('the files of stretched takes', () => {
  async function kept() {
    const files = new MemoryFiles();
    const lib = new Library(files, 'root');
    const song = await lib.saveSong({ ...unstretched() }, null);
    await files.writeText(join('tmp', 'a.m4a'), 'sound');
    const id = newId(NOW);
    return { files, lib, song, id, file: await lib.importStretched(song.id, join('tmp', 'a.m4a'), id) };
  }
  const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

  it('are kept apart from the recordings, and never offered back as stray ones', async () => {
    const { files, lib, song, id, file } = await kept();
    expect(file).toBe(`stretched/${id}.m4a`);
    expect(await files.exists(lib.path(song.id, file))).toBe(true);
    expect(await lib.strayRecordings(song)).toEqual([]);
    await expect(lib.importStretched('gone', join('tmp', 'b.m4a'), id)).rejects.toThrow(SongGoneError);
  });

  it('are cleared only once no take names them and they are a month old', async () => {
    const { files, lib, song, id, file } = await kept();
    const playing = stretchedTo(5, id);
    const named = { ...song, takes: playing.takes };
    await lib.clearOldStretched(named, days(90));
    await lib.clearOldStretched(song, days(29));
    expect(await files.exists(lib.path(song.id, file))).toBe(true);
    await lib.clearOldStretched(song, days(31));
    expect(await files.exists(lib.path(song.id, file))).toBe(false);
  });
});
