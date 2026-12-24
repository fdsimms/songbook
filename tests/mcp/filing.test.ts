import { describe, expect, it } from 'vitest';
import { TOOLS, type Context } from '../../mcp/src/tools';
import { Library, MemoryFiles, join } from '../../src/core/library';
import { addTake, addTrack, editSong, newSong, newTrack } from '../../src/core/song';
import { newSetlist } from '../../src/core/setlist';

const NOW = new Date(2026, 11, 15, 12);
const ROOT = '/songs';
const run = (ctx: Context, name: string, args: Record<string, unknown>) => TOOLS.find((t) => t.name === name)!.run(ctx, args);

async function setup(bpm: number | null = 120) {
  const files = new MemoryFiles();
  const library = new Library(files, ROOT);
  let song = editSong(newSong('Porch Light', NOW), { bpm }, NOW);
  song = addTake(song, { id: 't1', file: 'audio/t1.m4a', name: 'Take 1', duration: 30, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
  const track = newTrack('Track 1', NOW);
  const saved = await library.saveSong(addTrack(song, track, NOW), null);
  return { files, library, ctx: { library, now: NOW } as Context, songId: saved.id, trackId: track.id };
}

type Sections = { sections: { id: string; name: string; start: number; end: number }[] };

describe('sections', () => {
  it('marks one in bars, with the last bar included', async () => {
    const { ctx, songId } = await setup();
    const r = (await run(ctx, 'add_section', { songId, name: 'Chorus', startBar: 5, endBar: 8 })) as Sections;
    expect(r.sections).toEqual([expect.objectContaining({ name: 'Chorus', start: 8, end: 16 })]);
  });

  it('renames one without moving it, and moves one edge without moving the other', async () => {
    const { ctx, songId } = await setup();
    const r = (await run(ctx, 'add_section', { songId, name: 'Verse', start: 1.3, end: 9.7 })) as Sections;
    const sectionId = r.sections[0].id;
    expect(await run(ctx, 'update_section', { songId, sectionId, name: 'Intro' })).toEqual({ sections: [{ id: sectionId, name: 'Intro', start: 1.3, end: 9.7 }] });
    expect(await run(ctx, 'update_section', { songId, sectionId, end: 12 })).toEqual({ sections: [{ id: sectionId, name: 'Intro', start: 1.3, end: 12 }] });
  });

  it('refuses bars without a tempo, bars mixed with seconds, and an end before the start', async () => {
    const none = await setup(null);
    await expect(run(none.ctx, 'add_section', { songId: none.songId, name: 'A', startBar: 1, endBar: 4 })).rejects.toThrow('no tempo');
    const { ctx, songId } = await setup();
    await expect(run(ctx, 'add_section', { songId, name: 'A', startBar: 1, end: 4 })).rejects.toThrow('not both');
    await expect(run(ctx, 'add_section', { songId, name: 'A', start: 4, end: 2 })).rejects.toThrow('end after it starts');
    await expect(run(ctx, 'add_section', { songId, name: 'A', start: 4 })).rejects.toThrow('both ends');
  });

  it('deletes only the one named', async () => {
    const { ctx, songId } = await setup();
    await run(ctx, 'add_section', { songId, name: 'Verse', start: 0, end: 8 });
    const r = (await run(ctx, 'add_section', { songId, name: 'Chorus', start: 8, end: 16 })) as Sections;
    expect(await run(ctx, 'delete_section', { songId, sectionId: r.sections[0].id })).toEqual({ sections: [r.sections[1]] });
    await expect(run(ctx, 'delete_section', { songId, sectionId: 'nope' })).rejects.toThrow('get_song');
  });
});

describe('tracks and marks', () => {
  it('renames a track', async () => {
    const { ctx, songId, trackId } = await setup();
    expect(await run(ctx, 'rename_track', { songId, trackId, name: ' Room noise ' })).toEqual({ tracks: [{ id: trackId, name: 'Room noise' }] });
    await expect(run(ctx, 'rename_track', { songId, trackId: 'nope', name: 'x' })).rejects.toThrow('get_mix');
    await expect(run(ctx, 'rename_track', { songId, trackId, name: '  ' })).rejects.toThrow('needs a name');
  });

  it('adds, rewords and removes a mark', async () => {
    const { ctx, songId } = await setup();
    const added = (await run(ctx, 'add_take_mark', { songId, takeId: 't1', at: 18, text: 'thump' })) as { marks: { id: string }[] };
    const markId = added.marks[0].id;
    expect(await run(ctx, 'update_take_mark', { songId, takeId: 't1', markId, text: 'door' })).toEqual({ marks: [{ id: markId, at: 18, text: 'door' }] });
    await expect(run(ctx, 'update_take_mark', { songId, takeId: 't1', markId })).rejects.toThrow('One or the other');
    expect(await run(ctx, 'update_take_mark', { songId, takeId: 't1', markId, remove: true })).toEqual({ marks: [] });
    await expect(run(ctx, 'add_take_mark', { songId, takeId: 't1', at: 31 })).rejects.toThrow('30 seconds long');
  });
});

describe('setlists and albums', () => {
  it('makes a setlist and reorders it, with a song on it twice', async () => {
    const { ctx, library, songId } = await setup();
    const other = await library.saveSong(newSong('Late Train', NOW), null);
    const made = (await run(ctx, 'save_setlist', { name: 'Friday', songIds: [songId, other.id] })) as { id: string };
    expect(await run(ctx, 'save_setlist', { id: made.id, songIds: [other.id, songId, other.id] })).toEqual({ id: made.id, name: 'Friday', songIds: [other.id, songId, other.id], breaks: [] });
    const listed = await run(ctx, 'list_setlists_and_albums', {});
    expect(listed).toMatchObject({ setlists: [{ id: made.id }], albums: [] });
    expect(listed).not.toHaveProperty('unreadable');
  });

  it('says how many setlists and albums could not be read', async () => {
    const { ctx, files } = await setup();
    await files.writeText(join(ROOT, 'Setlists', 'x.json'), '{oops');
    await files.writeText(join(ROOT, 'Albums', 'x.json'), '{oops');
    await files.writeText(join(ROOT, 'Albums', 'y.json'), '{oops');
    expect(await run(ctx, 'list_setlists_and_albums', {})).toEqual({
      setlists: [],
      albums: [],
      unreadable: 3,
      note: "1 setlist file couldn't be read (still downloading from iCloud, or damaged). 2 album files couldn't be read (still downloading from iCloud, or damaged).",
    });
  });

  it("says where a setlist's breaks are, and keeps them when its songs change", async () => {
    const { ctx, library, songId } = await setup();
    const other = await library.saveSong(newSong('Late Train', NOW), null);
    const saved = await library.saveSetlist({ ...newSetlist('Friday', NOW), songIds: [songId, other.id], breaks: [{ id: 'b1', after: 1, minutes: 20 }] }, null);
    const breaks = [{ afterSongs: 1, minutes: 20 }];
    expect(await run(ctx, 'list_setlists_and_albums', {})).toMatchObject({ setlists: [{ id: saved.id, breaks }] });
    expect(await run(ctx, 'save_setlist', { id: saved.id, songIds: [other.id, songId] })).toMatchObject({ songIds: [other.id, songId], breaks });
  });

  it('makes an EP with each song once', async () => {
    const { ctx, songId } = await setup();
    expect(await run(ctx, 'save_album', { name: 'Kitchen Tapes', kind: 'ep', songIds: [songId, songId] })).toMatchObject({ name: 'Kitchen Tapes', kind: 'ep', songIds: [songId] });
  });

  it("lists an album's mastering, the default until it's set on the phone", async () => {
    const { ctx, songId } = await setup();
    await run(ctx, 'save_album', { name: 'Kitchen Tapes', songIds: [songId] });
    expect(await run(ctx, 'list_setlists_and_albums', {})).toMatchObject({ albums: [{ name: 'Kitchen Tapes', mastering: { loudness: 'streaming', trims: {}, between: 'gap' } }] });
  });

  it('refuses a song that does not exist and an id that would leave the folder', async () => {
    const { ctx } = await setup();
    await expect(run(ctx, 'save_setlist', { name: 'Friday', songIds: ['nope'] })).rejects.toThrow('list_songs');
    await expect(run(ctx, 'save_setlist', { id: '../x', name: 'Friday' })).rejects.toThrow('is not a setlist id');
    await expect(run(ctx, 'save_album', { id: '../x', name: 'A' })).rejects.toThrow('is not an album id');
  });
});
