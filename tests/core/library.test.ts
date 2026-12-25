import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, Library, MemoryFiles, NewerSongError, SongGoneError, fileUrlOf, join, moveSongs, parseSettings } from '../../src/core/library';
import { addTake, addTrack, editSong, newSong, newTrack } from '../../src/core/song';
import { editScrap, markUsed, newScrap } from '../../src/core/scraps';
import { addToSetlist, newSetlist, renameSetlist } from '../../src/core/setlist';
import { NO_PROGRESS, recordAnswer } from '../../src/core/ear';
import { addToAlbum, coverFile, editAlbum, newAlbum } from '../../src/core/album';
import { newId } from '../../src/core/id';
import { pluginStateFile } from '../../src/core/plugins';
import { recordedRoom } from '../support/realRoom';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);
const ROOT = '/icloud/Documents';

function setup() {
  const files = new MemoryFiles();
  return { files, lib: new Library(files, ROOT) };
}

describe('join', () => {
  it('joins with one slash', () => {
    expect(join('/a/', '/b/', 'c')).toBe('/a/b/c');
    expect(join('/a', '', 'c')).toBe('/a/c');
  });
});

describe('fileUrlOf', () => {
  it('keeps the whole path when a name has a #, a ? or a space in it', () => {
    expect(fileUrlOf('/tmp/Idea #3.m4a')).toBe('file:///tmp/Idea%20%233.m4a');
    expect(fileUrlOf('/tmp/Why?.m4a')).toBe('file:///tmp/Why%3F.m4a');
    expect(new URL(fileUrlOf('/Mobile Documents/iCloud~com~x/Idea #3.m4a')).hash).toBe('');
    expect(decodeURIComponent(new URL(fileUrlOf('/a b/Idea #3.m4a')).pathname)).toBe('/a b/Idea #3.m4a');
  });
});

