import { describe, expect, it } from 'vitest';
import { Library, MemoryFiles } from '../../src/core/library';
import { copyFilesOf, MergeGoneError, mergeFiles, mergeSongInto, mergeSongs, swapInAlbum, swapInScrap, swapInSetlist } from '../../src/core/mergeSongs';
import { addToAlbum, newAlbum } from '../../src/core/album';
import { markUsed, newScrap } from '../../src/core/scraps';
import { addToSetlist, newSetlist } from '../../src/core/setlist';
import { addTake, addTrack, editSong, newSong, newTrack } from '../../src/core/song';
import type { Song, Take, Track } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const NOW = new Date(2026, 11, 16, 12);
const LATER = new Date(2026, 11, 16, 13);
const ROOT = '/icloud/Documents';

function take(id: string, over: Partial<Take> = {}): Take {
  return { id, file: `audio/${id}.m4a`, name: `Take ${id}`, duration: 3, recordedAt: NOW.toISOString(), starred: false, note: '', ...over };
}

function track(id: string, name: string, over: Partial<Track> = {}): Track {
  return { ...newTrack(name, NOW), id, ...over };
}

/** The song with the music: a take on a track, a tempo, no lyrics. */
function music(): Song {
  let s = editSong(newSong('Harbor Lights', NOW), { bpm: 92, key: 'G' }, NOW);
  s = addTake(s, take('t1'), NOW);
  return addTrack(s, track('tr1', 'Guitar', { clips: [{ id: 'c1', takeId: 't1', start: 0, offset: 0, length: 3 }] }), NOW);
}

/** The song started by mistake: lyrics only. */
function words(): Song {
  return editSong(newSong('Untitled idea', NOW), { lyrics: '[Verse]\nThe ferry is late', tags: ['sea'] }, NOW);
}

