import { describe, expect, it } from 'vitest';
import { Library, MemoryFiles, moveSongs } from '../../src/core/library';
import { editScrap, newScrap, scrapAudioFile, type Scrap } from '../../src/core/scraps';
import { serializeSavedSound, soundFromTrack } from '../../src/core/savedSounds';
import { newSong, newTrack } from '../../src/core/song';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);
const ROOT = '/songs';
const TRASH = `${ROOT}/Recently Deleted`;

function setup() {
  const files = new MemoryFiles();
  return { files, lib: new Library(files, ROOT) };
}

async function recorded({ files, lib }: ReturnType<typeof setup>, text = 'hummed hook'): Promise<Scrap> {
  const s = newScrap(text, ['sad'], NOW);
  files.data.set(`${ROOT}/Scraps/${s.id}.m4a`, `sound of ${text}`);
  return lib.saveScrap({ ...s, audio: scrapAudioFile(s.id, 'm4a'), duration: 4 }, null);
}

describe('deleted scraps', () => {
  it('wait in Recently Deleted with their recording, and come back as they were', async () => {
    const s = setup();
    const scrap = await recorded(s);
    await s.lib.deleteScrap(scrap);
    expect((await s.lib.listScraps()).scraps).toEqual([]);
    const { scraps, unreadable } = await s.lib.deletedScraps();
    expect(unreadable).toEqual([]);
    expect(scraps).toEqual([{ ...scrap, name: scrap.id }]);

    expect(await s.lib.restoreScrap(scrap.id)).toBe(scrap.id);
    expect((await s.lib.listScraps()).scraps).toEqual([scrap]);
    expect(s.files.data.get(`${ROOT}/Scraps/${scrap.audio}`)).toBe('sound of hummed hook');
    expect((await s.lib.deletedScraps()).scraps).toEqual([]);
  });

  it('are never taken for songs, nor songs for scraps', async () => {
    const s = setup();
    const song = await s.lib.saveSong(newSong('Gone', NOW), null);
    const scrap = await recorded(s);
    await s.lib.deleteSong(song.id);
    await s.lib.deleteScrap(scrap);
    expect(await s.lib.deletedSongs()).toMatchObject({ songs: [{ title: 'Gone' }], unreadable: [] });
    expect((await s.lib.deletedScraps()).scraps.map((d) => d.text)).toEqual(['hummed hook']);
    await s.lib.emptyDeleted([song.id]);
    expect((await s.lib.deletedScraps()).scraps).toHaveLength(1);
  });

  it('are gone for good once emptied, and only the ones shown', async () => {
    const s = setup();
    const [one, two] = [await recorded(s, 'one'), await recorded(s, 'two')];
    await s.lib.deleteScrap(one);
    await s.lib.deleteScrap(two);
    await s.lib.emptyDeletedScraps([one.id]);
    expect([...s.files.data.keys()].filter((p) => p.startsWith(TRASH)).sort()).toEqual([`${TRASH}/${two.id}.json`, `${TRASH}/${two.id}.m4a`]);
  });

  it('keeps both when one with the same id is deleted twice, and brings both back', async () => {
    const s = setup();
    const scrap = await recorded(s);
    await s.lib.deleteScrap(scrap);
    s.files.data.set(`${ROOT}/Scraps/${scrap.audio}`, 'another take');
    await s.lib.saveScrap({ ...scrap, text: 'second' }, null);
    await s.lib.deleteScrap({ ...scrap, text: 'second' });
    const { scraps } = await s.lib.deletedScraps();
    expect(scraps.map((d) => d.text).sort()).toEqual(['hummed hook', 'second']);
    for (const d of scraps) await s.lib.restoreScrap(d.name);
    const back = (await s.lib.listScraps()).scraps;
    expect(back.map((b) => [b.text, s.files.data.get(`${ROOT}/Scraps/${b.audio}`)]).sort()).toEqual([['hummed hook', 'sound of hummed hook'], ['second', 'another take']]);
    expect(new Set(back.map((b) => b.id)).size).toBe(2);
    expect([...s.files.data.keys()].filter((p) => p.startsWith(TRASH))).toEqual([]);
  });

  it("take their guitar sound's plugin settings with them once emptied, but not while another scrap or a saved sound has them", async () => {
    const s = setup();
    const { sound } = soundFromTrack({ ...newTrack('Amp', NOW), plugins: [{ id: 'p1', type: 'aufx', subtype: 'tone', manufacturer: 'IKMu', name: 'ToneX', maker: 'IK', on: true, state: 'plugins/a.aupreset' }] }, 'snd', 'Crunch', NOW);
    const file = `${ROOT}/Sounds/snd/${sound.plugins![0].state}`;
    const left = () => s.files.data.has(file);
    s.files.data.set(file, 'settings');
    const [one, two] = [await recorded(s, 'one'), await recorded(s, 'two')];
    for (const scrap of [one, two]) {
      await s.lib.saveScrap({ ...scrap, sound }, scrap);
      await s.lib.deleteScrap({ ...scrap, sound });
    }
    expect((await s.lib.deletedScraps()).scraps.map((d) => d.sound)).toEqual([sound, sound]);
    await s.lib.restoreScrap(two.id);
    await s.lib.emptyDeletedScraps([one.id]);
    expect(left()).toBe(true);
    await s.lib.deleteScrap({ ...two, sound });
    s.files.data.set(`${ROOT}/Sounds/snd.json`, serializeSavedSound(sound));
    await s.lib.emptyDeletedScraps([two.id]);
    expect(left()).toBe(true);
    await s.lib.deleteSound('snd');
    s.files.data.set(file, 'settings');
    const three = await recorded(s, 'three');
    await s.lib.saveScrap({ ...three, sound }, three);
    await s.lib.deleteScrap({ ...three, sound });
    await s.lib.emptyDeletedScraps([three.id]);
    expect(left()).toBe(false);
  });

  it('stays in Scraps, recording and all, when it can not be moved', async () => {
    const s = setup();
    const scrap = await recorded(s);
    const move = s.files.move.bind(s.files);
    s.files.move = async (from, to) => {
      if (from.endsWith('.json')) throw new Error('not downloaded');
      return move(from, to);
    };
    await expect(s.lib.deleteScrap(scrap)).rejects.toThrow('not downloaded');
    expect((await s.lib.listScraps()).scraps).toEqual([scrap]);
    expect(s.files.data.has(`${ROOT}/Scraps/${scrap.audio}`)).toBe(true);
    s.files.move = move;
    await s.lib.deleteScrap(scrap);
    s.files.move = async (from, to) => {
      if (from.endsWith('.m4a')) throw new Error('not downloaded');
      return move(from, to);
    };
    await expect(s.lib.restoreScrap(scrap.id)).rejects.toThrow('not downloaded');
    expect((await s.lib.listScraps()).scraps).toEqual([]);
    expect((await s.lib.deletedScraps()).scraps).toEqual([{ ...scrap, name: scrap.id }]);
  });

  it('brings back a recording whose words are not there', async () => {
    const s = setup();
    s.files.data.set(`${TRASH}/abc.m4a`, 'sound');
    expect((await s.lib.deletedScraps()).scraps).toMatchObject([{ name: 'abc', text: '', audio: 'abc.m4a' }]);
    expect(await s.lib.restoreScrap('abc')).toBe('abc');
    expect(s.files.data.get(`${ROOT}/Scraps/abc.m4a`)).toBe('sound');
  });

  it('comes back with its recording when it is changed here after another device deleted it', async () => {
    const s = setup();
    const scrap = await recorded(s);
    await new Library(s.files, ROOT).deleteScrap(scrap);
    const saved = await s.lib.saveScrap(editScrap(scrap, { text: 'hummed hook, slower' }, LATER), scrap);
    expect((await s.lib.listScraps()).scraps).toEqual([saved]);
    expect(saved).toMatchObject({ text: 'hummed hook, slower', audio: scrap.audio });
    expect(s.files.data.has(`${ROOT}/Scraps/${scrap.audio}`)).toBe(true);
    expect((await s.lib.deletedScraps()).scraps).toEqual([]);
  });

  it('move with everything else when iCloud Drive is turned on', async () => {
    const s = setup();
    const scrap = await recorded(s);
    await s.lib.deleteScrap(scrap);
    await moveSongs(s.files, ROOT, '/icloud');
    expect((await new Library(s.files, '/icloud').deletedScraps()).scraps).toEqual([{ ...scrap, name: scrap.id }]);
  });
});