describe('Library', () => {
  it('saves, lists newest first and loads', async () => {
    const { lib } = setup();
    const a = await lib.saveSong(newSong('Older', NOW), null);
    const b = await lib.saveSong(newSong('Newer', LATER), null);
    const { songs, unreadable } = await lib.listSongs();
    expect(songs.map((s) => s.title)).toEqual(['Newer', 'Older']);
    expect(unreadable).toBe(0);
    expect(await lib.loadSong(a.id)).toEqual(a);
    expect(await lib.loadSong('nope')).toBeNull();
    expect(b.title).toBe('Newer');
  });

  it('counts a folder with no readable song', async () => {
    const { lib, files } = setup();
    await files.writeText(join(ROOT, 'x', 'song.json'), '{oops');
    expect((await lib.listSongs()).unreadable).toBe(1);
  });

  it('merges instead of overwriting when another device saved in between', async () => {
    const { lib } = setup();
    const loaded = await lib.saveSong(newSong('Song', NOW), null);
    // The other device adds a take and saves.
    const take = { id: 't', file: 'audio/t.m4a', name: 'Take 1', duration: 3, recordedAt: NOW.toISOString(), starred: false, note: '' };
    await lib.saveSong(addTake(loaded, take, LATER), loaded);
    // This device, still holding the old copy, saves lyrics.
    const written = await lib.saveSong(editSong(loaded, { lyrics: 'words' }, new Date(2026, 11, 11, 12, 30)), loaded);
    expect(written.lyrics).toBe('words');
    expect(written.takes.map((t) => t.id)).toEqual(['t']);
    expect(await lib.loadSong(loaded.id)).toEqual(written);
  });

  it('moves a recording into the song and finds stray files', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Song', NOW), null);
    await files.writeText('/tmp/rec.m4a', 'audio');
    const take = await lib.importRecording(song.id, '/tmp/rec.m4a', 4.5, 'Take 1', NOW);
    expect(take.file).toBe(`audio/${take.id}.m4a`);
    expect(await files.readText(lib.path(song.id, take.file))).toBe('audio');
    expect(await files.exists('/tmp/rec.m4a')).toBe(false);
    // Saved without the take (as if the save never happened): the file is offered back.
    expect(await lib.strayRecordings(song)).toEqual([take.file]);
    expect(await lib.strayRecordings(addTake(song, take, NOW))).toEqual([]);
  });

  it('copies recordings into another song for pasted clips, once', async () => {
    const { lib, files } = setup();
    const from = await lib.saveSong(newSong('From', NOW), null);
    const to = await lib.saveSong(newSong('To', NOW), null);
    await files.writeText('/tmp/rec.m4a', 'audio');
    const take = await lib.importRecording(from.id, '/tmp/rec.m4a', 4.5, 'Take 1', NOW);
    await lib.copyTakes(from.id, to.id, [take]);
    expect(await files.readText(lib.path(to.id, take.file))).toBe('audio');
    expect(await files.readText(lib.path(from.id, take.file))).toBe('audio');
    // Pasted again: the file is the same recording, so it isn't copied (or refused) a second time.
    await expect(lib.copyTakes(from.id, to.id, [take])).resolves.toBeUndefined();
    await expect(lib.copyTakes(from.id, 'gone', [take])).rejects.toBeInstanceOf(SongGoneError);
  });

  it('keeps the file type the engine recorded', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Song', NOW), null);
    await files.writeText('/tmp/rec.caf', 'audio');
    const take = await lib.importRecording(song.id, '/tmp/rec.caf', 1, 'Take 1', NOW);
    expect(take.file).toBe(`audio/${take.id}.caf`);
  });

  it('keeps made drums apart from the recordings, finds them by key and clears out old ones', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Song', NOW), null);
    expect(await lib.findMadeTake(song.id, 'abc')).toBeNull();
    await files.writeText('/tmp/synth-1.m4a', 'drums');
    const file = await lib.importMadeTake(song.id, '/tmp/synth-1.m4a', 'abc');
    expect(file).toBe('drums/abc.m4a');
    expect(await lib.findMadeTake(song.id, 'abc')).toBe('drums/abc.m4a');
    // Made again (the file went missing on the other device): the copy is replaced, not refused.
    await files.writeText('/tmp/synth-2.m4a', 'drums again');
    await lib.importMadeTake(song.id, '/tmp/synth-2.m4a', 'abc');
    expect(await files.readText(lib.path(song.id, file))).toBe('drums again');
    // Drums are never offered back as a stray recording.
    expect(await lib.strayRecordings(song)).toEqual([]);
    await files.writeText('/tmp/synth-3.caf', 'kept');
    const kept = await lib.importMadeTake(song.id, '/tmp/synth-3.caf', 'def');
    const listed = addTake(song, { id: 'drums-def', file: kept, name: 'Drums', duration: 1, recordedAt: NOW.toISOString(), starred: false, note: '', made: true }, NOW);
    await lib.cleanMadeTakes(listed);
    expect(await lib.findMadeTake(song.id, 'abc')).toBeNull();
    expect(await lib.findMadeTake(song.id, 'def')).toBe('drums/def.caf');
  });

  it('keeps tuned takes in their own folder, finds them by key and clears out ones no track plays', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Song', NOW), null);
    expect(await lib.findTuned(song.id, 'abc', null)).toBeNull();
    await files.writeText('/tmp/tuned-1.m4a', 'tuned');
    const old = await lib.importTuned(song.id, '/tmp/tuned-1.m4a', 'abc', null);
    expect(old).toBe('tuned/abc.m4a');
    expect(await lib.findTuned(song.id, 'abc', null)).toBe('tuned/abc.m4a');
    await files.writeText('/tmp/tuned-2.caf', 'tuned again');
    const kept = await lib.importTuned(song.id, '/tmp/tuned-2.caf', 'def', null);
    expect(await lib.strayRecordings(song)).toEqual([]);
    const track = { ...newTrack('Vocal', NOW), tuned: { t1: { key: 'def', file: kept } } };
    await lib.cleanTuned(addTrack(song, track, NOW));
    expect(await lib.findTuned(song.id, 'abc', null)).toBeNull();
    expect(await lib.findTuned(song.id, 'def', null)).toBe('tuned/def.caf');
  });

  it('keeps cleaned takes in their own folder, finds them by key and clears out ones no track plays', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Song', NOW), null);
    expect(await lib.findCleaned(song.id, 'abc', null)).toBeNull();
    await files.writeText('/tmp/cleaned-1.m4a', 'cleaned');
    expect(await lib.importCleaned(song.id, '/tmp/cleaned-1.m4a', 'abc', null)).toBe('cleaned/abc.m4a');
    expect(await lib.findCleaned(song.id, 'abc', null)).toBe('cleaned/abc.m4a');
    await files.writeText('/tmp/cleaned-2.caf', 'cleaned again');
    const kept = await lib.importCleaned(song.id, '/tmp/cleaned-2.caf', 'def', null);
    expect(await lib.strayRecordings(song)).toEqual([]);
    const track = { ...newTrack('Vocal', NOW), cleaned: { t1: { key: 'def', file: kept } } };
    await lib.clearOldCleaned(addTrack(song, track, NOW));
    expect(await lib.findCleaned(song.id, 'abc', null)).toBeNull();
    expect(await lib.findCleaned(song.id, 'def', null)).toBe('cleaned/def.caf');
  });

  it("doesn't make a folder again for a song that was deleted on the other device", async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Song', NOW), null);
    await lib.deleteSong(song.id);
    await files.writeText('/tmp/made.m4a', 'made');
    const gone = expect.objectContaining({ name: 'SongGoneError' });
    await expect(lib.importMadeTake(song.id, '/tmp/made.m4a', 'abc')).rejects.toEqual(gone);
    await expect(lib.importTuned(song.id, '/tmp/made.m4a', 'abc', null)).rejects.toEqual(gone);
    await expect(lib.importPluginState(song.id, '/tmp/made.m4a', 'plugins/a-1.aupreset')).rejects.toEqual(gone);
    await expect(lib.copySoundFiles('sound', song.id, [{ from: 'plugins/a.aupreset', to: 'plugins/b.aupreset' }])).rejects.toEqual(gone);
    await expect(lib.copyPluginPreset('preset', song.id, 'plugins/a-1.aupreset')).rejects.toEqual(gone);
    expect(await lib.listSongs()).toMatchObject({ songs: [], unreadable: expect.anything() });
    expect(await files.exists(lib.path(song.id, 'plugins'))).toBe(false);
    // So the one in Recently Deleted comes back where it was.
    const [{ folder }] = (await lib.deletedSongs()).songs;
    expect(await lib.restoreSong(folder)).toBe(song.id);
  });

  it('keeps plugin settings in their own folder and clears out ones no track uses once they are a month old', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Song', NOW), null);
    await files.writeText('/tmp/plugin-1.aupreset', 'old');
    const old = await lib.importPluginState(song.id, '/tmp/plugin-1.aupreset', pluginStateFile('a', NOW));
    await files.writeText('/tmp/plugin-2.aupreset', 'new');
    const kept = await lib.importPluginState(song.id, '/tmp/plugin-2.aupreset', pluginStateFile('a', new Date(NOW.getTime() + 60_000)));
    expect(await files.exists(lib.path(song.id, old))).toBe(true);
    expect(await lib.strayRecordings(song)).toEqual([]);
    const plugin = { id: 'a', type: 'aufx', subtype: 'crbx', manufacturer: 'Hllw', name: 'Crunchbox', maker: '', on: true, state: kept };
    const using = addTrack(song, { ...newTrack('Guitar', NOW), plugins: [plugin] }, NOW);
    const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
    // The Mac's settings can arrive before the song file that names them: opening the song in between keeps them.
    await lib.cleanPluginStates(song, days(1));
    expect(await files.readText(lib.path(song.id, kept))).toBe('new');
    await lib.cleanPluginStates(using, days(29));
    expect(await files.exists(lib.path(song.id, old))).toBe(true);
    await lib.cleanPluginStates(using, days(31));
    expect(await files.exists(lib.path(song.id, old))).toBe(false);
    expect(await files.readText(lib.path(song.id, kept))).toBe('new');
  });

  it('deletes into Recently Deleted and restores', async () => {
    const { lib } = setup();
    const s = await lib.saveSong(newSong('Gone', NOW), null);
    await lib.deleteSong(s.id);
    expect((await lib.listSongs()).songs).toEqual([]);
    expect((await lib.deletedSongs()).songs.map((d) => d.title)).toEqual(['Gone']);
    await lib.restoreSong(s.id);
    expect((await lib.listSongs()).songs.map((d) => d.title)).toEqual(['Gone']);
    await lib.deleteSong(s.id);
    await lib.emptyDeleted([s.id]);
    expect(await lib.deletedSongs()).toEqual({ songs: [], unreadable: [] });
  });

  it('empties only the deleted songs it is given', async () => {
    const { lib } = setup();
    const shown = await lib.saveSong(newSong('Shown', NOW), null);
    const later = await lib.saveSong(newSong('Deleted on the Mac since', NOW), null);
    await lib.deleteSong(shown.id);
    await lib.deleteSong(later.id);
    await lib.emptyDeleted([shown.id]);
    expect((await lib.deletedSongs()).songs.map((d) => d.title)).toEqual(['Deleted on the Mac since']);
  });
});

