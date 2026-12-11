import { mergeSong } from './merge';
import { newId } from './id';
import { DEFAULT_PERFORM_SIZE, PERFORM_SIZES } from './perform';
import { parseSong, serializeSong, summarize, takeFile } from './song';
import { parseScrap, scrapAudioFile, serializeScrap, type Scrap } from './scraps';
import { mergeSetlist, parseSetlist, serializeSetlist, SETLISTS } from './setlist';
import { trashedFile } from './trash';
import type { Setlist, Settings, Song, SongSummary, Take } from './types';

/**
 * The songs on disk. Each song is a folder named by its id under the songs folder:
 *
 *     <songs>/<id>/song.json       the Song
 *     <songs>/<id>/audio/<take>.m4a  one file per take
 *     <songs>/<id>/deleted/<take>.m4a  a deleted take's file, until it's put back or 30 days pass
 *     <songs>/Recently Deleted/<id>/  a deleted song, until it is emptied
 *     <songs>/Setlists/<id>.json   a setlist (src/core/setlist.ts)
 *     <songs>/Scraps/<id>.json     a scrap in the rummage bin (src/core/scraps.ts)
 *     <songs>/Scraps/<id>.m4a      its recording, when it has one
 *
 * The songs folder is in iCloud Drive when that's on (so the Mac sees the same songs) and in the app's
 * own Documents otherwise. Plain files rather than a database because iCloud Drive syncs files; it
 * corrupts a SQLite file that two devices write. They also make every recording a file the person can
 * find in Files or Finder, and drag into another app.
 *
 * Everything goes through `Files` (src/native/files.ts on the phone, `MemoryFiles` in tests).
 */

export interface Files {
  /** Names of what is in a folder; empty when the folder isn't there. */
  list(dir: string): Promise<string[]>;
  /** The file's text, or null when it doesn't exist. */
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<void>;
  makeDir(path: string): Promise<void>;
  /** Moves a file or folder, replacing nothing: it fails if `to` exists. */
  move(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
}

export const DELETED = 'Recently Deleted';
/** The rummage bin's folder, beside the songs (src/core/scraps.ts). */
export const SCRAPS = 'Scraps';
/**
 * What counts as a recording in a song's audio folder: what the engine writes, and what can be imported.
 * The share extension takes only these (targets/share/ShareViewController.swift `audioExtensions`).
 */
export const AUDIO_FILE = /\.(m4a|caf|wav|aif|aiff|mp3|aac|flac)$/i;
const SONG_FILE = 'song.json';

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  useICloud: true,
  extraDelay: { speaker: 0, wired: 0, bluetooth: 0, other: 0 },
  countInBars: 1,
  metronome: true,
  clickVolume: 1,
  monitor: false,
  syllables: false,
  stresses: false,
  chordView: 'chords',
  levelMix: true,
  songSort: 'edited',
  performSize: DEFAULT_PERFORM_SIZE,
};

