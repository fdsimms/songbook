import { masteringOf } from '../../src/core/albumMaster';
import { change, loadOrThrow, songId, str, unread } from './access';
import type { Tool } from './tools';
import { addToAlbum, editAlbum, KIND_LABEL, newAlbum } from '../../src/core/album';
import { barStart } from '../../src/core/grid';
import { newId } from '../../src/core/id';
import type { Library } from '../../src/core/library';
import { addSection, editSection, removeSection } from '../../src/core/loop';
import { addMark, editMark, newMark, removeMark } from '../../src/core/marks';
import { newSetlist, renameSetlist } from '../../src/core/setlist';
import { editTrack } from '../../src/core/song';
import { isStoredId } from '../../src/core/storedNames';
import type { Album, AlbumKind, Section, Setlist, Song, Take } from '../../src/core/types';

/**
 * The tools that file things: where a section is marked, what a track is called, marks on a take, and
 * what's on a setlist or an album. Each changes a label or a list, the same way the app's own screen
 * does. None moves a recording, changes the mix, or deletes anything that was recorded or written.
 */

function named(value: unknown, what: string): string {
  const name = String(value ?? '').trim();
  if (!name) throw new Error(`${what} needs a name. Pass the name you want.`);
  return name;
}

/** Where a section starts and ends, from bars or seconds; an edge that isn't passed stays where `was` has it. */
function edges(song: Song, args: Record<string, unknown>, was: Section | null): { start: number; end: number } {
  const bars = args.startBar !== undefined || args.endBar !== undefined;
  const seconds = args.start !== undefined || args.end !== undefined;
  if (bars && seconds) throw new Error('Pass bars or seconds, not both.');
  let start = was?.start;
  let end = was?.end;
  if (bars) {
    if (!song.bpm) throw new Error('This song has no tempo, so it has no bars yet. Pass start and end in seconds, or set the tempo with update_song_details.');
    for (const key of ['startBar', 'endBar'] as const) {
      if (args[key] !== undefined && !(Number.isInteger(args[key]) && Number(args[key]) >= 1)) throw new Error(`${key} has to be a whole number, 1 or more.`);
    }
    // On the song's bars as the phone counts them, from where bar 1 starts (src/core/grid.ts).
    if (args.startBar !== undefined) start = barStart(song, Number(args.startBar) - 1);
    if (args.endBar !== undefined) end = barStart(song, Number(args.endBar));
  } else if (seconds) {
    if (args.start !== undefined) start = Number(args.start);
    if (args.end !== undefined) end = Number(args.end);
  }
  if (start === undefined || end === undefined) throw new Error('A new section needs both ends: startBar and endBar, or start and end in seconds.');
  if (!(start >= 0) || !Number.isFinite(end)) throw new Error("A section can't start before the song does.");
  if (!(end > start)) throw new Error('A section has to end after it starts.');
  return { start, end };
}

const sectionsOf = (song: Song) => ({ sections: song.sections.map((s) => ({ id: s.id, name: s.name, start: s.start, end: s.end })) });

function sectionIn(song: Song, id: unknown): Section {
  const section = song.sections.find((s) => s.id === id);
  if (!section) throw new Error(`That song has no section with the id ${String(id)}. get_song lists its sections.`);
  return section;
}

function takeIn(song: Song, id: unknown): Take {
  const take = song.takes.find((t) => t.id === id && !t.made);
  if (!take) throw new Error(`That song has no take with the id ${String(id)}. get_song lists its takes.`);
  return take;
}

const marksOf = (song: Song, takeId: string) => ({ marks: (takeIn(song, takeId).marks ?? []).map((m) => ({ id: m.id, at: m.at, text: m.text })) });

function listId(id: unknown, what: string): string {
  const text = String(id ?? '');
  if (!isStoredId(text)) throw new Error(`"${text}" is not ${what} id. list_setlists_and_albums shows the ids.`);
  return text;
}

/** The ids passed for a setlist or album, each checked to be a song that exists or one the list already had. */
async function songList(library: Library, value: unknown, had: readonly string[]): Promise<string[]> {
  const ids = (Array.isArray(value) ? value : []).map(songId);
  for (const id of ids) if (!had.includes(id)) await loadOrThrow(library, id);
  return ids;
}

const SONG = { kind: 'id', description: 'The song id from list_songs.' } as const;
const EDGES = {
  startBar: { kind: 'number', description: 'The first bar of the section, counting from 1. Needs the song to have a tempo.', optional: true },
  endBar: { kind: 'number', description: 'The last bar of the section, included: bars 5 to 8 is startBar 5, endBar 8.', optional: true },
  start: { kind: 'number', description: 'Where the section starts, in seconds, instead of bars.', optional: true },
  end: { kind: 'number', description: 'Where the section ends, in seconds, instead of bars.', optional: true },
} as const;

