import { SongFiles } from '../../modules/song-files';
import { savedLyricsFile, serializeSaved } from '../core/savedLyrics';
import { lyricsVersionFile, serializeVersion } from '../core/lyricsHistory';
import { DEFAULT_SETTINGS, Library, MemoryFiles, join, moveSongs, parseSettings, type Files } from '../core/library';
import { SETLISTS } from '../core/setlist';
import { demoActivity, demoAlbum, demoCover, demoIdea, demoInstrumental, demoLyricsVersion, demoSavedLyrics, demoSavedSound, demoScraps, demoSetlist, demoSong } from './demo';
import { serializeJobs } from '../core/jobs';
import type { Settings } from '../core/types';

/**
 * Where songs and settings live on this device. Songs are in iCloud Drive when it's on and available,
 * otherwise in the app's own Documents. Settings are per device (the recording delay belongs to this
 * iPhone's speaker, not the Mac's), so they stay in the app's own Documents either way.
 *
 * On the web (a preview of the screens, with no recording) everything is in memory, seeded with one
 * song so there's something to look at.
 */

export interface Storage {
  files: Files;
  library: Library;
  /** Where the library is now. */
  location: 'icloud' | 'device';
  /** Whether this device can use iCloud Drive at all (signed in, iCloud Drive on). */
  iCloudAvailable: boolean;
  localRoot: string;
  iCloudRoot: string | null;
  /** The share extension's inbox (src/core/inbox.ts); null where there's none (the web preview). */
  inboxRoot: string | null;
  /** Fetches a file iCloud hasn't downloaded yet; does nothing for a local one. */
  ensureDownloaded(path: string): Promise<void>;
}

const native = SongFiles;

const nativeFiles: Files | null = native
  ? {
      list: (dir) => native.list(dir),
      readText: (path) => native.readText(path),
      writeText: (path, text) => native.writeText(path, text),
      makeDir: (path) => native.makeDir(path),
      move: (from, to) => native.move(from, to),
      copy: (from, to) => native.copy(from, to),
      remove: (path) => native.remove(path),
      exists: (path) => native.exists(path),
      conflicts: (path) => native.conflicts(path),
      resolveConflicts: (path) => native.resolveConflicts(path),
    }
  : null;

let webFiles: MemoryFiles | null = null;
async function memoryFiles(): Promise<MemoryFiles> {
  if (!webFiles) {
    webFiles = new MemoryFiles();
    const now = new Date();
    const song = demoSong(now);
    const idea = demoIdea(now);
    const cover = demoCover(now);
    const instrumental = demoInstrumental(now);
    for (const s of [song, idea, cover, instrumental]) await webFiles.writeText(join('/songs', s.id, 'song.json'), JSON.stringify(s));
    // Something in place of each recording, which the preview has none of, so copying one (pasting clips into another song) works here.
    for (const s of [song, idea, cover, instrumental]) for (const t of s.takes) await webFiles.writeText(join('/songs', s.id, t.file), '');
    const version = demoLyricsVersion(now, song);
    await webFiles.writeText(join('/songs', song.id, lyricsVersionFile(version.id)), serializeVersion(version));
    const saved = demoSavedLyrics(now, song);
    await webFiles.writeText(join('/songs', song.id, savedLyricsFile(saved.id)), serializeSaved(saved));
    await webFiles.writeText('/activity.json', serializeJobs(demoActivity(now, song)));
    const setlist = demoSetlist(now, [song.id, idea.id]);
    await webFiles.writeText(join('/songs', SETLISTS, `${setlist.id}.json`), JSON.stringify(setlist));
    const library = new Library(webFiles, '/songs');
    for (const scrap of demoScraps(now, song.id)) await library.saveScrap(scrap, null);
    await library.saveAlbum(demoAlbum(now, [song.id, idea.id]), null);
    const sound = demoSavedSound(song, now);
    if (sound) await library.saveSound(sound, song.id, []);
  }
  return webFiles;
}