describe('parseSettings', () => {
  it('has shake to undo on, and keeps it off once turned off', () => {
    expect(parseSettings(null).shakeToUndo).toBe(true);
    expect(parseSettings(JSON.stringify({ shakeToUndo: false })).shakeToUndo).toBe(false);
    expect(parseSettings(JSON.stringify({ shakeToUndo: 'no' })).shakeToUndo).toBe(true);
  });

  it('has tap to undo on, and keeps it off once turned off', () => {
    expect(parseSettings(null).tapToUndo).toBe(true);
    expect(parseSettings(JSON.stringify({ tapToUndo: false })).tapToUndo).toBe(false);
    expect(parseSettings(JSON.stringify({ tapToUndo: 'no' })).tapToUndo).toBe(true);
  });

  it('shows the words over the tracks until they are hidden', () => {
    expect(parseSettings(null).wordsLane).toBe(true);
    expect(parseSettings(JSON.stringify({ wordsLane: false })).wordsLane).toBe(false);
    expect(parseSettings(JSON.stringify({ wordsLane: 'no' })).wordsLane).toBe(true);
  });

  it('marks 2 seconds before the tap unless set to one of the choices', () => {
    expect(parseSettings(null).markBackUp).toBe(2);
    expect(parseSettings(JSON.stringify({ markBackUp: 5 })).markBackUp).toBe(5);
    expect(parseSettings(JSON.stringify({ markBackUp: 0 })).markBackUp).toBe(0);
    expect(parseSettings(JSON.stringify({ markBackUp: 3 })).markBackUp).toBe(2);
  });

  it('falls back to defaults', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('nope')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ useICloud: false, countInBars: 9, clickVolume: -2, extraDelay: { bluetooth: 0.2, speaker: 'x' } }))).toEqual({
      ...DEFAULT_SETTINGS,
      useICloud: false,
      countInBars: 4,
      clickVolume: 0,
      extraDelay: { ...DEFAULT_SETTINGS.extraDelay, bluetooth: 0.2 },
    });
  });

  it('shows the lyrics sidebar and the inspector in a roomy window until turned off', () => {
    expect(DEFAULT_SETTINGS.deskLyrics).toBe(true);
    expect(DEFAULT_SETTINGS.deskInspector).toBe(true);
    expect(parseSettings(JSON.stringify({ deskLyrics: false, deskInspector: false }))).toMatchObject({ deskLyrics: false, deskInspector: false });
    expect(parseSettings(JSON.stringify({ deskLyrics: 'no', deskInspector: 0 }))).toMatchObject({ deskLyrics: true, deskInspector: true });
  });

  it('shows the drawer in a roomy window until turned off, on the tab and at the height it was left', () => {
    expect(parseSettings(JSON.stringify({}))).toMatchObject({ deskDrawer: true, drawerTab: 'effects', drawerSizes: { mixer: null, panel: null } });
    expect(parseSettings(JSON.stringify({ deskDrawer: false, drawerTab: 'part', drawerSizes: { mixer: 500, panel: 'tall' } }))).toMatchObject({ deskDrawer: false, drawerTab: 'part', drawerSizes: { mixer: 500, panel: null } });
    expect(parseSettings(JSON.stringify({ drawerTab: 'lyrics' })).drawerTab).toBe('effects');
  });

  it('keeps where floating panels were left, and drops what is not a panel', () => {
    expect(DEFAULT_SETTINGS.panels).toEqual({});
    const notes = { x: 10, y: 20, width: 500, height: 600 };
    expect(parseSettings(JSON.stringify({ panels: { notes, bad: 'x' } })).panels).toEqual({ notes });
    expect(parseSettings(JSON.stringify({ panels: 7 })).panels).toEqual({});
  });

  it("keeps the track panel's open section, and starts with them all shut", () => {
    expect(parseSettings(JSON.stringify({})).trackPanel).toBeNull();
    expect(parseSettings(JSON.stringify({ trackPanel: 'effects' })).trackPanel).toBe('effects');
    // The old Simple and Everything views are no longer a thing.
    expect(parseSettings(JSON.stringify({ trackPanel: 'everything' })).trackPanel).toBeNull();
    expect(parseSettings(JSON.stringify({ trackPanel: 'all' })).trackPanel).toBeNull();
    // The Tracks tab opens on the timeline until the mixer is picked, and stays on whichever was left.
    expect(parseSettings(JSON.stringify({})).tracksView).toBe('timeline');
    expect(parseSettings(JSON.stringify({ tracksView: 'mixer' })).tracksView).toBe('mixer');
    expect(parseSettings(JSON.stringify({ tracksView: 'desk' })).tracksView).toBe('timeline');
  });

  it("keeps the size a panel's handle left it at, and starts at its usual size", () => {
    expect(parseSettings(JSON.stringify({})).deskWidths).toEqual({ lyrics: null, inspector: null });
    expect(parseSettings(JSON.stringify({ deskWidths: { lyrics: 400 } })).deskWidths).toEqual({ lyrics: 400, inspector: null });
    expect(parseSettings(JSON.stringify({})).panelSize).toEqual({ bottom: null, right: null, editor: null });
    expect(parseSettings(JSON.stringify({ panelSize: { bottom: 0.6, right: null } })).panelSize).toEqual({ bottom: 0.6, right: null, editor: null });
    expect(parseSettings(JSON.stringify({ tallPanel: true })).panelSize).toEqual({ bottom: 1, right: null, editor: null });
    expect(parseSettings(JSON.stringify({ tallPanel: 'yes' })).panelSize).toEqual({ bottom: null, right: null, editor: null });
  });

  it('snaps to the grid unless turned off', () => {
    expect(parseSettings(JSON.stringify({})).snapToGrid).toBe(true);
    expect(parseSettings(JSON.stringify({ snapToGrid: false })).snapToGrid).toBe(false);
    expect(parseSettings(JSON.stringify({ snapToGrid: 'no' })).snapToGrid).toBe(true);
    expect(parseSettings(JSON.stringify({})).snapValue).toBe('beat');
    expect(parseSettings(JSON.stringify({ snapValue: 'triplet' })).snapValue).toBe('triplet');
    expect(parseSettings(JSON.stringify({ snapValue: 'quarter' })).snapValue).toBe('beat');
  });

  it('reads the height of the track rows, and falls back to normal', () => {
    expect(parseSettings(JSON.stringify({})).trackHeight).toBe('normal');
    expect(parseSettings(JSON.stringify({ trackHeight: 'compact' })).trackHeight).toBe('compact');
    expect(parseSettings(JSON.stringify({ trackHeight: 'tall' })).trackHeight).toBe('tall');
    expect(parseSettings(JSON.stringify({ trackHeight: 'huge' })).trackHeight).toBe('normal');
  });

  it('has no track width chosen until one is', () => {
    expect(parseSettings(JSON.stringify({})).trackWidth).toBeNull();
    expect(parseSettings(JSON.stringify({ trackWidth: 'narrow' })).trackWidth).toBe('narrow');
    expect(parseSettings(JSON.stringify({ trackWidth: 'names' })).trackWidth).toBe('names');
    expect(parseSettings(JSON.stringify({ trackWidth: 'wide' })).trackWidth).toBe('wide');
    expect(parseSettings(JSON.stringify({ trackWidth: 'yes' })).trackWidth).toBeNull();
    // A file from before the choice existed stored a boolean every save wrote, so it says nothing about what was chosen.
    expect(parseSettings(JSON.stringify({ narrowTracks: false })).trackWidth).toBeNull();
    expect(parseSettings(JSON.stringify({ narrowTracks: true })).trackWidth).toBeNull();
  });

  it('keeps the microphone settings', () => {
    expect(parseSettings(JSON.stringify({ input: 'USB-1', stereo: true, rawInput: true, inputGains: { 'USB-1': 0.4, loud: 3, bad: 'x' } }))).toMatchObject({
      input: 'USB-1',
      stereo: true,
      rawInput: true,
      inputGains: { 'USB-1': 0.4, loud: 1 },
    });
    expect(parseSettings(JSON.stringify({ input: '', inputGains: [1] }))).toMatchObject({ input: null, inputGains: {} });
    expect(parseSettings(JSON.stringify({ armedInputs: { 'USB-1': [[0], [2, 3], [1, 2], [0]], bad: 'x' } })).armedInputs).toEqual({ 'USB-1': [[0], [2, 3]] });
    expect(parseSettings('{}').armedInputs).toEqual({});
  });

  it('keeps whether playback matches loudness, off unless it was turned on', () => {
    expect(parseSettings('{}').matchLoudness).toBe(false);
    expect(parseSettings(JSON.stringify({ matchLoudness: true })).matchLoudness).toBe(true);
    expect(parseSettings(JSON.stringify({ matchLoudness: 'yes' })).matchLoudness).toBe(false);
  });

  it('keeps how Share mix and stems come out', () => {
    expect(parseSettings(JSON.stringify({ mixLoudness: 'loud', mixFormat: 'wav', stemSound: 'dry' }))).toMatchObject({ mixLoudness: 'loud', mixFormat: 'wav', stemSound: 'dry' });
    // Saved before WAV was a choice, with the old Lossless switch.
    expect(parseSettings(JSON.stringify({ mixLossless: true })).mixFormat).toBe('lossless');
    expect(parseSettings(JSON.stringify({ mixLossless: false })).mixFormat).toBe('aac');
    expect(parseSettings(JSON.stringify({ mixFormat: 'flac' })).mixFormat).toBe('aac');
    expect(parseSettings(JSON.stringify({ mixLoudness: 'deafening', stemSound: 'wet' }))).toMatchObject({ mixLoudness: 'streaming', stemSound: 'mix' });
    expect(parseSettings(JSON.stringify({ stemSound: 'both' })).stemSound).toBe('both');
  });

  it('carries the old "Make the mix a usual loudness" switch over to the loudness', () => {
    expect(parseSettings(JSON.stringify({ levelMix: false })).mixLoudness).toBe('asis');
    expect(parseSettings(JSON.stringify({ levelMix: true })).mixLoudness).toBe('streaming');
    expect(parseSettings(JSON.stringify({ levelMix: false, mixLoudness: 'loud' })).mixLoudness).toBe('loud');
  });

  it('keeps how the app looks', () => {
    const appearance = { theme: 'dark', font: 'lora', randomFont: false, fontPool: ['lora'], lyricsFont: 'courier', textSize: 'large' };
    expect(parseSettings(JSON.stringify({ appearance })).appearance).toEqual(appearance);
    expect(parseSettings(JSON.stringify({ appearance: 'dark' })).appearance).toEqual(DEFAULT_SETTINGS.appearance);
  });
});

