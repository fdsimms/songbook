import { describe, expect, it } from 'vitest';
import { TOOLS, type Context } from '../../mcp/src/tools';
import { Library, MemoryFiles } from '../../src/core/library';
import { newGuitar } from '../../src/core/guitar';
import { soundFromTrack } from '../../src/core/savedSounds';
import { newScrap } from '../../src/core/scraps';
import { addTake, addTrack, editSong, editTrack, newSong, newTrack, takeToNewTrack } from '../../src/core/song';
import { emptyTab, writeFret } from '../../src/core/tab';
import type { Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);
const tool = (name: string) => TOOLS.find((t) => t.name === name)!;

const TAKE: Take = { id: 't1', file: 'audio/t1.m4a', name: 'Take 1', duration: 30, recordedAt: NOW.toISOString(), starred: false, note: '' };

async function setup() {
  const files = new MemoryFiles();
  const library = new Library(files, '/songs');
  let song = editSong(newSong('Porch Light', NOW), { lyrics: '[G]Hello [C]there', key: 'G' }, NOW);
  song = addTake(song, TAKE, NOW);
  const saved = await library.saveSong(song, null);
  const ctx: Context = { library, now: LATER };
  return { library, files, ctx, id: saved.id };
}

describe('the tool list', () => {
  it('has no tool that takes lyrics or lines, apart from import_song, which files the owner\'s own paste', () => {
    for (const t of TOOLS) for (const name of Object.keys(t.input)) expect(name).not.toMatch(/lyric|line|word|chord|verse|chorus/i);
  });

  it('lets free words in only through these inputs, so adding one is a decision', () => {
    const text = TOOLS.flatMap((t) => Object.entries(t.input).filter(([, i]) => i.kind === 'text').map(([n]) => `${t.name}.${n}`)).sort();
    expect(text).toEqual(['add_section.name', 'add_take_mark.text', 'add_work_item.text', 'import_scrap.pasted', 'import_scrap.tags', 'import_song.pasted', 'import_song.title', 'rename_track.name', 'save_album.name', 'save_setlist.name', 'tag_scrap.tags', 'update_section.name', 'update_song_details.artist', 'update_song_details.key', 'update_song_details.originalKey', 'update_song_details.title', 'update_take.name', 'update_take.note', 'update_take_mark.text'].sort());
  });

  it('keeps free words out of read tools', () => {
    for (const t of TOOLS.filter((x) => !x.write)) for (const i of Object.values(t.input)) expect(i.kind).not.toBe('text');
  });

  it('says which tools can take away or replace something, so a client can ask first', () => {
    expect(TOOLS.filter((t) => t.destructive).map((t) => t.name).sort()).toEqual(['delete_section', 'save_album', 'save_setlist', 'tag_scrap', 'trash_song', 'update_take_mark']);
    for (const t of TOOLS.filter((x) => x.destructive)) expect(t.write).toBe(true);
  });

  it('has unique names', () => {
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length);
  });
});

