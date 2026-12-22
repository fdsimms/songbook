import { MIN_REPEAT } from './check';
import { change, loadOrThrow, scrapId, songId, str, unread } from './access';
import type { Tool } from './tools';
import { letteredSections, parseLine, stripChords } from '../../src/core/chords';
import { newId } from '../../src/core/id';
import type { Library } from '../../src/core/library';
import { copyFilesOf } from '../../src/core/mergeSongs';
import { savedLyricsFile } from '../../src/core/savedLyrics';
import { markUsed, newScrap } from '../../src/core/scraps';
import { editSong } from '../../src/core/song';
import { STATUSES, type Song } from '../../src/core/types';

/**
 * The tools that read the whole library or move what's already in it: stats, repeated lines, stray
 * files, an exported copy, a duplicate, Recently Deleted, and the same status set on many songs. None
 * writes a lyric, chord or line. `import_scrap` is the one that takes words (the owner's own, filed
 * as given, the way `import_song` does); `tests/mcp/tools.test.ts` pins it with the other text inputs.
 */

const SONG = { kind: 'id', description: 'The song id from list_songs.' } as const;

/** Every song that can be read, in full. The ones that can't (still downloading from iCloud, damaged) are counted, not hidden. */
async function everySong(library: Library): Promise<{ songs: Song[]; unreadable: number }> {
  const { songs: listed, unreadable } = await library.listSongs({ repair: false });
  const songs: Song[] = [];
  let missed = unreadable;
  for (const s of listed) {
    const song = await library.loadSong(s.id).catch(() => null);
    if (song) songs.push(song);
    else missed += 1;
  }
  return { songs, unreadable: missed };
}

/** What a line is compared as: its words in lower case, with the punctuation and extra spaces gone. */
const compared = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, '').replace(/\s+/g, ' ').trim();

const MAX_GROUPS = 50;