describe('the rummage bin', () => {
  it('saves, lists newest first and leaves the folder out of the songs', async () => {
    const { lib } = setup();
    await lib.saveSong(newSong('Song', NOW), null);
    const older = newScrap('Older', [], NOW);
    const newer = newScrap('Newer', ['title'], LATER);
    await lib.saveScrap(older, null);
    await lib.saveScrap(newer, null);
    expect((await lib.listScraps()).scraps.map((s) => s.text)).toEqual(['Newer', 'Older']);
    const { songs, unreadable } = await lib.listSongs();
    expect(songs.map((s) => s.title)).toEqual(['Song']);
    expect(unreadable).toBe(0);
  });

  it('saves a change over the scrap', async () => {
    const { lib } = setup();
    const s = newScrap('Line', [], NOW);
    await lib.saveScrap(s, null);
    await lib.saveScrap(markUsed(s, { id: 'x', title: 'Song' }, LATER), null);
    const { scraps } = await lib.listScraps();
    expect(scraps).toHaveLength(1);
    expect(scraps[0].usedIn.map((u) => u.title)).toEqual(['Song']);
  });

  it('keeps what another device changed since the scrap was read', async () => {
    const { lib } = setup();
    const s = newScrap('The last warm day', ['sad'], NOW);
    await lib.saveScrap(s, null);
    await lib.saveScrap(markUsed(editScrap(s, { text: 'Edited on the Mac' }, LATER), { id: 'x', title: 'Song' }, LATER), s);
    // The phone still has it as it was, and adds a tag.
    const written = await lib.saveScrap(editScrap(s, { tags: ['sad', 'title'] }, LATER), s);
    expect(written).toMatchObject({ text: 'Edited on the Mac', tags: ['sad', 'title'] });
    expect(written.usedIn.map((u) => u.songId)).toEqual(['x']);
    expect(await lib.loadScrap(s.id)).toEqual(written);
  });

  it('moves a recording in and deletes it with its scrap', async () => {
    const { lib, files } = setup();
    await files.writeText('/tmp/rec-1.caf', 'sound');
    const id = 'scrap1';
    const file = await lib.importScrapRecording(id, '/tmp/rec-1.caf');
    expect(file).toBe('scrap1.caf');
    expect(await files.readText(lib.scrapPath(file))).toBe('sound');
    expect(await files.exists('/tmp/rec-1.caf')).toBe(false);
    const s = { ...newScrap('', [], NOW, { file, duration: 1 }), id };
    await lib.saveScrap(s, null);
    await lib.deleteScrap(s);
    expect(await files.exists(lib.scrapPath(file))).toBe(false);
    expect((await lib.listScraps()).scraps).toEqual([]);
  });

  it('counts a scrap file it cannot read', async () => {
    const { lib, files } = setup();
    await files.writeText(lib.scrapPath('bad.json'), '{oops');
    await files.writeText(lib.scrapPath('bad.m4a'), 'sound');
    expect(await lib.listScraps()).toEqual({ scraps: [], unreadable: 1, found: [] });
  });
});

describe('moveSongs', () => {
  it('moves the rest when one song cannot be moved, and says why it could not', async () => {
    const files = new MemoryFiles();
    const cloud = new Library(files, '/cloud');
    const stuck = await cloud.saveSong(newSong('Still in iCloud', NOW), null);
    await cloud.saveSong(newSong('Here', NOW), null);
    await cloud.saveScrap(newScrap('A line', [], NOW), null);
    const move = files.move.bind(files);
    files.move = async (from, to) => {
      if (from.includes(stuck.id)) throw new Error('No room');
      return move(from, to);
    };
    const result = await moveSongs(files, '/cloud', '/device');
    expect(result).toMatchObject({ moved: 1, left: 0, failed: 1, error: new Error('No room') });
    const device = new Library(files, '/device');
    expect((await device.listSongs()).songs.map((s) => s.title)).toEqual(['Here']);
    expect((await device.listScraps()).scraps.map((s) => s.text)).toEqual(['A line']);
    // Going back puts them all together again.
    expect(await moveSongs(files, '/device', '/cloud')).toMatchObject({ moved: 1, failed: 0 });
    expect((await cloud.listSongs()).songs).toHaveLength(2);
    expect((await cloud.listScraps()).scraps).toHaveLength(1);
  });

  it('moves the rummage bin too, keeping a scrap already there', async () => {
    const files = new MemoryFiles();
    const device = new Library(files, '/device');
    const cloud = new Library(files, '/cloud');
    const a = newScrap('From the phone', [], NOW);
    const b = newScrap('Both', [], NOW);
    await device.saveScrap(a, null);
    await device.saveScrap(b, null);
    await files.writeText(device.scrapPath('rec.m4a'), 'sound');
    await cloud.saveScrap({ ...b, text: 'From the Mac' }, null);
    await moveSongs(files, '/device', '/cloud');
    // rec.m4a has no scrap of its own, so it's listed as one found (`listScraps`).
    expect((await cloud.listScraps()).scraps.map((s) => s.text).sort()).toEqual(['', 'From the Mac', 'From the phone']);
    expect(await files.readText(cloud.scrapPath('rec.m4a'))).toBe('sound');
    expect((await device.listScraps()).scraps.map((s) => s.text)).toEqual(['Both']);
  });

  it('moves every song and keeps one already there', async () => {
    const files = new MemoryFiles();
    const device = new Library(files, '/device');
    const cloud = new Library(files, '/cloud');
    const a = await device.saveSong(newSong('A', NOW), null);
    const b = await device.saveSong(newSong('B', NOW), null);
    await files.writeText(join('/device', a.id, 'audio', 'x.m4a'), 'sound');
    await device.deleteSong(b.id);
    const dup = await device.saveSong(newSong('Dup', NOW), null);
    await files.writeText(join('/cloud', dup.id, 'song.json'), '{"id":"' + dup.id + '","title":"From the Mac"}');
    expect(await moveSongs(files, '/device', '/cloud')).toEqual({ moved: 1, left: 1, failed: 0 });
    expect((await cloud.listSongs()).songs.map((s) => s.title).sort()).toEqual(['A', 'From the Mac']);
    expect(await files.readText(join('/cloud', a.id, 'audio', 'x.m4a'))).toBe('sound');
    expect((await cloud.deletedSongs()).songs.map((s) => s.title)).toEqual(['B']);
    expect((await device.listSongs()).songs.map((s) => s.title)).toEqual(['Dup']);
  });
});