describe('mergeSongs', () => {
  it('puts the lyrics into a song that has none, and keeps its own details', () => {
    const merged = mergeSongs(music(), words(), LATER);
    expect(merged.lyrics).toBe('[Verse]\nThe ferry is late');
    expect(merged.title).toBe('Harbor Lights');
    expect(merged.bpm).toBe(92);
    expect(merged.key).toBe('G');
    expect(merged.tags).toEqual(['sea']);
    expect(merged.takes.map((t) => t.id)).toEqual(['t1']);
    expect(merged.updatedAt).toBe(LATER.toISOString());
  });

  it('adds lyrics after the ones already there, a blank line between', () => {
    const into = editSong(music(), { lyrics: '[Chorus]\nHarbor lights\n\n' }, NOW);
    expect(mergeSongs(into, words(), LATER).lyrics).toBe('[Chorus]\nHarbor lights\n\n[Verse]\nThe ferry is late');
    // Nothing to add: the lyrics are left exactly as they were.
    expect(mergeSongs(into, music(), LATER).lyrics).toBe(into.lyrics);
  });

  it('brings takes and tracks, with names made unique and solo off', () => {
    let from = addTake(words(), take('t2'), NOW);
    from = addTrack(from, track('tr2', 'Guitar', { solo: true, volume: 0.5, clips: [{ id: 'c2', takeId: 't2', start: 4, offset: 0, length: 3 }] }), NOW);
    const merged = mergeSongs(music(), from, LATER);
    expect(merged.takes.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(merged.tracks.map((t) => t.name)).toEqual(['Guitar', 'Guitar 2']);
    expect(merged.tracks[1]).toMatchObject({ id: 'tr2', solo: false, volume: 0.5, clips: [{ id: 'c2', takeId: 't2', start: 4 }] });
  });

  it('brings a track the song already has one like, from clips pasted between the two', () => {
    // Pasting t1's clip from the other song made track tr1 here, under the id it has there.
    let from = addTake(addTake(words(), take('t1'), NOW), take('t2'), NOW);
    from = addTrack(from, track('g', 'Band', { isGroup: true }), NOW);
    from = addTrack(from, track('tr1', 'Guitar', { volume: 0.5, group: 'g', clips: [{ id: 'c1', takeId: 't1', start: 0, offset: 0, length: 3 }, { id: 'c2', takeId: 't2', start: 4, offset: 0, length: 3 }] }), NOW);
    from = addTrack(from, track('v', 'Vocal', { duck: { on: true, under: 'tr1', db: 6 } }), NOW);
    from = { ...from, deletedTakes: [{ id: 't3', take: take('t3'), deletedAt: NOW.toISOString(), clips: [{ trackId: 'tr1', trackName: 'Guitar', clip: { id: 'c3', takeId: 't3', start: 8, offset: 0, length: 1 } }] }] };
    const into = music();
    const merged = mergeSongs(into, from, LATER);
    expect(merged.tracks[0]).toEqual(into.tracks[0]);
    const guitar = merged.tracks.find((t) => t.name === 'Guitar 2')!;
    expect(guitar).toMatchObject({ volume: 0.5, group: 'g' });
    expect(guitar.clips.map((c) => c.takeId)).toEqual(['t1', 't2']);
    expect(new Set(merged.tracks.map((t) => t.id)).size).toBe(4);
    const clips = merged.tracks.flatMap((t) => t.clips.map((c) => c.id));
    expect(new Set(clips).size).toBe(clips.length);
    // What pointed at it still does.
    expect(merged.tracks.find((t) => t.id === 'v')!.duck!.under).toBe(guitar.id);
    expect(merged.deletedTakes![0].clips[0].trackId).toBe(guitar.id);
  });

  it('keeps a track in the group it came with when both songs have a group of that id', () => {
    const into = addTrack(music(), track('g', 'Band', { isGroup: true }), NOW);
    let from = addTrack(words(), track('g', 'Band', { isGroup: true, volume: 0.25 }), NOW);
    from = addTrack(from, track('v', 'Vocal', { group: 'g' }), NOW);
    const merged = mergeSongs(into, from, LATER);
    const vocal = merged.tracks.find((t) => t.id === 'v')!;
    expect(merged.tracks.find((t) => t.id === vocal.group)).toMatchObject({ name: 'Band 2', volume: 0.25 });
  });

  it('leaves out a track that is the same in both, as in a duplicated song', () => {
    const into = music();
    expect(mergeSongs(into, { ...into, id: 'copy', title: 'Harbor Lights copy' }, LATER).tracks).toEqual(into.tracks);
  });

  it('brings how sure each line is', () => {
    const from: Song = { ...words(), sureness: [{ id: 's1', line: 'The ferry is late', level: 'unsure' }] };
    expect(mergeSongs(music(), from, LATER).sureness).toEqual(from.sureness);
  });

  it('fills in only the details the song hasn’t set, a tempo with its time signature', () => {
    const into = editSong(newSong('A', NOW), { key: 'D' }, NOW);
    const from = editSong(newSong('B', NOW), { key: 'E', bpm: 120, beatsPerBar: 6, beatUnit: 8, capo: 2, status: 'done' }, NOW);
    const merged = mergeSongs(into, from, LATER);
    expect(merged).toMatchObject({ key: 'D', bpm: 120, beatsPerBar: 6, beatUnit: 8, capo: 2, status: 'idea', title: 'A' });
    // A song with a tempo keeps its own signature too.
    expect(mergeSongs(music(), from, LATER)).toMatchObject({ bpm: 92, beatsPerBar: 4 });
  });

  it('takes a cover’s artist only onto a cover', () => {
    const from = editSong(newSong('B', NOW), { kind: 'cover', artist: 'Oasis' }, NOW);
    expect(mergeSongs(newSong('A', NOW), from, LATER).artist).toBeUndefined();
    expect(mergeSongs(editSong(newSong('A', NOW), { kind: 'cover' }, NOW), from, LATER).artist).toBe('Oasis');
  });

  it('adds notes, sections and things to work on, keeping the song’s own where an id is in both', () => {
    const into = { ...editSong(music(), { notes: 'Capo up?' }, NOW), sections: [{ id: 's1', name: 'Verse', start: 0, end: 8 }] };
    const from = {
      ...editSong(words(), { notes: 'Slower' }, NOW),
      sections: [{ id: 's1', name: 'Other', start: 1, end: 2 }, { id: 's2', name: 'Chorus', start: 8, end: 16 }],
      workOn: [{ id: 'w1', text: 'Second verse', addedAt: NOW.toISOString() }],
    };
    const merged = mergeSongs(into, from, LATER);
    expect(merged.notes).toBe('Capo up?\n\nSlower');
    expect(merged.sections.map((s) => s.name)).toEqual(['Verse', 'Chorus']);
    expect(merged.workOn?.map((w) => w.text)).toEqual(['Second verse']);
    expect(merged.recall).toBeUndefined();
  });
});

describe('mergeFiles', () => {
  it('lists recordings, made copies, plugin settings and deleted takes’ files', () => {
    let from = addTake(words(), take('t2'), NOW);
    from = addTrack(
      from,
      track('tr2', 'Vocal', {
        tuned: { t2: { key: 'k1', file: 'tuned/k1.m4a' } },
        cleaned: { t2: { key: 'k2', file: 'cleaned/k2.m4a' } },
        plugins: [{ id: 'p1', name: 'Verb', manufacturer: 'Acme', type: 'aufx', subtype: 'verb', maker: 'acme', on: true, state: 'plugins/p1-x.aupreset' }],
      } as Partial<Track>),
      NOW,
    );
    from = { ...from, deletedTakes: [{ id: 'd', take: take('t3'), clips: [], deletedAt: NOW.toISOString() }] };
    expect(mergeFiles(from)).toEqual({
      needed: ['audio/t2.m4a', 'cleaned/k2.m4a', 'tuned/k1.m4a', 'plugins/p1-x.aupreset'],
      trashed: [['deleted/t3.m4a', 'audio/t3.m4a']],
    });
  });
});

describe('copyFilesOf', () => {
  it('adds the plugin settings of the whole mix and the mix versions, each once', () => {
    const plugin = (state: string) => ({ id: state, name: 'Verb', manufacturer: 'Acme', type: 'aufx', subtype: 'verb', maker: 'acme', on: true, state: `plugins/${state}` });
    const song = {
      ...addTrack(addTake(words(), take('t2'), NOW), track('tr2', 'Vocal', { plugins: [plugin('track')] } as Partial<Track>), NOW),
      wholeMix: { plugins: [plugin('whole')] },
      mixVersions: [{ id: 'v', name: 'Louder', savedAt: NOW.toISOString(), tracks: { tr2: { plugins: [plugin('track'), plugin('version')] } }, wholeMix: { plugins: [plugin('versionWhole')] } }],
    } as unknown as Song;
    expect(copyFilesOf(song).needed).toEqual(['audio/t2.m4a', 'plugins/track', 'plugins/version', 'plugins/whole', 'plugins/versionWhole']);
  });
});

describe('swapping the merged song for the one it went into', () => {
  it('puts it in the merged song’s place on a setlist, or leaves it out when that song is already there', () => {
    const set = addToSetlist(addToSetlist(addToSetlist(newSetlist('Gig', NOW), 'a', NOW), 'from', NOW), 'b', NOW);
    expect(swapInSetlist(set, 'from', 'into', LATER)?.songIds).toEqual(['a', 'into', 'b']);
    expect(swapInSetlist(set, 'from', 'a', LATER)?.songIds).toEqual(['a', 'b']);
    expect(swapInSetlist(set, 'other', 'into', LATER)).toBeNull();
    const gigged = { ...set, gigs: { from: { key: 'D' }, a: { capo: 2 } } };
    expect(swapInSetlist(gigged, 'from', 'into', LATER)?.gigs).toEqual({ a: { capo: 2 } });
    expect(swapInSetlist({ ...set, gigs: { from: { key: 'D' } } }, 'from', 'into', LATER)).not.toHaveProperty('gigs');
    const album = addToAlbum(newAlbum(NOW), 'from', NOW);
    expect(swapInAlbum(album, 'from', 'into', LATER)?.songIds).toEqual(['into']);
  });

  it('says a scrap went into the song it was merged into', () => {
    const from = words();
    const into = music();
    const scrap = markUsed(newScrap('a line', [], NOW), from, NOW);
    expect(swapInScrap(scrap, from, into, LATER)?.usedIn).toEqual([{ songId: into.id, title: 'Harbor Lights', at: NOW.toISOString() }]);
    expect(swapInScrap(markUsed(scrap, into, NOW), from, into, LATER)?.usedIn.map((u) => u.songId)).toEqual([into.id]);
    expect(swapInScrap(newScrap('x', [], NOW), from, into, LATER)).toBeNull();
  });
});

describe('mergeSongInto', () => {
  async function setup() {
    const files = new MemoryFiles();
    const lib = new Library(files, ROOT);
    const into = await lib.saveSong(editSong(music(), { lyrics: 'Old words' }, NOW), null);
    await files.writeText(lib.path(into.id, 'audio/t1.m4a'), 'guitar');
    const from = await lib.saveSong(addTake(words(), take('t2'), NOW), null);
    await files.writeText(lib.path(from.id, 'audio/t2.m4a'), 'voice memo');
    return { files, lib, into, from };
  }

  it('copies the recordings, keeps the old lyrics in History, repoints setlists and deletes the other song', async () => {
    const { files, lib, into, from } = await setup();
    const set = await lib.saveSetlist(addToSetlist(newSetlist('Gig', NOW), from.id, NOW), null);
    // A take deleted in the other song, its file waiting in deleted/, and one whose file is gone.
    await lib.saveSong({ ...from, deletedTakes: [{ id: 'd5', take: take('t5'), clips: [], deletedAt: NOW.toISOString() }, { id: 'd6', take: take('t6'), clips: [], deletedAt: NOW.toISOString() }] }, from);
    await files.writeText(lib.path(from.id, 'deleted/t5.m4a'), 'deleted take');
    const merged = await mergeSongInto(lib, from.id, into.id, LATER);
    expect(merged.deletedTakes?.map((d) => d.take.id)).toEqual(['t5', 't6']);
    expect(await files.readText(lib.path(into.id, 'deleted/t5.m4a'))).toBe('deleted take');
    expect(merged.lyrics).toBe('Old words\n\n[Verse]\nThe ferry is late');
    expect(await lib.loadSong(into.id)).toEqual(merged);
    expect(await files.readText(lib.path(into.id, 'audio/t2.m4a'))).toBe('voice memo');
    expect((await lib.lyricsVersions(into.id)).map((v) => v.lyrics)).toEqual(['Old words']);
    expect((await lib.loadSetlist(set.id))?.songIds).toEqual([into.id]);
    expect(await lib.loadSong(from.id)).toBeNull();
    expect((await lib.deletedSongs()).songs.map((d) => d.title)).toEqual(['Untitled idea']);
  });

  it('changes nothing when a recording can’t be copied, and takes back what it copied', async () => {
    const { files, lib, into, from } = await setup();
    const broken = await lib.saveSong(addTake(from, take('t9'), NOW), from);
    await expect(mergeSongInto(lib, broken.id, into.id, LATER)).rejects.toThrow();
    expect(await files.exists(lib.path(into.id, 'audio/t2.m4a'))).toBe(false);
    expect(await lib.loadSong(into.id)).toEqual(into);
    expect(await lib.loadSong(from.id)).not.toBeNull();
  });

  it('refuses when a song isn’t there anymore', async () => {
    const { lib, into } = await setup();
    await expect(mergeSongInto(lib, 'gone', into.id, LATER)).rejects.toBeInstanceOf(MergeGoneError);
  });
});

describe('Real room', () => {
  it('has every time through copied with the song', () => {
    expect(mergeFiles(songInARoom()).needed).toEqual(['audio/vox.m4a', 'rooms/stair-1.m4a', 'rooms/stair-2.m4a', 'rooms/stair-3.m4a']);
  });
});