describe('reading', () => {
  it('lists, gets and searches songs', async () => {
    const { ctx, id } = await setup();
    expect(await tool('list_songs').run(ctx, {})).toMatchObject({ songs: [{ id, title: 'Porch Light', firstLine: 'Hello there' }] });
    expect(await tool('get_song').run(ctx, { id })).toMatchObject({ lyrics: '[G]Hello [C]there', takes: [{ id: 't1', name: 'Take 1' }], tuning: 'Standard', tuningStrings: 'E A D G B E' });
    expect(await tool('search_songs').run(ctx, { query: 'hello' })).toEqual({ songs: [expect.objectContaining({ id })] });
    expect(await tool('search_songs').run(ctx, { query: 'zebra' })).toEqual({ songs: [] });
  });

  it('reads the tab of a song as text, bar by bar, and leaves out a track with none', async () => {
    const { library, ctx, id } = await setup();
    let song = takeToNewTrack({ ...(await library.loadSong(id))!, bpm: 120, beatsPerBar: 4, capo: 2 }, 't1', NOW);
    const trackId = song.tracks[0].id;
    let tab = writeFret({ ...emptyTab(), on: true }, song, 0, 0, 5, 3, NOW);
    tab = writeFret(tab, song, 1, 2, 0, 0, NOW);
    song = editTrack(song, trackId, { tab }, NOW);
    await library.saveSong(song, null);
    const r = (await tool('get_tab').run(ctx, { id })) as { tuning: string; strings: string; capo: number; tracks: { id: string; shownOnTracksTab: boolean; bars: { bar: number; tab: string }[] }[] };
    expect(r).toMatchObject({ tuning: 'Standard', strings: 'E A D G B e', capo: 2 });
    expect(r.tracks).toHaveLength(1);
    expect(r.tracks[0]).toMatchObject({ id: trackId, shownOnTracksTab: true });
    expect(r.tracks[0].bars.map((b) => b.bar)).toEqual([1, 2]);
    expect(r.tracks[0].bars[0].tab.split('\n')[0]).toBe('e|--3-----------------------------|');
  });

  it('says how to fix an unknown id', async () => {
    const { ctx } = await setup();
    await expect(tool('get_song').run(ctx, { id: 'nope' })).rejects.toThrow('list_songs');
  });

  it("refuses an id that would leave the songs folder", async () => {
    const { ctx, files } = await setup();
    // A file beside the songs folder, at the path built from such an id.
    await files.writeText('/songs/../elsewhere/song.json', JSON.stringify(newSong('Not in the library', NOW)));
    await expect(tool('get_song').run(ctx, { id: '../elsewhere' })).rejects.toThrow('is not a song id');
    await expect(tool('update_song_details').run(ctx, { id: '../elsewhere', title: 'Changed' })).rejects.toThrow('is not a song id');
    await expect(tool('check_song').run(ctx, { id: 'a/b' })).rejects.toThrow('list_songs');
    await expect(tool('tag_scrap').run(ctx, { id: '../Setlists/x', tags: [] })).rejects.toThrow('is not a scrap id');
    await expect(tool('tag_scrap').run(ctx, { id: '..', tags: [] })).rejects.toThrow('list_scraps');
  });

  it("changes nothing when it lists or searches, even with a folder renamed in Finder", async () => {
    const { ctx, library, files, id } = await setup();
    const copy = editSong(newSong('Copied in Finder', NOW), { lyrics: 'Hello again' }, NOW);
    await files.writeText('/songs/Porch Light copy/song.json', JSON.stringify(copy));
    const before = new Map(files.data);
    expect(await tool('list_songs').run(ctx, {})).toMatchObject({ songs: [{ id }], unreadable: 1 });
    expect(await tool('search_songs').run(ctx, { query: 'hello' })).toEqual({ songs: [expect.objectContaining({ id })], unreadable: 1, note: expect.stringContaining('1 song file couldn') });
    expect(new Map(files.data)).toEqual(before);
    // The app's own list puts the folder right, and then it's found.
    expect((await library.listSongs()).songs.map((s) => s.title).sort()).toEqual(['Copied in Finder', 'Porch Light']);
  });

  it('checks a song', async () => {
    const { ctx, id } = await setup();
    expect(await tool('check_song').run(ctx, { id })).toEqual({ title: 'Porch Light', findings: [] });
  });

  it('lists scraps, filtered by tag', async () => {
    const { ctx, library } = await setup();
    await library.saveScrap(newScrap('a loose line', ['sad'], NOW), null);
    await library.saveScrap(newScrap('another', ['happy'], NOW), null);
    const r = (await tool('list_scraps').run(ctx, { tag: '#sad' })) as { scraps: { text: string }[] };
    expect(r.scraps.map((s) => s.text)).toEqual(['a loose line']);
  });

  it('says which guitar sound a recorded scrap plays with', async () => {
    const { ctx, library } = await setup();
    const crunch = newGuitar(NOW).song.tracks[1];
    const riff = newScrap('riff', [], NOW, { file: 'riff.m4a', duration: 14.2 });
    await library.saveScrap({ ...riff, sound: soundFromTrack(crunch, 'abc', crunch.name, NOW).sound }, null);
    const r = (await tool('list_scraps').run(ctx, {})) as { scraps: { recording: unknown }[] };
    expect(r.scraps[0].recording).toEqual({ seconds: 14, guitarSound: 'Crunch' });
  });
});