describe('setlists in the library', () => {
  it('saves, lists and deletes them, and the song list leaves them out', async () => {
    const { lib } = setup();
    await lib.saveSong(newSong('A song', NOW), null);
    const first = await lib.saveSetlist(newSetlist('Friday', NOW), null);
    await lib.saveSetlist(newSetlist('Saturday', LATER), null);
    expect((await lib.listSetlists()).setlists.map((s) => s.name)).toEqual(['Saturday', 'Friday']);
    expect(await lib.listSongs()).toEqual({ songs: [expect.objectContaining({ title: 'A song' })], unreadable: 0 });
    await lib.deleteSetlist(first.id);
    expect((await lib.listSetlists()).setlists.map((s) => s.name)).toEqual(['Saturday']);
  });

  it("merges with another device's change made since it was loaded", async () => {
    const { lib } = setup();
    const base = await lib.saveSetlist({ ...newSetlist('Friday', NOW), songIds: ['a', 'b'] }, null);
    await lib.saveSetlist(addToSetlist(base, 'mac', LATER), base);
    const saved = await lib.saveSetlist(renameSetlist(base, 'Friday night', new Date(2026, 11, 11, 14)), base);
    expect(saved).toMatchObject({ name: 'Friday night', songIds: ['a', 'b', 'mac'] });
    expect(await lib.loadSetlist(base.id)).toEqual(saved);
  });

  it('move with the songs', async () => {
    const files = new MemoryFiles();
    const device = new Library(files, '/device');
    const cloud = new Library(files, '/cloud');
    await device.saveSetlist(newSetlist('Friday', NOW), null);
    await moveSongs(files, '/device', '/cloud');
    expect((await cloud.listSetlists()).setlists.map((s) => s.name)).toEqual(['Friday']);
    expect(await device.listSetlists()).toEqual({ setlists: [], unreadable: 0 });
  });
});

describe('albums in the library', () => {
  it('saves, lists and deletes them with their cover art, and the song list leaves them out', async () => {
    const { files, lib } = setup();
    await lib.saveSong(newSong('A song', NOW), null);
    const first = await lib.saveAlbum({ ...newAlbum(NOW), name: 'Kitchen Tapes' }, null);
    await lib.saveAlbum({ ...newAlbum(LATER), name: 'Second Winter' }, null);
    const cover = coverFile(first.id, NOW, 'jpg');
    await files.writeText('/tmp/picked.jpg', 'picture');
    await lib.importCover(cover, '/tmp/picked.jpg');
    const withCover = await lib.saveAlbum(editAlbum(first, { cover }, LATER), first);
    expect(await files.exists(lib.coverPath(cover))).toBe(true);
    expect(await files.exists('/tmp/picked.jpg')).toBe(false);
    expect((await lib.listAlbums()).albums.map((a) => a.name)).toEqual(['Kitchen Tapes', 'Second Winter']);
    expect(await lib.listSongs()).toEqual({ songs: [expect.objectContaining({ title: 'A song' })], unreadable: 0 });
    await lib.deleteAlbum(withCover);
    expect((await lib.listAlbums()).albums.map((a) => a.name)).toEqual(['Second Winter']);
    expect(await files.exists(lib.coverPath(cover))).toBe(false);
  });

  it("merges with another device's change made since it was loaded", async () => {
    const { lib } = setup();
    const base = await lib.saveAlbum({ ...newAlbum(NOW), songIds: ['a', 'b'] }, null);
    await lib.saveAlbum(addToAlbum(base, 'mac', LATER), base);
    const saved = await lib.saveAlbum(editAlbum(base, { name: 'Kitchen Tapes' }, new Date(2026, 11, 11, 14)), base);
    expect(saved).toMatchObject({ name: 'Kitchen Tapes', songIds: ['a', 'b', 'mac'] });
    expect(await lib.loadAlbum(base.id)).toEqual(saved);
  });

  it('move with the songs, cover art included', async () => {
    const files = new MemoryFiles();
    const device = new Library(files, '/device');
    const cloud = new Library(files, '/cloud');
    const album = { ...newAlbum(NOW), name: 'Kitchen Tapes', cover: 'x-cover-1.jpg' };
    await device.saveAlbum(album, null);
    await files.writeText(device.coverPath('x-cover-1.jpg'), 'picture');
    await moveSongs(files, '/device', '/cloud');
    expect((await cloud.listAlbums()).albums.map((a) => a.name)).toEqual(['Kitchen Tapes']);
    expect(await files.readText(cloud.coverPath('x-cover-1.jpg'))).toBe('picture');
    expect(await device.listAlbums()).toEqual({ albums: [], unreadable: 0 });
  });
});