const setlistOut = (s: Setlist) => ({ id: s.id, name: s.name, songIds: s.songIds, breaks: (s.breaks ?? []).map((b) => ({ afterSongs: b.after, minutes: b.minutes })) });
const albumOut = (a: Album) => ({ id: a.id, name: a.name, kind: a.kind, songIds: a.songIds, mastering: masteringOf(a) });

function albumKind(value: unknown): AlbumKind {
  const kind = String(value).trim().toLowerCase();
  if (!(kind in KIND_LABEL)) throw new Error('kind has to be album or ep.');
  return kind as AlbumKind;
}

export const FILING_TOOLS: Tool[] = [
  {
    name: 'add_section',
    description: 'Marks a section of a song (a verse, a chorus) over a stretch of its timeline, given in bars or in seconds. Only adds the marker: no audio moves.',
    write: true,
    input: { songId: SONG, name: { kind: 'text', description: 'What the section is called, e.g. "Chorus".' }, ...EDGES },
    async run({ library, now }, args) {
      const name = named(args.name, 'A section');
      return sectionsOf(await change(library, args.songId, (s) => addSection(s, { id: newId(now), name, ...edges(s, args, null) }, now)));
    },
  },
  {
    name: 'update_section',
    description: 'Renames a section or moves where it starts or ends, in bars or in seconds. Only what is passed changes. Only the marker moves: no audio does.',
    write: true,
    input: { songId: SONG, sectionId: { kind: 'id', description: 'The section id from get_song.' }, name: { kind: 'text', description: 'The new name.', optional: true }, ...EDGES },
    async run({ library, now }, args) {
      if (['name', 'startBar', 'endBar', 'start', 'end'].every((k) => args[k] === undefined)) throw new Error('Nothing to change. Pass a new name, or where the section starts or ends.');
      return sectionsOf(
        await change(library, args.songId, (s) => {
          const was = sectionIn(s, args.sectionId);
          return editSection(s, was.id, { ...edges(s, args, was), ...(args.name !== undefined ? { name: named(args.name, 'A section') } : {}) }, now);
        }),
      );
    },
  },
  {
    name: 'delete_section',
    description: "Takes a section's marker off a song. No audio or lyrics are deleted. A Drums track's beat for that section stops playing, so check with them first if the song has one.",
    write: true,
    destructive: true,
    input: { songId: SONG, sectionId: { kind: 'id', description: 'The section id from get_song.' } },
    async run({ library, now }, args) {
      return sectionsOf(await change(library, args.songId, (s) => removeSection(s, sectionIn(s, args.sectionId).id, now)));
    },
  },
  {
    name: 'rename_track',
    description: "Renames a track or a group on a song's Tracks tab. Nothing else about the track changes.",
    write: true,
    input: { songId: SONG, trackId: { kind: 'id', description: 'The track id from get_mix.' }, name: { kind: 'text', description: 'The new name.' } },
    async run({ library, now }, args) {
      const name = named(args.name, 'A track');
      const saved = await change(library, args.songId, (s) => {
        if (!s.tracks.some((t) => t.id === args.trackId)) throw new Error(`That song has no track with the id ${String(args.trackId)}. get_mix lists its tracks.`);
        return editTrack(s, String(args.trackId), { name }, now);
      });
      return { tracks: saved.tracks.map((t) => ({ id: t.id, name: t.name })) };
    },
  },
  {
    name: 'add_take_mark',
    description: 'Marks a moment on a take ("thump", "best chorus"), the way Mark does in the app. It shows on the take\'s waveform and its clips.',
    write: true,
    input: {
      songId: SONG,
      takeId: { kind: 'id', description: 'The take id from get_song.' },
      at: { kind: 'number', description: 'Seconds into the take itself. A clip on the timeline can start partway into its take: get_mix says how far.' },
      text: { kind: 'text', description: 'What the mark says.', optional: true },
    },
    async run({ library, now }, args) {
      const saved = await change(library, args.songId, (s) => {
        const take = takeIn(s, args.takeId);
        const at = Number(args.at);
        if (!(at >= 0 && at <= take.duration)) throw new Error(`That take is ${Math.round(take.duration)} seconds long. Pass a time inside it.`);
        return addMark(s, take.id, newMark(at, now, str(args.text)?.trim() ?? ''), now);
      });
      return marksOf(saved, String(args.takeId));
    },
  },
  {
    name: 'update_take_mark',
    description: 'Changes what a mark on a take says, or removes the mark.',
    write: true,
    destructive: true,
    input: {
      songId: SONG,
      takeId: { kind: 'id', description: 'The take id from get_song.' },
      markId: { kind: 'id', description: 'The mark id from get_song.' },
      text: { kind: 'text', description: 'What the mark should say. Empty clears it.', optional: true },
      remove: { kind: 'boolean', description: 'true to take the mark off the take.', optional: true },
    },
    async run({ library, now }, args) {
      if ((args.text === undefined) === !args.remove) throw new Error('Pass the new text, or remove: true. One or the other.');
      const saved = await change(library, args.songId, (s) => {
        const take = takeIn(s, args.takeId);
        if (!(take.marks ?? []).some((m) => m.id === args.markId)) throw new Error(`That take has no mark with the id ${String(args.markId)}. get_song lists its marks.`);
        return args.remove ? removeMark(s, take.id, String(args.markId), now) : editMark(s, take.id, String(args.markId), String(args.text).trim(), now);
      });
      return marksOf(saved, String(args.takeId));
    },
  },
  {
    name: 'list_setlists_and_albums',
    description: 'Every setlist, and every album and EP, each with its id and its songs\' ids in order. list_songs has the titles. A setlist also has its breaks (set on the phone): how many of its songs come before each, and how long it is. An album also has its mastering (set on the phone, mixing_guide explains it): its loudness, each song\'s trim in dB by song id, and what goes between songs.',
    write: false,
    input: {},
    async run({ library }) {
      const { setlists, unreadable: setlistsMissed } = await library.listSetlists();
      const { albums, unreadable: albumsMissed } = await library.listAlbums();
      const notes = [unread(setlistsMissed, 'setlist').note, unread(albumsMissed, 'album').note].filter((n) => n !== undefined);
      return { setlists: setlists.map(setlistOut), albums: albums.map(albumOut), ...(notes.length > 0 ? { unreadable: setlistsMissed + albumsMissed, note: notes.join(' ') } : {}) };
    },
  },
  {
    name: 'save_setlist',
    description: 'Makes a setlist, or renames one or changes which songs are on it and in what order. To change one, pass its id; songIds replaces the whole list, so read it first. A song can be on a setlist twice. Its breaks stay after the same number of songs.',
    write: true,
    destructive: true,
    input: {
      id: { kind: 'id', description: 'The setlist to change, from list_setlists_and_albums. Leave out to make a new one.', optional: true },
      name: { kind: 'text', description: "The setlist's name. Needed for a new one.", optional: true },
      songIds: { kind: 'id', description: 'All the songs on it, in playing order.', optional: true, many: true },
    },
    async run({ library, now }, args) {
      if (args.id === undefined) {
        const made = { ...newSetlist(named(args.name, 'A setlist'), now), songIds: await songList(library, args.songIds, []) };
        return setlistOut(await library.saveSetlist(made, null));
      }
      const base = await library.loadSetlist(listId(args.id, 'a setlist'));
      if (!base) throw new Error(`There is no setlist with the id ${String(args.id)}. list_setlists_and_albums shows the ids.`);
      if (args.name === undefined && args.songIds === undefined) throw new Error('Nothing to change. Pass a name or songIds.');
      let next = args.name === undefined ? base : renameSetlist(base, named(args.name, 'A setlist'), now);
      if (args.songIds !== undefined) next = { ...next, songIds: await songList(library, args.songIds, base.songIds), updatedAt: now.toISOString() };
      return setlistOut(await library.saveSetlist(next, base));
    },
  },
  {
    name: 'save_album',
    description: 'Makes an album or EP, or renames one or changes which songs are on it and in what order. To change one, pass its id; songIds replaces the whole track list, so read it first. A song is on an album once.',
    write: true,
    destructive: true,
    input: {
      id: { kind: 'id', description: 'The album to change, from list_setlists_and_albums. Leave out to make a new one.', optional: true },
      name: { kind: 'text', description: "The album's name. Needed for a new one.", optional: true },
      kind: { kind: 'query', description: 'album or ep.', optional: true },
      songIds: { kind: 'id', description: 'All the songs on it, in track order.', optional: true, many: true },
    },
    async run({ library, now }, args) {
      const base = args.id === undefined ? null : await library.loadAlbum(listId(args.id, 'an album'));
      if (args.id !== undefined && !base) throw new Error(`There is no album with the id ${String(args.id)}. list_setlists_and_albums shows the ids.`);
      if (base && args.name === undefined && args.kind === undefined && args.songIds === undefined) throw new Error('Nothing to change. Pass a name, kind or songIds.');
      let next = base ?? { ...newAlbum(now), name: named(args.name, 'An album') };
      if (args.name !== undefined) next = editAlbum(next, { name: named(args.name, 'An album') }, now);
      if (args.kind !== undefined) next = editAlbum(next, { kind: albumKind(args.kind) }, now);
      if (args.songIds !== undefined) {
        const ids = await songList(library, args.songIds, base?.songIds ?? []);
        next = ids.reduce((a, id) => addToAlbum(a, id, now), { ...next, songIds: [] as string[], updatedAt: now.toISOString() });
      }
      return albumOut(await library.saveAlbum(next, base));
    },
  },
];