describe('writing', () => {
  it('changes details without touching the lyrics', async () => {
    const { ctx, library, id } = await setup();
    await tool('update_song_details').run(ctx, { id, title: 'Porch Light 2', status: 'demo', key: 'D', bpm: 96, capo: 2 });
    const song = (await library.loadSong(id))!;
    expect(song).toMatchObject({ title: 'Porch Light 2', status: 'demo', key: 'D', bpm: 96, capo: 2, lyrics: '[G]Hello [C]there' });
  });

  it('refuses what the app would not accept, and says how to fix it', async () => {
    const { ctx, id, library } = await setup();
    const run = (args: Record<string, unknown>) => tool('update_song_details').run(ctx, { id, ...args });
    await expect(run({})).rejects.toThrow('Nothing to change');
    await expect(run({ status: 'finished' })).rejects.toThrow('idea, writing, demo, done');
    await expect(run({ key: 'H' })).rejects.toThrow('"G", "F#m" or "Bb"');
    await expect(run({ bpm: 5 })).rejects.toThrow('from 20 to 300');
    // The same limits as the app's Tempo field: a tempo the metronome won't take isn't written.
    await expect(run({ bpm: 301 })).rejects.toThrow('from 20 to 300');
    await run({ bpm: 300 });
    expect((await library.loadSong(id))?.bpm).toBe(300);
    await expect(run({ capo: 12 })).rejects.toThrow('0 to 11');
    await expect(run({ title: '  ' })).rejects.toThrow('needs a title');
    await expect(run({ tuning: 'Drop Q' })).rejects.toThrow('Standard, Drop D');
  });

  it('sets the time signature and an odd meter\'s grouping, and refuses one the app has no choice for', async () => {
    const { ctx, id, library } = await setup();
    const run = (args: Record<string, unknown>) => tool('update_song_details').run(ctx, { id, ...args });
    expect(await run({ timeSignature: '7/8', beatGrouping: '3+2+2' })).toMatchObject({ timeSignature: '7/8', beatGrouping: '3+2+2' });
    expect(await library.loadSong(id)).toMatchObject({ beatsPerBar: 7, beatUnit: 8, grouping: [3, 2, 2] });
    // The signature's own grouping is stored as none, as the app stores it.
    await run({ beatGrouping: '2+2+3' });
    expect((await library.loadSong(id))?.grouping).toBeUndefined();
    await expect(run({ timeSignature: '7/5' })).rejects.toThrow('"4/4" or "7/8"');
    await expect(run({ timeSignature: '17/4' })).rejects.toThrow('1 to 16 beats');
    await expect(run({ beatGrouping: '4+3' })).rejects.toThrow('one of');
    await expect(run({ timeSignature: '4/4', beatGrouping: '2+2' })).rejects.toThrow('has no grouping to choose');
    expect((await library.loadSong(id))?.beatsPerBar).toBe(7);
  });

  it('keeps the pulse the song is felt in when only the time signature changes, as the app does', async () => {
    const { ctx, id, library } = await setup();
    const run = (args: Record<string, unknown>) => tool('update_song_details').run(ctx, { id, ...args });
    // 12/8 at 150 dotted quarters is 450 eighths; in 4/4 that's 150 quarter notes, and back.
    // The result says the tempo the way the phone shows it, in dotted quarters.
    expect(await run({ timeSignature: '12/8', bpm: 450 })).toMatchObject({ bpm: 450, tempo: '150 BPM (dotted quarter)' });
    expect((await library.loadSong(id))?.bpm).toBe(450);
    await run({ timeSignature: '4/4' });
    expect((await library.loadSong(id))?.bpm).toBe(150);
    await run({ timeSignature: '6/8' });
    expect((await library.loadSong(id))?.bpm).toBe(450);
    await expect(run({ timeSignature: '4/4', bpm: 450 })).rejects.toThrow('from 20 to 300');
  });

  it('refuses a bar 1 or tempo that would put a pickup Keys note before the song starts, as the phone does', async () => {
    const { ctx, id, library } = await setup();
    const loaded = (await library.loadSong(id))!;
    // Bar 1 at 1 s at 120, with a Keys note at the start: two beats of pickup.
    const keys = { ...newTrack('Keys', NOW), notes: { notes: [{ id: 'n', pitch: 60, start: 0, length: 0.25, velocity: 100 }] } };
    await library.saveSong({ ...addTrack(loaded, keys, NOW), bpm: 120, barOne: 1 }, loaded);
    const run = (args: Record<string, unknown>) => tool('update_song_details').run(ctx, { id, ...args });
    await expect(run({ barOne: 0.5 })).rejects.toThrow('Moving bar 1 there would put 1 Keys note before the song starts.');
    await expect(run({ bpm: 60 })).rejects.toThrow('That tempo would put 1 Keys note before the song starts.');
    expect((await library.loadSong(id))?.barOne).toBe(1);
    await run({ barOne: 2 });
    expect((await library.loadSong(id))?.tracks.find((t) => t.notes)?.notes?.notes[0].start).toBeCloseTo(1);
  });

  it('has to be told what a new tempo does with the recordings, when it makes a difference', async () => {
    const { ctx, id, library } = await setup();
    const loaded = (await library.loadSong(id))!;
    const placed = takeToNewTrack({ ...loaded, bpm: 120, beatsPerBar: 4 }, 't1', NOW);
    const at4 = { ...placed, tracks: placed.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, start: 4 })) })) };
    await library.saveSong(at4, loaded);
    const run = (args: Record<string, unknown>) => tool('update_song_details').run(ctx, { id, ...args });
    const start = async () => (await library.loadSong(id))!.tracks[0].clips[0].start;
    await expect(run({ bpm: 100 })).rejects.toThrow('recordings: "move" or "stay"');
    await run({ bpm: 100, recordings: 'stay' });
    expect(await start()).toBe(4);
    await run({ bpm: 120, recordings: 'stay' });
    await run({ bpm: 100, recordings: 'move' });
    expect(await start()).toBeCloseTo(4.8);
    await expect(run({ recordings: 'move' })).rejects.toThrow('only goes with a new tempo');
    await expect(run({ bpm: 90, recordings: 'yes' })).rejects.toThrow('has to be "move" or "stay"');
  });

  it("sets a cover's artist and original key, and refuses them on a song that isn't a cover", async () => {
    const { ctx, id, library } = await setup();
    const run = (args: Record<string, unknown>) => tool('update_song_details').run(ctx, { id, ...args });
    await expect(run({ artist: 'Neil Young' })).rejects.toThrow('Pass cover: true');
    expect(await run({ cover: true, artist: 'Neil Young', originalKey: 'D', instrumental: true })).toMatchObject({ kind: 'cover', artist: 'Neil Young', originalKey: 'D', instrumental: true });
    await expect(run({ originalKey: 'H' })).rejects.toThrow('isn\'t a key');
    await run({ artist: '', instrumental: false });
    const song = (await library.loadSong(id))!;
    expect(song).toMatchObject({ kind: 'cover', originalKey: 'D' });
    expect(song.artist).toBeUndefined();
    expect(song.instrumental).toBeUndefined();
    await run({ cover: false });
    expect((await library.loadSong(id))?.kind).toBeUndefined();
  });

  it('sets a guitar tuning by its name, and Standard back to none', async () => {
    const { ctx, id, library } = await setup();
    expect(await tool('update_song_details').run(ctx, { id, tuning: 'drop d' })).toMatchObject({ tuning: 'Drop D' });
    expect((await library.loadSong(id))?.tuning).toEqual([2, 9, 2, 7, 11, 4]);
    await tool('update_song_details').run(ctx, { id, tuning: 'Standard' });
    expect((await library.loadSong(id))?.tuning).toBeUndefined();
  });

  it('edits a take, and refuses one the song does not have', async () => {
    const { ctx, id } = await setup();
    expect(await tool('update_take').run(ctx, { songId: id, takeId: 't1', name: 'Best', starred: true, note: 'warm' })).toEqual({ id: 't1', name: 'Best', starred: true, note: 'warm' });
    await expect(tool('update_take').run(ctx, { songId: id, takeId: 'zzz', starred: true })).rejects.toThrow('get_song');
  });

  it('adds and checks off a work item', async () => {
    const { ctx, id } = await setup();
    const added = (await tool('add_work_item').run(ctx, { songId: id, text: 'rushed the chorus' })) as { workOn: { id: string; fixed: boolean }[] };
    expect(added.workOn).toEqual([expect.objectContaining({ fixed: false })]);
    const fixed = (await tool('set_work_item_fixed').run(ctx, { songId: id, itemId: added.workOn[0].id, fixed: true })) as { workOn: { fixed: boolean }[] };
    expect(fixed.workOn[0].fixed).toBe(true);
    await expect(tool('set_work_item_fixed').run(ctx, { songId: id, itemId: 'nope', fixed: true })).rejects.toThrow('get_song');
  });

  it('tags a scrap and leaves its words alone', async () => {
    const { ctx, library } = await setup();
    const scrap = newScrap('a loose line', [], NOW);
    await library.saveScrap(scrap, null);
    expect(await tool('tag_scrap').run(ctx, { id: scrap.id, tags: ['#Sad', 'sad', 'slow'] })).toEqual({ id: scrap.id, tags: ['sad', 'slow'] });
    expect((await library.loadScrap(scrap.id))!.text).toBe('a loose line');
  });

  it('imports a pasted song exactly as given, titled by its first line or the title passed', async () => {
    const { ctx, library } = await setup();
    const pasted = '[Verse]\n[Am]Late train,  knows my name\r\n\n  indented line   \n';
    const a = (await tool('import_song').run(ctx, { pasted })) as { id: string; title: string };
    expect(a.title).toBe('Late train, knows my name');
    const saved = (await library.loadSong(a.id))!;
    expect(saved.lyrics).toBe('[Verse]\n[Am]Late train,  knows my name\n\n  indented line   \n');
    expect(saved).toMatchObject({ status: 'idea', takes: [], tracks: [], key: '', bpm: null });
    const b = (await tool('import_song').run(ctx, { pasted: 'one line', title: ' My Title ' })) as { id: string; title: string };
    expect(b.title).toBe('My Title');
    expect((await library.loadSong(b.id))!.lyrics).toBe('one line');
  });

  it('refuses an import with nothing in it, a blank title or a whole book', async () => {
    const { ctx, library } = await setup();
    await expect(tool('import_song').run(ctx, { pasted: '  \n ' })).rejects.toThrow('nothing to import');
    await expect(tool('import_song').run(ctx, { pasted: 'a line', title: ' ' })).rejects.toThrow('needs a title');
    await expect(tool('import_song').run(ctx, { pasted: 'x'.repeat(100_001) })).rejects.toThrow('longer than a song');
    expect((await library.listSongs({ repair: false })).songs).toHaveLength(1);
  });

  it('keeps a take another device saved first', async () => {
    const { ctx, library, id } = await setup();
    const phone = (await library.loadSong(id))!;
    await library.saveSong(addTake(phone, { ...TAKE, id: 't2', file: 'audio/t2.m4a', name: 'Take 2' }, LATER), phone);
    await tool('update_song_details').run(ctx, { id, status: 'writing' });
    const song = (await library.loadSong(id))!;
    expect(song.status).toBe('writing');
    expect(song.takes.map((t) => t.id).sort()).toEqual(['t1', 't2']);
  });
});