describe('two devices and Finder', () => {
  it('refuses to save a song deleted on the other device, and never writes it back', async () => {
    const { lib, files } = setup();
    const s = await lib.saveSong(newSong('Gone', NOW), null);
    await files.writeText(lib.path(s.id, 'audio/t.m4a'), 'sound');
    await lib.deleteSong(s.id);
    await expect(lib.saveSong(editSong(s, { lyrics: 'typed on the Mac' }, LATER), s)).rejects.toBeInstanceOf(SongGoneError);
    expect(await files.exists(lib.folder(s.id))).toBe(false);
    const [deleted] = (await lib.deletedSongs()).songs;
    await lib.restoreSong(deleted.folder);
    expect(await files.readText(lib.path(s.id, 'audio/t.m4a'))).toBe('sound');
  });

  it('keeps both copies of a song deleted twice, each to bring back', async () => {
    const { lib, files } = setup();
    const s = await lib.saveSong(newSong('Twice', NOW), null);
    await files.writeText(lib.path(s.id, 'audio/t.m4a'), 'sound');
    await lib.deleteSong(s.id);
    // An older build saved it back without its recordings, and it was deleted again.
    await lib.saveSong(s, null);
    await lib.deleteSong(s.id);
    const { songs: deleted } = await lib.deletedSongs();
    expect(deleted).toHaveLength(2);
    const back: string[] = [];
    for (const d of deleted) back.push(await lib.restoreSong(d.folder));
    const { songs } = await lib.listSongs();
    expect(songs).toHaveLength(2);
    // The ids they came back under, not their folders' names.
    expect(back.sort()).toEqual(songs.map((x) => x.id).sort());
    expect(new Set(songs.map((x) => x.id)).size).toBe(2);
    const withSound = await Promise.all(songs.map((x) => files.readText(lib.path(x.id, 'audio/t.m4a'))));
    expect(withSound).toContain('sound');
  });

  it('counts a deleted song that can’t be read, and leaves a loose file out', async () => {
    const { lib, files } = setup();
    const s = await lib.saveSong(newSong('Gone', NOW), null);
    await lib.deleteSong(s.id);
    const trash = lib.folder(s.id).replace(s.id, 'Recently Deleted');
    await files.writeText(join(trash, 'half1', 'audio', 't.m4a'), 'sound');
    await files.writeText(join(trash, 'loose.m4a'), 'sound');
    const { songs, unreadable } = await lib.deletedSongs();
    expect(songs.map((x) => x.title)).toEqual(['Gone']);
    expect(unreadable).toEqual(['half1']);
  });

  it('puts a song folder renamed in Finder back under its id, so it still opens', async () => {
    const { lib, files } = setup();
    const s = await lib.saveSong(newSong('Renamed', NOW), null);
    await files.move(lib.folder(s.id), join(ROOT, 'My good song'));
    // A name with a dot is a loose file, not a folder; this one has none.
    await files.move(join(ROOT, 'My good song'), join(ROOT, 'My good song copy'));
    const { songs, unreadable } = await lib.listSongs();
    expect(unreadable).toBe(0);
    expect(songs.map((x) => x.id)).toEqual([s.id]);
    expect((await lib.loadSong(s.id))!.title).toBe('Renamed');
  });

  it('makes a folder duplicated in Finder a song of its own', async () => {
    const { lib, files } = setup();
    const s = await lib.saveSong(newSong('Twin', NOW), null);
    await files.writeText(lib.path(s.id, 'audio/t.m4a'), 'sound');
    for (const f of ['song.json', 'audio/t.m4a']) await files.writeText(join(ROOT, 'Twin copy', f), (await files.readText(lib.path(s.id, f)))!);
    const { songs } = await lib.listSongs();
    expect(songs).toHaveLength(2);
    const other = songs.find((x) => x.id !== s.id)!;
    expect(await lib.loadSong(other.id)).not.toBeNull();
    expect(await files.readText(lib.path(other.id, 'audio/t.m4a'))).toBe('sound');
    expect((await lib.listSongs()).songs).toHaveLength(2);
  });

  it("doesn't count a loose file in the songs folder as a song still downloading", async () => {
    const { lib, files } = setup();
    await lib.saveSong(newSong('A', NOW), null);
    await files.writeText(join(ROOT, 'demo.m4a'), 'sound');
    await files.writeText(join(ROOT, 'notes.txt'), 'words');
    expect((await lib.listSongs()).unreadable).toBe(0);
  });

  it('merges versions iCloud kept aside as conflicts when the song is loaded, and resolves them', async () => {
    const { lib, files } = setup();
    const s = await lib.saveSong(newSong('Plane', NOW), null);
    const onPlane = addTake(editSong(s, { key: 'D' }, NOW), { id: 'p', file: 'audio/p.m4a', name: 'On the plane', duration: 3, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
    await lib.saveSong(editSong(s, { notes: 'From the Mac' }, LATER), s);
    const path = join(lib.folder(s.id), 'song.json');
    files.conflictData.set(path, [JSON.stringify(onPlane)]);
    const loaded = (await lib.loadSong(s.id))!;
    expect(loaded.takes.map((t) => t.id)).toEqual(['p']);
    expect(loaded.notes).toBe('From the Mac');
    expect(await files.conflicts(path)).toEqual([]);
    expect((await lib.loadSong(s.id))!.takes).toHaveLength(1);
  });

  it('takes away a new song left untouched, and keeps one changed since', async () => {
    const { lib } = setup();
    const empty = await lib.saveSong(newSong('', NOW), null);
    expect(await lib.discardIfUntouched(empty.id)).toBe(true);
    expect(await lib.loadSong(empty.id)).toBeNull();
    const named = await lib.saveSong(newSong('', NOW), null);
    await lib.saveSong(editSong(named, { status: 'writing' }, LATER), named);
    expect(await lib.discardIfUntouched(named.id)).toBe(false);
    expect(await lib.loadSong(named.id)).not.toBeNull();
  });

  it("keeps an untouched-looking song that has a recording in its folder", async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('', NOW), null);
    await files.writeText('/tmp/rec.m4a', 'audio');
    // The file has moved in, but the save that lists it as a take hasn't been written.
    await lib.importRecording(song.id, '/tmp/rec.m4a', 3, 'Take 1', NOW);
    expect(await lib.discardIfUntouched(song.id)).toBe(false);
    expect(await lib.loadSong(song.id)).not.toBeNull();
  });

  it("won't move a recording into a song that was deleted meanwhile", async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Gone', NOW), null);
    await lib.deleteSong(song.id);
    await files.writeText('/tmp/rec.m4a', 'audio');
    await expect(lib.importRecording(song.id, '/tmp/rec.m4a', 3, 'Take 1', NOW)).rejects.toBeInstanceOf(SongGoneError);
    // Still where the engine left it, for the caller to keep somewhere else.
    expect(await files.readText('/tmp/rec.m4a')).toBe('audio');
    expect(await files.exists(lib.folder(song.id))).toBe(false);
  });
});

describe('recordings with no scrap', () => {
  it('lists a recording whose details never saved as a scrap found in the bin', async () => {
    const { lib, files } = setup();
    const id = (await import('../../src/core/id')).newId(NOW);
    await files.writeText(lib.scrapPath(`${id}.m4a`), 'sound');
    const { scraps, found } = await lib.listScraps();
    expect(found.map((s) => s.audio)).toEqual([`${id}.m4a`]);
    expect(scraps).toHaveLength(1);
    expect(found[0].createdAt).toBe(NOW.toISOString());
  });

  it('reads a scrap as its file has it now, and null once it is gone', async () => {
    const { lib } = setup();
    const s = newScrap('A line', [], NOW);
    await lib.saveScrap(s, null);
    await lib.saveScrap(markUsed(s, { id: 'song', title: 'Porch Light' }, LATER), null);
    expect((await lib.loadScrap(s.id))!.usedIn.map((u) => u.songId)).toEqual(['song']);
    await lib.deleteScrap(s);
    expect(await lib.loadScrap(s.id)).toBeNull();
  });

  it('moves recordings left in the temporary folder into the bin, and nothing else', async () => {
    const { lib, files } = setup();
    for (const n of ['take-ABC-1.m4a', 'take-DEF.caf', 'pass-1.m4a', 'synth-2.m4a', 'Exports']) await files.writeText(join('/tmp', n), 'sound');
    const moved = await lib.rescueRecordings('/tmp', await files.list('/tmp'), NOW);
    expect(moved).toHaveLength(2);
    expect(await files.list('/tmp')).toEqual(expect.arrayContaining(['pass-1.m4a', 'synth-2.m4a', 'Exports']));
    expect((await lib.listScraps()).found.map((s) => s.audio).sort()).toEqual([...moved].sort());
  });
});