let folders: { local: string; icloud?: string; temp?: string; inbox?: string } | null = null;
async function nativeFolders(): Promise<{ local: string; icloud?: string; temp?: string; inbox?: string }> {
  if (!folders && native) folders = await native.folders();
  return folders ?? { local: '/local' };
}

/** Whether this launch has already looked for recordings left in the temporary folder. */
let rescued = false;

function songsRoot(base: string): string {
  return join(base, 'Songs');
}

export async function openStorage(settings: Settings): Promise<Storage> {
  if (!nativeFiles || !native) {
    const files = await memoryFiles();
    return {
      files,
      library: new Library(files, '/songs'),
      location: 'device',
      iCloudAvailable: false,
      localRoot: '/local',
      iCloudRoot: null,
      inboxRoot: null,
      ensureDownloaded: async () => undefined,
    };
  }
  const f = await nativeFolders();
  const useCloud = settings.useICloud && !!f.icloud;
  // iCloud's Documents folder is what shows as "Tinpan" in Files and Finder, so songs go straight
  // in it there; on the device they get a folder of their own beside settings.json.
  const root = useCloud ? f.icloud! : songsRoot(f.local);
  await native.makeDir(root);
  // Songs made while iCloud Drive was unavailable (signed out, or turned off for Tinpan) were kept on
  // the device; now it's back, they join the rest instead of staying where the song list never looks.
  if (useCloud) await moveSongs(nativeFiles, songsRoot(f.local), root).catch(() => undefined);
  const library = new Library(nativeFiles, root);
  // Recordings the engine was still writing when the app was closed, or that couldn't be moved into
  // their song, wait in the temporary folder: put them in Scraps (`rescueRecordings`), once a launch,
  // before anything records again.
  if (!rescued && f.temp) {
    rescued = true;
    const temp = f.temp;
    await library.rescueRecordings(temp, await native.list(temp), new Date()).catch(() => undefined);
  }
  return {
    files: nativeFiles,
    library,
    location: useCloud ? 'icloud' : 'device',
    iCloudAvailable: !!f.icloud,
    localRoot: f.local,
    iCloudRoot: f.icloud ?? null,
    inboxRoot: f.inbox ?? null,
    ensureDownloaded: (path) => native.ensureDownloaded(path),
  };
}

/**
 * Moves every song to where `useICloud` says, for the Settings switch. Returns how many songs moved
 * and how many stayed behind because a song with the same id was already there.
 */
export async function relocateSongs(useICloud: boolean): Promise<{ moved: number; left: number }> {
  if (!nativeFiles) return { moved: 0, left: 0 };
  const f = await nativeFolders();
  if (!f.icloud) return { moved: 0, left: 0 };
  const device = songsRoot(f.local);
  return useICloud ? moveSongs(nativeFiles, device, f.icloud) : moveSongs(nativeFiles, f.icloud, device);
}

let webSettings: Settings = DEFAULT_SETTINGS;

export async function loadSettings(): Promise<Settings> {
  if (!native) return webSettings;
  const f = await nativeFolders();
  return parseSettings(await native.readText(join(f.local, 'settings.json')));
}

/** The Activity entries kept on this device (src/core/jobs.ts), as text; null when there are none yet. */
export async function loadActivity(): Promise<string | null> {
  if (!native) return (await memoryFiles()).readText('/activity.json');
  const f = await nativeFolders();
  return native.readText(join(f.local, 'activity.json'));
}

export async function saveActivity(text: string): Promise<void> {
  if (!native) return (await memoryFiles()).writeText('/activity.json', text);
  const f = await nativeFolders();
  await native.writeText(join(f.local, 'activity.json'), text);
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (!native) {
    webSettings = settings;
    return;
  }
  const f = await nativeFolders();
  await native.writeText(join(f.local, 'settings.json'), JSON.stringify(settings, null, 2));
}