describe('housekeeping', () => {
  const save = (library: Library, title: string, text: string) => library.saveSong(editSong(newSong(title, NOW), { lyrics: text, title }, NOW), null);

  it('exports a song with or without chords', async () => {
    const { ctx, id } = await setup();
    expect(await tool('export_song').run(ctx, { id })).toMatchObject({ title: 'Porch Light', text: 'Porch Light\n\n[G]Hello [C]there\n' });
    expect(await tool('export_song').run(ctx, { id, plain: true })).toMatchObject({ text: 'Porch Light\n\nHello there\n' });
  });

  it('counts the library', async () => {
    const { ctx, library } = await setup();
    await save(library, 'Old Idea', 'a line');
    const r = (await tool('library_stats').run(ctx, {})) as { songs: number; byStatus: Record<string, number>; noTakes: { title: string }[]; noTempo: unknown[]; minutesRecorded: number };
    expect(r.songs).toBe(2);
    expect(r.byStatus.idea).toBe(2);
    expect(r.noTakes.map((x) => x.title)).toEqual(['Old Idea']);
    expect(r.noTempo).toHaveLength(2);
    expect(r.minutesRecorded).toBe(1);
  });

  it('finds a line in two songs but not a chorus repeated in one', async () => {
    const { ctx, library } = await setup();
    const a = await save(library, 'A', '[Verse]\nThe [Am]late train knows my name\nThe late train knows my name');
    const b = await save(library, 'B', 'the late train, knows my NAME!\nshort one');
    const r = (await tool('find_repeats').run(ctx, {})) as { repeats: { at: { songId: string; line: number }[] }[] };
    expect(r.repeats).toHaveLength(1);
    expect(r.repeats[0].at).toEqual(expect.arrayContaining([expect.objectContaining({ songId: a.id, line: 2 })]));
    expect(r.repeats[0].at.map((x) => x.songId).sort()).toEqual([a.id, b.id].sort());
  });

  it('lists audio a song does not list', async () => {
    const { ctx, files, id } = await setup();
    await files.writeText(`/songs/${id}/audio/stray.m4a`, 'x');
    expect(await tool('find_stray_files').run(ctx, {})).toMatchObject({ strays: [{ songId: id, files: ['audio/stray.m4a'] }] });
  });

  it('imports a scrap as given and marks it used without touching a song', async () => {
    const { ctx, library, id } = await setup();
    const made = (await tool('import_scrap').run(ctx, { pasted: ' a loose line\r\nand more ', tags: ['#Sad', 'sad'] })) as { id: string; tags: string[] };
    expect(made.tags).toEqual(['sad']);
    expect((await library.loadScrap(made.id))!.text).toBe('a loose line\nand more');
    await expect(tool('import_scrap').run(ctx, { pasted: ' ' })).rejects.toThrow('nothing to import');
    await tool('mark_scrap_used').run(ctx, { id: made.id, songId: id });
    expect((await library.loadScrap(made.id))!.usedIn).toEqual([expect.objectContaining({ songId: id, title: 'Porch Light' })]);
    expect((await library.loadSong(id))!.lyrics).toBe('[G]Hello [C]there');
  });

  it('duplicates a song with its audio', async () => {
    const { ctx, library, files, id } = await setup();
    await files.writeText(`/songs/${id}/audio/t1.m4a`, 'sound');
    const r = (await tool('duplicate_song').run(ctx, { id })) as { id: string; title: string };
    expect(r.title).toBe('Porch Light copy');
    expect(r.id).not.toBe(id);
    const copy = (await library.loadSong(r.id))!;
    expect(copy).toMatchObject({ lyrics: '[G]Hello [C]there', takes: [expect.objectContaining({ id: 't1' })] });
    expect(await files.readText(`/songs/${r.id}/audio/t1.m4a`)).toBe('sound');
    expect((await library.loadSong(id))!.title).toBe('Porch Light');
  });

  it('takes away a copy it could not finish, and says why', async () => {
    const { ctx, library, id } = await setup();
    // The take's recording isn't there to copy.
    await expect(tool('duplicate_song').run(ctx, { id })).rejects.toThrow('so no copy was made');
    expect((await library.listSongs()).songs.map((x) => x.id)).toEqual([id]);
    expect(await library.deletedSongs()).toEqual({ songs: [], unreadable: [] });
  });

  it('says which songs it could not read, in Recently Deleted and across songs', async () => {
    const { ctx, files } = await setup();
    await files.writeText('/songs/half1/audio/t.m4a', 'sound');
    await files.writeText('/songs/Recently Deleted/half2/audio/t.m4a', 'sound');
    const one = { unreadable: 1, note: expect.stringContaining('still downloading from iCloud') };
    expect(await tool('list_deleted_songs').run(ctx, {})).toEqual({ songs: [], ...one });
    expect(await tool('find_repeats').run(ctx, {})).toEqual({ repeats: [], ...one });
    await expect(tool('restore_song').run(ctx, { folder: 'half2' })).rejects.toThrow('still downloading');
  });

  it('says the id a song came back under when its own was taken', async () => {
    const { ctx, library, id } = await setup();
    const song = (await library.loadSong(id))!;
    await tool('trash_song').run(ctx, { id });
    await library.saveSong(song, null);
    const r = (await tool('restore_song').run(ctx, { folder: id })) as { id: string; title: string };
    expect(r.id).not.toBe(id);
    expect((await library.loadSong(r.id))?.title).toBe(r.title);
  });

  it('trashes a song, lists it and brings it back', async () => {
    const { ctx, library, id } = await setup();
    await tool('trash_song').run(ctx, { id });
    expect(await library.loadSong(id)).toBeNull();
    const listed = (await tool('list_deleted_songs').run(ctx, {})) as { songs: { folder: string; title: string }[] };
    expect(listed.songs).toEqual([expect.objectContaining({ title: 'Porch Light' })]);
    await expect(tool('restore_song').run(ctx, { folder: 'nope' })).rejects.toThrow('list_deleted_songs');
    await tool('restore_song').run(ctx, { folder: listed.songs[0].folder });
    expect((await library.loadSong(id))?.title).toBe('Porch Light');
  });

  it('sets the status on several songs, or on none when an id is wrong', async () => {
    const { ctx, library, id } = await setup();
    const other = await save(library, 'Other', 'words');
    await tool('bulk_update_songs').run(ctx, { ids: [id, other.id], status: 'demo', instrumental: true });
    expect(await library.loadSong(id)).toMatchObject({ status: 'demo', instrumental: true, lyrics: '[G]Hello [C]there' });
    expect((await library.loadSong(other.id))!.status).toBe('demo');
    await expect(tool('bulk_update_songs').run(ctx, { ids: [id, 'missing'], status: 'done' })).rejects.toThrow('list_songs');
    expect((await library.loadSong(id))!.status).toBe('demo');
    await expect(tool('bulk_update_songs').run(ctx, { ids: [id] })).rejects.toThrow('status or instrumental');
  });
});