describe('recordings cut off by a crash', () => {
  const note = (target: object) => JSON.stringify({ version: 1, target, startedAt: NOW.toISOString() });

  it('puts a recording in its song’s folder, where it is offered back as a stray', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Porch Light', NOW), null);
    await files.writeText(join('/tmp', 'take-A.caf'), 'sound');
    await files.writeText(join('/tmp', 'take-A.json'), note({ kind: 'song', songId: song.id }));
    const moved = await lib.rescueRecordings('/tmp', await files.list('/tmp'), NOW);
    expect(moved).toEqual([]);
    expect(await files.list('/tmp')).toEqual([]);
    const strays = await lib.strayRecordings(song);
    expect(strays).toHaveLength(1);
    expect(strays[0]).toMatch(/^audio\/recovered-.*\.caf$/);
    expect(await files.readText(lib.path(song.id, strays[0]))).toBe('sound');
  });

  it('puts it in the bin when its song is gone, or the note is, or it was a scrap', async () => {
    const { lib, files } = setup();
    await files.writeText(join('/tmp', 'take-A.caf'), 'a');
    await files.writeText(join('/tmp', 'take-A.json'), note({ kind: 'song', songId: 'deleted-elsewhere' }));
    await files.writeText(join('/tmp', 'take-B.caf'), 'b');
    await files.writeText(join('/tmp', 'take-C.caf'), 'c');
    await files.writeText(join('/tmp', 'take-C.json'), note({ kind: 'scraps' }));
    const moved = await lib.rescueRecordings('/tmp', await files.list('/tmp'), NOW);
    expect(moved).toHaveLength(3);
    expect(await files.list('/tmp')).toEqual([]);
  });

  it('keeps the .caf and drops a half-written .m4a of the same recording', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Porch Light', NOW), null);
    for (const n of ['take-A.caf', 'take-A.m4a']) await files.writeText(join('/tmp', n), n);
    await files.writeText(join('/tmp', 'take-A.json'), note({ kind: 'song', songId: song.id }));
    await lib.rescueRecordings('/tmp', await files.list('/tmp'), NOW);
    const [stray] = await lib.strayRecordings(song);
    expect(await files.readText(lib.path(song.id, stray))).toBe('take-A.caf');
    expect(await files.list('/tmp')).toEqual([]);
  });

  it('keeps every input of a recording together, in the song its one note names', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Porch Light', NOW), null);
    for (const n of ['take-A-ch1.caf', 'take-A-ch3.caf', 'take-A-ch5-6.m4a']) await files.writeText(join('/tmp', n), n);
    await files.writeText(join('/tmp', 'take-A.json'), note({ kind: 'song', songId: song.id }));
    const moved = await lib.rescueRecordings('/tmp', await files.list('/tmp'), NOW);
    expect(moved).toEqual([]);
    expect(await files.list('/tmp')).toEqual([]);
    const strays = await lib.strayRecordings(song);
    expect(strays.map((f) => /-ch[\d-]+\.\w+$/.exec(f)?.[0]).sort()).toEqual(['-ch1.caf', '-ch3.caf', '-ch5-6.m4a']);
    // One id for the lot, so they read as one recording.
    expect(new Set(strays.map((f) => f.replace(/-ch[\d-]+\.\w+$/, ''))).size).toBe(1);
    expect(await files.readText(lib.path(song.id, strays.find((f) => f.endsWith('-ch3.caf'))!))).toBe('take-A-ch3.caf');
  });

  it('puts every input in the bin together when the song is gone', async () => {
    const { lib, files } = setup();
    for (const n of ['take-A-ch1.caf', 'take-A-ch2.caf']) await files.writeText(join('/tmp', n), n);
    await files.writeText(join('/tmp', 'take-A.json'), note({ kind: 'song', songId: 'deleted-elsewhere' }));
    const moved = await lib.rescueRecordings('/tmp', await files.list('/tmp'), NOW);
    expect(moved).toHaveLength(2);
    expect(new Set(moved).size).toBe(2);
    expect(await files.list('/tmp')).toEqual([]);
  });

  it('removes a note whose recording finished normally, and leaves everything else alone', async () => {
    const { lib, files } = setup();
    await files.writeText(join('/tmp', 'take-A.json'), note({ kind: 'scraps' }));
    await files.writeText(join('/tmp', 'pass-1.m4a'), 'cut');
    await lib.rescueRecordings('/tmp', await files.list('/tmp'), NOW);
    expect(await files.list('/tmp')).toEqual(['pass-1.m4a']);
  });
});

describe('ear training progress', () => {
  it('starts from nothing, and keeps the other device’s answers when saving', async () => {
    const { lib } = setup();
    expect(await lib.loadEarProgress()).toEqual(NO_PROGRESS);
    const mac = recordAnswer(NO_PROGRESS, 'notes', 0, true, NOW, 'mac').progress;
    await lib.saveEarProgress(mac);
    const phone = recordAnswer(NO_PROGRESS, 'chords', 0, false, LATER, 'phone').progress;
    const saved = await lib.saveEarProgress(phone);
    expect(saved.answers.map((a) => a.id)).toEqual(['mac', 'phone']);
    expect(await lib.loadEarProgress()).toEqual(saved);
  });

  it("isn't taken for a song that hasn't downloaded", async () => {
    const { lib } = setup();
    await lib.saveEarProgress(NO_PROGRESS);
    expect(await lib.listSongs()).toMatchObject({ songs: [], unreadable: 0 });
  });

  it('reads a damaged file as the start', async () => {
    const { lib, files } = setup();
    await files.makeDir(join(ROOT, 'Ear training'));
    await files.writeText(join(ROOT, 'Ear training', 'progress.json'), '{nope');
    expect(await lib.loadEarProgress()).toEqual(NO_PROGRESS);
  });

  it('moves with the songs', async () => {
    const files = new MemoryFiles();
    const device = new Library(files, '/device');
    const cloud = new Library(files, '/cloud');
    await device.saveEarProgress(recordAnswer(NO_PROGRESS, 'notes', 0, true, NOW, 'a').progress);
    await moveSongs(files, '/device', '/cloud');
    expect((await cloud.loadEarProgress()).answers.map((a) => a.id)).toEqual(['a']);
    expect(await device.loadEarProgress()).toEqual(NO_PROGRESS);
  });
});

describe('saving over what the other device saved', () => {
  const take = (id: string) => ({ id, file: `audio/${id}.m4a`, name: id, duration: 4, recordedAt: NOW.toISOString(), starred: false, note: '' });

  it("still merges with the file when the versions iCloud kept aside can't be settled", async () => {
    const { lib, files } = setup();
    const base = await lib.saveSong(newSong('Song', NOW), null);
    const path = join(lib.folder(base.id), 'song.json');
    // The other device saved a new take, and iCloud kept a third version aside.
    await files.writeText(path, JSON.stringify(addTake(base, take('theirs'), LATER)));
    files.conflictData.set(path, [JSON.stringify(editSong(base, { notes: 'kept aside' }, NOW))]);
    files.resolveConflicts = async () => {
      throw new Error('coordination failed');
    };
    const written = await lib.saveSong(editSong(base, { lyrics: 'mine' }, LATER), base);
    expect(written.lyrics).toBe('mine');
    expect(written.takes.map((t) => t.id)).toEqual(['theirs']);
    // Still there for the next read to merge in.
    expect(await files.conflicts(path)).toHaveLength(1);
  });

  it('writes over a file that is no longer a song', async () => {
    const { lib, files } = setup();
    const base = await lib.saveSong(newSong('Song', NOW), null);
    await files.writeText(join(lib.folder(base.id), 'song.json'), '{"id": "x", "takes": [');
    const written = await lib.saveSong(editSong(base, { lyrics: 'mine' }, LATER), base);
    expect((await lib.loadSong(base.id))?.lyrics).toBe('mine');
    expect(written.lyrics).toBe('mine');
  });
});