export function parseSettings(text: string | null): Settings {
  if (!text) return DEFAULT_SETTINGS;
  try {
    const raw = JSON.parse(text) as Partial<Settings>;
    const delay = { ...DEFAULT_SETTINGS.extraDelay };
    for (const k of Object.keys(delay) as (keyof Settings['extraDelay'])[]) {
      const v = raw.extraDelay?.[k];
      if (typeof v === 'number' && Number.isFinite(v)) delay[k] = v;
    }
    return {
      version: 1,
      useICloud: typeof raw.useICloud === 'boolean' ? raw.useICloud : DEFAULT_SETTINGS.useICloud,
      extraDelay: delay,
      countInBars: typeof raw.countInBars === 'number' ? Math.max(0, Math.min(4, Math.round(raw.countInBars))) : DEFAULT_SETTINGS.countInBars,
      metronome: typeof raw.metronome === 'boolean' ? raw.metronome : DEFAULT_SETTINGS.metronome,
      clickVolume: typeof raw.clickVolume === 'number' ? Math.max(0, Math.min(1, raw.clickVolume)) : DEFAULT_SETTINGS.clickVolume,
      monitor: typeof raw.monitor === 'boolean' ? raw.monitor : DEFAULT_SETTINGS.monitor,
      syllables: typeof raw.syllables === 'boolean' ? raw.syllables : DEFAULT_SETTINGS.syllables,
      stresses: typeof raw.stresses === 'boolean' ? raw.stresses : DEFAULT_SETTINGS.stresses,
      chordView: raw.chordView === 'shapes' || raw.chordView === 'numbers' ? raw.chordView : DEFAULT_SETTINGS.chordView,
      levelMix: typeof raw.levelMix === 'boolean' ? raw.levelMix : DEFAULT_SETTINGS.levelMix,
      songSort: raw.songSort === 'title' || raw.songSort === 'status' ? raw.songSort : DEFAULT_SETTINGS.songSort,
      performSize: typeof raw.performSize === 'number' && raw.performSize > 0 ? Math.max(PERFORM_SIZES[0], Math.min(PERFORM_SIZES[PERFORM_SIZES.length - 1], raw.performSize)) : DEFAULT_SETTINGS.performSize,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function join(...parts: string[]): string {
  return parts
    .filter((p) => p !== '')
    .map((p, i) => (i === 0 ? p.replace(/\/+$/, '') : p.replace(/^\/+|\/+$/g, '')))
    .join('/');
}

export interface SongList {
  songs: SongSummary[];
  /** Folders that had no readable song.json (still downloading, or damaged). */
  unreadable: number;
}

export class Library {
  constructor(
    private readonly files: Files,
    /** The songs folder. */
    readonly root: string,
  ) {}

  folder(id: string): string {
    return join(this.root, id);
  }

  /** The absolute path of a file inside a song's folder (`Take.file` is relative). */
  path(songId: string, relative: string): string {
    return join(this.folder(songId), relative);
  }

  async listSongs(): Promise<SongList> {
    const names = (await this.files.list(this.root)).filter((n) => n !== DELETED && n !== SETLISTS && n !== SCRAPS && !n.startsWith('.'));
    let unreadable = 0;
    const songs: SongSummary[] = [];
    await Promise.all(
      names.map(async (name) => {
        try {
          const text = await this.files.readText(join(this.root, name, SONG_FILE));
          if (text === null) throw new Error('missing');
          songs.push(summarize(parseSong(text)));
        } catch {
          unreadable++;
        }
      }),
    );
    songs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { songs, unreadable };
  }

  async loadSong(id: string): Promise<Song | null> {
    const text = await this.files.readText(join(this.folder(id), SONG_FILE));
    return text === null ? null : parseSong(text);
  }

  /**
   * Writes the song. `base` is the version this caller last loaded or saved: when the file on disk has
   * moved on since (another device saved), the two are merged (src/core/merge.ts) rather than one
   * overwriting the other. Returns what was written, which the caller should hold from now on.
   */
  async saveSong(song: Song, base: Song | null): Promise<Song> {
    const dir = this.folder(song.id);
    await this.files.makeDir(dir);
    let toWrite = song;
    if (base) {
      const text = await this.files.readText(join(dir, SONG_FILE));
      if (text !== null) {
        try {
          const onDisk = parseSong(text);
          if (onDisk.updatedAt !== base.updatedAt) toWrite = mergeSong(base, song, onDisk);
        } catch {
          // A damaged file on disk: ours is the better copy.
        }
      }
    }
    await this.files.writeText(join(dir, SONG_FILE), serializeSong(toWrite));
    return toWrite;
  }

  /**
   * Moves a finished recording into the song's folder and returns the take for it. The engine records
   * to a temporary file first, so a file iCloud is busy uploading is never one still being written.
   */
  async importRecording(songId: string, tempPath: string, duration: number, name: string, now: Date): Promise<Take> {
    const id = newId(now);
    const file = takeFile(id, /\.(\w+)$/.exec(tempPath)?.[1] ?? 'm4a');
    await this.files.makeDir(join(this.folder(songId), 'audio'));
    await this.files.move(tempPath, this.path(songId, file));
    return { id, file, name, duration, recordedAt: now.toISOString(), starred: false, note: '' };
  }

  /** Moves a deleted take's file out of `audio/` into the song's `deleted/` folder (src/core/trash.ts). */
  async trashFile(songId: string, relative: string): Promise<void> {
    const from = this.path(songId, relative);
    if (!(await this.files.exists(from))) return;
    await this.files.makeDir(join(this.folder(songId), 'deleted'));
    const to = this.path(songId, trashedFile(relative));
    if (await this.files.exists(to)) await this.files.remove(to);
    await this.files.move(from, to);
  }

  /** Moves a deleted take's file back where its take says it is; one that never moved stays put. */
  async untrashFile(songId: string, relative: string): Promise<void> {
    const from = this.path(songId, trashedFile(relative));
    const to = this.path(songId, relative);
    if (!(await this.files.exists(from)) || (await this.files.exists(to))) return;
    await this.files.makeDir(join(this.folder(songId), 'audio'));
    await this.files.move(from, to);
  }

  /** Removes a deleted take's file for good, wherever it is. */
  async removeTrashed(songId: string, relative: string): Promise<void> {
    await this.files.remove(this.path(songId, trashedFile(relative)));
    await this.files.remove(this.path(songId, relative));
  }

  /**
   * Audio files in the song's folder that no take lists. A take can drop out of song.json when two
   * devices save at once in a way the merge couldn't see (an older build, a damaged file); the file is
   * still there, and the song screen offers it back rather than leaving it lost.
   */
  async strayRecordings(song: Song): Promise<string[]> {
    const known = new Set([...song.takes, ...(song.deletedTakes ?? []).map((d) => d.take)].map((t) => t.file));
    const names = await this.files.list(join(this.folder(song.id), 'audio'));
    return names
      .filter((n) => AUDIO_FILE.test(n))
      .map((n) => `audio/${n}`)
      .filter((f) => !known.has(f));
  }

  /** Moves the song to Recently Deleted, from where `restoreSong` brings it back. */
  async deleteSong(id: string): Promise<void> {
    const trash = join(this.root, DELETED);
    await this.files.makeDir(trash);
    const to = join(trash, id);
    if (await this.files.exists(to)) await this.files.remove(to);
    await this.files.move(this.folder(id), to);
  }

  async deletedSongs(): Promise<SongSummary[]> {
    const trash = join(this.root, DELETED);
    const out: SongSummary[] = [];
    for (const name of await this.files.list(trash)) {
      try {
        const text = await this.files.readText(join(trash, name, SONG_FILE));
        if (text !== null) out.push(summarize(parseSong(text)));
      } catch {
        // Skip a damaged one; it can still be found in Files.
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async restoreSong(id: string): Promise<void> {
    await this.files.move(join(this.root, DELETED, id), this.folder(id));
  }

  /**
   * Deletes for good the deleted songs given: the ones the person was shown, never the whole folder,
   * which may hold a song the other device deleted since (synced in unseen).
   */
  async emptyDeleted(ids: readonly string[]): Promise<void> {
    for (const id of ids) await this.files.remove(join(this.root, DELETED, id));
  }

  /** The absolute path of a file in the rummage bin (`Scrap.audio` is a bare file name). */
  scrapPath(file: string): string {
    return join(this.root, SCRAPS, file);
  }

  /** Every scrap in the rummage bin, newest first, and how many files couldn't be read (still downloading, or damaged). */
  async listScraps(): Promise<{ scraps: Scrap[]; unreadable: number }> {
    const names = (await this.files.list(join(this.root, SCRAPS))).filter((n) => n.endsWith('.json') && !n.startsWith('.'));
    let unreadable = 0;
    const scraps: Scrap[] = [];
    await Promise.all(
      names.map(async (name) => {
        try {
          const text = await this.files.readText(this.scrapPath(name));
          if (text === null) throw new Error('missing');
          scraps.push(parseScrap(text));
        } catch {
          unreadable++;
        }
      }),
    );
    scraps.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { scraps, unreadable };
  }

  async saveScrap(scrap: Scrap): Promise<void> {
    await this.files.makeDir(join(this.root, SCRAPS));
    await this.files.writeText(this.scrapPath(`${scrap.id}.json`), serializeScrap(scrap));
  }

  /**
   * Moves a finished recording into the rummage bin and returns its file name there, for a scrap
   * with this id. Like `importRecording`, the engine's temporary file is moved, never copied.
   */
  async importScrapRecording(id: string, tempPath: string): Promise<string> {
    const file = scrapAudioFile(id, /\.(\w+)$/.exec(tempPath)?.[1] ?? 'm4a');
    await this.files.makeDir(join(this.root, SCRAPS));
    await this.files.move(tempPath, this.scrapPath(file));
    return file;
  }

  /** Deletes a scrap and its recording. */
  async deleteScrap(scrap: Scrap): Promise<void> {
    if (scrap.audio) await this.files.remove(this.scrapPath(scrap.audio));
    await this.files.remove(this.scrapPath(`${scrap.id}.json`));
  }

  // ==== Setlists ====

  private setlistPath(id: string): string {
    return join(this.root, SETLISTS, `${id}.json`);
  }

  /** Every readable setlist, most recently changed first. */
  async listSetlists(): Promise<Setlist[]> {
    const out: Setlist[] = [];
    for (const name of await this.files.list(join(this.root, SETLISTS))) {
      if (!name.endsWith('.json') || name.startsWith('.')) continue;
      try {
        const text = await this.files.readText(join(this.root, SETLISTS, name));
        if (text !== null) out.push(parseSetlist(text));
      } catch {
        // Still downloading, or damaged: it can still be found in Files.
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async loadSetlist(id: string): Promise<Setlist | null> {
    const text = await this.files.readText(this.setlistPath(id));
    if (text === null) return null;
    try {
      return parseSetlist(text);
    } catch {
      return null;
    }
  }

  /** Writes the setlist, merging with the file when another device changed it since `base`, as `saveSong` does. */
  async saveSetlist(setlist: Setlist, base: Setlist | null): Promise<Setlist> {
    await this.files.makeDir(join(this.root, SETLISTS));
    let toWrite = setlist;
    if (base) {
      const onDisk = await this.loadSetlist(setlist.id);
      if (onDisk && onDisk.updatedAt !== base.updatedAt) toWrite = mergeSetlist(base, setlist, onDisk);
    }
    await this.files.writeText(this.setlistPath(setlist.id), serializeSetlist(toWrite));
    return toWrite;
  }

  async deleteSetlist(id: string): Promise<void> {
    await this.files.remove(this.setlistPath(id));
  }
}

/**
 * An in-memory `Files`, for tests and for the web preview (where there's no file system). Folders
 * exist implicitly once something is written under them, or after `makeDir`.
 */
export class MemoryFiles implements Files {
  readonly data = new Map<string, string>();
  private dirs = new Set<string>();

  private children(dir: string): string[] {
    const prefix = dir.replace(/\/+$/, '') + '/';
    const names = new Set<string>();
    for (const p of [...this.data.keys(), ...this.dirs]) {
      if (p.startsWith(prefix)) names.add(p.slice(prefix.length).split('/')[0]);
    }
    return [...names];
  }

  async list(dir: string): Promise<string[]> {
    return this.children(dir);
  }
  async readText(path: string): Promise<string | null> {
    return this.data.get(path) ?? null;
  }
  async writeText(path: string, text: string): Promise<void> {
    this.data.set(path, text);
  }
  async makeDir(path: string): Promise<void> {
    this.dirs.add(path.replace(/\/+$/, ''));
  }
  async exists(path: string): Promise<boolean> {
    return this.data.has(path) || this.dirs.has(path) || this.children(path).length > 0;
  }
  async move(from: string, to: string): Promise<void> {
    if (await this.exists(to)) throw new Error(`${to} already exists`);
    if (!(await this.exists(from))) throw new Error(`${from} doesn't exist`);
    const rename = (p: string) => (p === from ? to : p.startsWith(from + '/') ? to + p.slice(from.length) : null);
    for (const [p, v] of [...this.data]) {
      const n = rename(p);
      if (n) {
        this.data.delete(p);
        this.data.set(n, v);
      }
    }
    for (const d of [...this.dirs]) {
      const n = rename(d);
      if (n) {
        this.dirs.delete(d);
        this.dirs.add(n);
      }
    }
  }
  async remove(path: string): Promise<void> {
    for (const p of [...this.data.keys()]) if (p === path || p.startsWith(path + '/')) this.data.delete(p);
    for (const d of [...this.dirs]) if (d === path || d.startsWith(path + '/')) this.dirs.delete(d);
  }
}

/**
 * Moves every song (and Recently Deleted, and the setlists) from one songs folder to another, for turning iCloud Drive
 * on or off. A song already in the target (synced there from another device) is left where it was
 * rather than overwritten. Returns how many songs moved and how many were left behind.
 */
export async function moveSongs(files: Files, fromRoot: string, toRoot: string): Promise<{ moved: number; left: number }> {
  let moved = 0;
  let left = 0;
  await files.makeDir(toRoot);
  for (const name of await files.list(fromRoot)) {
    if (name.startsWith('.')) continue;
    // Deleted songs, setlists and the rummage bin's files move one by one, keeping any already there.
    if (name === DELETED || name === SETLISTS || name === SCRAPS) {
      for (const inner of await files.list(join(fromRoot, name))) {
        if (!(await files.exists(join(toRoot, name, inner)))) {
          await files.makeDir(join(toRoot, name));
          await files.move(join(fromRoot, name, inner), join(toRoot, name, inner));
        }
      }
      continue;
    }
    if (!(await files.exists(join(fromRoot, name, SONG_FILE)))) continue;
    if (await files.exists(join(toRoot, name))) {
      left++;
      continue;
    }
    await files.move(join(fromRoot, name), join(toRoot, name));
    moved++;
  }
  return { moved, left };
}