export const HOUSEKEEPING_TOOLS: Tool[] = [
  {
    name: 'export_song',
    description: "One song's lyrics as plain text, for sharing or printing: the title, then the lyrics exactly as written, with their section headings. Pass plain: true for the words alone, without chords. Nothing is reworded or reordered.",
    write: false,
    input: {
      id: SONG,
      plain: { kind: 'boolean', description: 'true leaves the chords out. Default false.', optional: true },
    },
    async run({ library }, args) {
      const song = await loadOrThrow(library, args.id);
      const lyrics = args.plain === true ? stripChords(song.lyrics) : song.lyrics;
      return { id: song.id, title: song.title, key: song.key || undefined, text: `${song.title}\n\n${lyrics}\n` };
    },
  },
  {
    name: 'library_stats',
    description: 'Counts across every song: how many are at each status, covers and instrumentals, songs with no takes, no key or no tempo, the ideas untouched the longest, and the minutes recorded in all. Read only.',
    write: false,
    input: {},
    async run({ library }) {
      const { songs, unreadable } = await everySong(library);
      const byStatus = Object.fromEntries(STATUSES.map((s) => [s, songs.filter((x) => x.status === s).length]));
      const recorded = (x: Song) => x.takes.filter((t) => !t.made);
      const brief = (x: Song) => ({ id: x.id, title: x.title });
      const seconds = songs.reduce((sum, x) => sum + recorded(x).reduce((n, t) => n + t.duration, 0), 0);
      const oldest = songs
        .filter((x) => x.status === 'idea')
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .slice(0, 5)
        .map((x) => ({ ...brief(x), updatedAt: x.updatedAt }));
      return {
        songs: songs.length,
        byStatus,
        covers: songs.filter((x) => x.kind === 'cover').length,
        instrumentals: songs.filter((x) => x.instrumental).length,
        noTakes: songs.filter((x) => recorded(x).length === 0).map(brief),
        noKey: songs.filter((x) => !x.key && !x.instrumental).map(brief),
        noTempo: songs.filter((x) => !x.bpm).map(brief),
        oldestIdeas: oldest,
        minutesRecorded: Math.round(seconds / 60),
        ...unread(unreadable, 'song'),
      };
    },
  },
  {
    name: 'find_repeats',
    description: `Lines that appear in more than one song, word for word (capitals and punctuation ignored), with the song and the line number in each. Lines under ${MIN_REPEAT} letters are skipped, and a line repeated inside one song (a chorus) isn't a finding. It points at them and says nothing about what to do.`,
    write: false,
    input: {},
    async run({ library }) {
      const { songs, unreadable } = await everySong(library);
      const seen = new Map<string, { text: string; at: { songId: string; title: string; line: number }[] }>();
      for (const song of songs) {
        const lettered = letteredSections(song.lyrics);
        song.lyrics.split('\n').forEach((raw, i) => {
          const line = parseLine(raw, lettered);
          if (line.kind !== 'lyric') return;
          const words = line.segments.map((s) => s.text).join('').replace(/\s+/g, ' ').trim();
          const key = compared(words);
          if (key.replace(/[\s']/g, '').length < MIN_REPEAT) return;
          const group = seen.get(key) ?? { text: words, at: [] };
          if (!group.at.some((a) => a.songId === song.id)) group.at.push({ songId: song.id, title: song.title, line: i + 1 });
          seen.set(key, group);
        });
      }
      const repeats = [...seen.values()].filter((g) => g.at.length > 1);
      return { repeats: repeats.slice(0, MAX_GROUPS), ...(repeats.length > MAX_GROUPS ? { more: repeats.length - MAX_GROUPS } : {}), ...unread(unreadable, 'song') };
    },
  },
  {
    name: 'find_stray_files',
    description: "Audio files in a song's folder that the song doesn't list as a take: a recording a failed save left behind, or one from another device. Lists them by song and file name and changes nothing; the song screen on the phone offers them back.",
    write: false,
    input: {},
    async run({ library }) {
      const { songs, unreadable } = await everySong(library);
      const strays: { songId: string; title: string; files: string[] }[] = [];
      for (const song of songs) {
        const files = await library.strayRecordings(song);
        if (files.length > 0) strays.push({ songId: song.id, title: song.title, files });
      }
      return { strays, ...unread(unreadable, 'song') };
    },
  },
  {
    name: 'import_scrap',
    description: "Files a scrap in the rummage bin from words the owner wrote and handed over (pasted into the chat or in a file they supplied), with their tags. The words go in as given, apart from spaces trimmed off the ends. Never pass words you wrote or changed. One scrap per call.",
    write: true,
    input: {
      pasted: { kind: 'text', description: "The owner's words, copied exactly." },
      tags: { kind: 'text', description: 'Tags for it, e.g. "sad". Left out, it has none.', many: true, optional: true },
    },
    async run({ library, now }, args) {
      const pasted = str(args.pasted)?.replace(/\r\n?/g, '\n');
      if (!pasted || !pasted.trim()) throw new Error('There is nothing to import. Pass the words exactly as the owner gave them.');
      const scrap = newScrap(pasted, Array.isArray(args.tags) ? args.tags.map(String) : [], now);
      await library.saveScrap(scrap, null);
      return { id: scrap.id, tags: scrap.tags };
    },
  },
  {
    name: 'mark_scrap_used',
    description: "Notes on a scrap that it went into a song, the way the phone does when the owner puts it in. It only records that: no words are added to the song's lyrics, which the owner does on the phone.",
    write: true,
    input: { id: { kind: 'id', description: 'The scrap id from list_scraps.' }, songId: SONG },
    async run({ library, now }, args) {
      const scrap = await library.loadScrap(scrapId(args.id));
      if (!scrap) throw new Error(`There is no scrap with the id ${String(args.id)}. list_scraps shows the ids.`);
      const song = await loadOrThrow(library, args.songId);
      const next = markUsed(scrap, { id: song.id, title: song.title }, now);
      await library.saveScrap(next, scrap);
      return { id: next.id, usedIn: next.usedIn };
    },
  },
  {
    name: 'duplicate_song',
    description: 'Makes an exact copy of a song, titled "<title> copy", with its lyrics, sections, tracks, takes and their audio, so the owner can rework one and keep the other. Nothing in the copy is changed.',
    write: true,
    input: { id: SONG },
    async run({ library, now }, args) {
      const from = await loadOrThrow(library, args.id);
      const at = now.toISOString();
      const copy: Song = { ...from, id: newId(now), title: `${from.title} copy`, createdAt: at, updatedAt: at };
      await library.saveSong(copy, null);
      try {
        const { needed, trashed } = copyFilesOf(from);
        for (const file of needed) await library.copyFiles(from.id, copy.id, [file]);
        for (const places of trashed) await library.copyFiles(from.id, copy.id, places, { first: true });
        for (const saved of await library.savedLyrics(from.id)) await library.copyFiles(from.id, copy.id, [savedLyricsFile(saved.id)]);
      } catch (e) {
        // Half a copy would look like a song with missing takes, so what was made of it is taken away again. Its folder is new, so nothing else is in it.
        await library.deleteSong(copy.id).then(() => library.emptyDeleted([copy.id])).catch(() => undefined);
        throw new Error(`Couldn't copy that song's files, so no copy was made. ${e instanceof Error ? e.message : 'Try again once iCloud has finished downloading them.'}`);
      }
      return { id: copy.id, title: copy.title, takes: copy.takes.filter((t) => !t.made).length };
    },
  },
  {
    name: 'trash_song',
    description: "Moves a song to Recently Deleted, where it can be brought back with restore_song or from Settings on the phone. Nothing is deleted for good; emptying Recently Deleted is done on the phone. Check with the owner before using it.",
    write: true,
    destructive: true,
    input: { id: SONG },
    async run({ library }, args) {
      const song = await loadOrThrow(library, args.id);
      await library.deleteSong(song.id);
      return { id: song.id, title: song.title, trashed: true };
    },
  },
  {
    name: 'list_deleted_songs',
    description: 'The songs in Recently Deleted, newest first, each with the folder name restore_song takes.',
    write: false,
    input: {},
    async run({ library }) {
      const { songs, unreadable } = await library.deletedSongs();
      return {
        songs: songs.map((s) => ({ folder: s.folder, title: s.title, status: s.status, takes: s.takeCount, updatedAt: s.updatedAt })),
        ...unread(unreadable.length, 'song'),
      };
    },
  },
  {
    name: 'restore_song',
    description: 'Brings a song back from Recently Deleted, and says the id it has now. A song whose id is already in the list comes back as a song of its own, with a new id.',
    write: true,
    input: { folder: { kind: 'id', description: 'The folder from list_deleted_songs.' } },
    async run({ library }, args) {
      const folder = songId(args.folder);
      const { songs, unreadable } = await library.deletedSongs();
      if (unreadable.includes(folder)) throw new Error(`The deleted song in the folder ${folder} is still downloading from iCloud, or is damaged. Open the folder in Finder to download it, then try again.`);
      const song = songs.find((s) => s.folder === folder);
      if (!song) throw new Error(`There is no deleted song in the folder ${folder}. list_deleted_songs shows them.`);
      return { id: await library.restoreSong(folder), title: song.title, restored: true };
    },
  },
  {
    name: 'bulk_update_songs',
    description: `Sets the status (${STATUSES.join(', ')}) and/or whether it's instrumental on several songs at once. Every id is checked first, and nothing changes if one is wrong. Titles, lyrics and everything else are left alone.`,
    write: true,
    input: {
      ids: { kind: 'id', description: 'The song ids from list_songs.', many: true },
      status: { kind: 'status', description: `One of ${STATUSES.join(', ')}.`, optional: true },
      instrumental: { kind: 'boolean', description: 'true for songs with no singing, false for songs with.', optional: true },
    },
    async run({ library, now }, args) {
      const ids = [...new Set((Array.isArray(args.ids) ? args.ids : []).map(songId))];
      if (ids.length === 0) throw new Error('Pass the ids of the songs to change.');
      if (args.status === undefined && args.instrumental === undefined) throw new Error('Pass a status or instrumental to set.');
      if (args.status !== undefined && !(STATUSES as readonly string[]).includes(String(args.status))) throw new Error(`Status has to be one of ${STATUSES.join(', ')}.`);
      for (const id of ids) await loadOrThrow(library, id);
      const changes: Parameters<typeof editSong>[1] = {};
      if (args.status !== undefined) changes.status = args.status as Song['status'];
      if (args.instrumental !== undefined) changes.instrumental = args.instrumental ? true : undefined;
      const done: { id: string; title: string }[] = [];
      for (const id of ids) {
        const song = await change(library, id, (s) => editSong(s, changes, now));
        done.push({ id, title: song.title });
      }
      return { changed: done };
    },
  },
];