describe('lyrics changed on two devices', () => {
  const pathOf = (id: string) => `${ROOT}/${id}/song.json`;

  it('keeps a verse from the phone when the Mac saves a word it fixed', async () => {
    const { files, lib } = setup();
    const base = await lib.saveSong(editSong(newSong('X', NOW), { lyrics: 'line one' }, NOW), null);
    await lib.saveSong(editSong(base, { lyrics: 'line one\nA whole verse' }, LATER), base);
    const mac = await new Library(files, ROOT).saveSong(editSong(base, { lyrics: 'line one!' }, LATER), base);
    expect(mac.lyrics).toBe('line one!\nA whole verse');
    expect((await lib.loadSong(base.id))!.lyrics).toBe(mac.lyrics);
  });

  it("puts the other device's lyrics in History when both changed the same line", async () => {
    const { files, lib } = setup();
    const base = await lib.saveSong(editSong(newSong('X', NOW), { lyrics: 'line one\nline two' }, NOW), null);
    await lib.saveSong(editSong(base, { lyrics: 'line one\nfrom the phone' }, LATER), base);
    const mac = await new Library(files, ROOT).saveSong(editSong(base, { lyrics: 'line one\nfrom the Mac' }, LATER), base);
    expect(mac.lyrics).toBe('line one\nfrom the Mac');
    expect((await lib.lyricsVersions(base.id)).map((v) => v.lyrics)).toEqual(['line one\nfrom the phone', 'line one\nline two']);
  });

  it('saves the song when History can not be written', async () => {
    const { files, lib } = setup();
    const base = await lib.saveSong(editSong(newSong('X', NOW), { lyrics: 'one' }, NOW), null);
    await lib.saveSong(editSong(base, { lyrics: 'phone' }, LATER), base);
    const write = files.writeText.bind(files);
    files.writeText = async (path, text) => {
      if (path.includes('/lyrics/')) throw new Error('no room');
      return write(path, text);
    };
    expect((await lib.saveSong(editSong(base, { lyrics: 'mac' }, LATER), base)).lyrics).toBe('mac');
    expect(files.data.get(pathOf(base.id))).toContain('mac');
  });
});

describe('files a newer Tinpan wrote', () => {
  const edit = (files: MemoryFiles, path: string, fn: (raw: any) => void) => {
    const raw = JSON.parse(files.data.get(path)!);
    fn(raw);
    files.data.set(path, JSON.stringify(raw, null, 2));
  };

  it('keep what this version does not know when a song is changed here', async () => {
    const { files, lib } = setup();
    const { id } = await lib.saveSong(newSong('X', NOW), null);
    const path = `${ROOT}/${id}/song.json`;
    edit(files, path, (raw) => Object.assign(raw, { mood: 'blue', status: 'released' }));
    const loaded = (await lib.loadSong(id))!;
    await lib.saveSong(editSong(loaded, { title: 'Y' }, LATER), loaded);
    expect(JSON.parse(files.data.get(path)!)).toMatchObject({ title: 'Y', mood: 'blue', status: 'released' });
  });

  it('keep it through a conflict iCloud set aside, a folder copied in Finder and a restore', async () => {
    const { files, lib } = setup();
    const { id } = await lib.saveSong(newSong('X', NOW), null);
    const path = `${ROOT}/${id}/song.json`;
    edit(files, path, (raw) => (raw.mood = 'blue'));
    files.conflictData.set(path, [JSON.stringify({ ...JSON.parse(files.data.get(path)!), mood: undefined, weather: 'rain', notes: 'Capo 2', updatedAt: LATER.toISOString() })]);
    expect((await lib.loadSong(id))!.notes).toBe('Capo 2');
    expect(JSON.parse(files.data.get(path)!)).toMatchObject({ mood: 'blue', weather: 'rain', notes: 'Capo 2' });

    files.data.set(`${ROOT}/${id} copy/song.json`, files.data.get(path)!);
    const copy = (await lib.listSongs()).songs.find((s) => s.id !== id)!;
    expect(JSON.parse(files.data.get(`${ROOT}/${copy.id}/song.json`)!)).toMatchObject({ id: copy.id, mood: 'blue' });

    await lib.deleteSong(id);
    files.data.set(path, files.data.get(`${ROOT}/Recently Deleted/${id}/song.json`)!);
    const back = await lib.restoreSong(id);
    expect(back).not.toBe(id);
    expect(JSON.parse(files.data.get(`${ROOT}/${back}/song.json`)!)).toMatchObject({ id: back, mood: 'blue' });
  });

  it('are not written over when their shape is newer', async () => {
    const { files, lib } = setup();
    const { id } = await lib.saveSong(newSong('X', NOW), null);
    const path = `${ROOT}/${id}/song.json`;
    edit(files, path, (raw) => (raw.version = 2));
    const before = files.data.get(path);
    files.conflictData.set(path, [before!]);
    const loaded = (await lib.loadSong(id))!;
    await expect(lib.saveSong(editSong(loaded, { title: 'Y' }, LATER), loaded)).rejects.toThrow(NewerSongError);
    expect(files.data.get(path)).toBe(before);
    expect(files.conflictData.get(path)).toHaveLength(1);
  });

  it('keep what this version does not know in scraps, setlists, albums and ear training', async () => {
    const { files, lib } = setup();
    const scrap = await lib.saveScrap(newScrap('hook', [], NOW), null);
    const setlist = await lib.saveSetlist(newSetlist('Gig', NOW), null);
    const album = await lib.saveAlbum(newAlbum(NOW), null);
    await lib.saveEarProgress(NO_PROGRESS);
    const paths = [`${ROOT}/Scraps/${scrap.id}.json`, `${ROOT}/Setlists/${setlist.id}.json`, `${ROOT}/Albums/${album.id}.json`, `${ROOT}/Ear training/progress.json`];
    for (const p of paths) edit(files, p, (raw) => (raw.later = { a: 1 }));
    await lib.saveScrap(editScrap(scrap, { text: 'hook two' }, LATER), scrap);
    await lib.saveSetlist(renameSetlist(setlist, 'Gig two', LATER), setlist);
    await lib.saveAlbum(editAlbum(album, { name: 'LP' }, LATER), album);
    await lib.saveEarProgress(recordAnswer(NO_PROGRESS, 'notes', 0, true, LATER, 'a1').progress);
    for (const p of paths) expect(JSON.parse(files.data.get(p)!).later, p).toEqual({ a: 1 });
  });
});

describe("a song's rooms", () => {
  const file = async (files: MemoryFiles, name: string) => {
    await files.writeText(`/tmp/${name}`, name);
    return `/tmp/${name}`;
  };

  it('are kept in their own folder, and are never offered back as stray recordings', async () => {
    const { lib, files } = setup();
    const song = await lib.saveSong(newSong('Song', NOW), null);
    const kept = await lib.importRoom(song.id, await file(files, 'take.m4a'), 'stair', 2);
    expect(kept).toBe('rooms/stair-2.m4a');
    expect(await files.exists(lib.path(song.id, kept))).toBe(true);
    expect(await lib.strayRecordings(song)).toEqual([]);
    await expect(lib.importRoom('gone', await file(files, 'x.m4a'), 'stair', 1)).rejects.toThrow(SongGoneError);
  });

  it('are cleared only once nothing names them and they are a month old', async () => {
    const { lib, files } = setup();
    const id = newId(NOW);
    const song = await lib.saveSong(newSong('Song', NOW), null);
    const kept = await lib.importRoom(song.id, await file(files, 'a.m4a'), id, 1);
    const named = addTrack(song, { ...newTrack('Vocal', NOW), rooms: [{ ...recordedRoom(id), passes: [{ file: kept, start: 0, db: 0 }] }] }, NOW);
    const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
    await lib.clearOldRooms(named, days(90));
    await lib.clearOldRooms(song, days(29));
    expect(await files.exists(lib.path(song.id, kept))).toBe(true);
    await lib.clearOldRooms(song, days(31));
    expect(await files.exists(lib.path(song.id, kept))).toBe(false);
  });
});
