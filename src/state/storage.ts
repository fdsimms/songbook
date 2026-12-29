import { SongFiles } from '../../modules/song-files';
import { savedLyricsFile, serializeSaved } from '../core/savedLyrics';
import { lyricsVersionFile, serializeVersion } from '../core/lyricsHistory';
import { DEFAULT_SETTINGS, Library, MemoryFiles, join, moveSongs, parseSettings, type Files } from '../core/library';
import { staysInICloud, type MovedSongs } from '../core/movedSongs';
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
  /** Whether the songs are in iCloud Drive and it can't be reached now (signed out), so what's listed isn't all of them. */
  songsAway: boolean;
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
    for (const scrap of demoScraps(now, song.id)) {
      await library.saveScrap(scrap, null);
      if (scrap.audio) await webFiles.writeText(library.scrapPath(scrap.audio), '');
    }
    await library.saveAlbum(demoAlbum(now, [song.id, idea.id]), null);
    const sound = demoSavedSound(song, now);
    if (sound) await library.saveSound(sound, song.id, []);
  }
  return webFiles;
}

interface Folders {
  local: string;
  icloud?: string;
  temp?: string;
  /** Where the engine writes a recording until it's in its song; missing in a build from before it had a folder of its own. */
  recording?: string;
  inbox?: string;
}

let folders: Folders | null = null;
async function nativeFolders(): Promise<Folders> {
  if (!folders && native) folders = await native.folders();
  return folders ?? { local: '/local' };
}

/** Whether this launch has already looked for recordings left where the engine writes them. */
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
      songsAway: false,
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
  // their song, wait where the engine wrote them: put them in Scraps (`rescueRecordings`), once a launch,
  // before anything records again. The temporary folder is where they were written before they had a folder of their own.
  if (!rescued) {
    rescued = true;
    for (const folder of [f.recording, f.temp]) {
      if (folder) await library.rescueRecordings(folder, await native.list(folder), new Date()).catch(() => undefined);
    }
  }
  return {
    files: nativeFiles,
    library,
    location: useCloud ? 'icloud' : 'device',
    iCloudAvailable: !!f.icloud,
    songsAway: settings.useICloud && !f.icloud && settings.songsInICloud,
    localRoot: f.local,
    iCloudRoot: f.icloud ?? null,
    inboxRoot: f.inbox ?? null,
    ensureDownloaded: (path) => native.ensureDownloaded(path),
  };
}

/**
 * Moves every song to where `useICloud` says, for the Settings switch. When one can't be moved out of
 * iCloud Drive (not downloaded yet, no room), the ones that did move go back, so the songs stay together;
 * the caller leaves the switch on (`staysInICloud`). One that can't be moved into it waits on the device
 * and is moved the next time the app opens (`openStorage`).
 */
export async function relocateSongs(useICloud: boolean): Promise<MovedSongs> {
  const none: MovedSongs = { moved: 0, left: 0, failed: 0 };
  if (!nativeFiles) return none;
  const f = await nativeFolders();
  if (!f.icloud) return none;
  const device = songsRoot(f.local);
  if (useICloud) return moveSongs(nativeFiles, device, f.icloud);
  const result = await moveSongs(nativeFiles, f.icloud, device);
  if (staysInICloud(useICloud, result)) await moveSongs(nativeFiles, device, f.icloud);
  return result;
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

/** The Guitar tab's sounds and settings on this device (src/core/guitar.ts), as text; null when there are none yet. */
export async function loadGuitar(): Promise<string | null> {
  if (!native) return (await memoryFiles()).readText('/guitar.json');
  const f = await nativeFolders();
  return native.readText(join(f.local, 'guitar.json'));
}

export async function saveGuitar(text: string): Promise<void> {
  if (!native) return (await memoryFiles()).writeText('/guitar.json', text);
  const f = await nativeFolders();
  await native.writeText(join(f.local, 'guitar.json'), text);
}

/** What was written without stopping (src/ui/NonstopPage.tsx) and not picked over yet, in case the app is closed first; null or empty when there's none. */
export async function loadNonstop(): Promise<string | null> {
  if (!native) return (await memoryFiles()).readText('/nonstop.txt');
  const f = await nativeFolders();
  return native.readText(join(f.local, 'nonstop.txt'));
}

export async function saveNonstop(text: string): Promise<void> {
  if (!native) return (await memoryFiles()).writeText('/nonstop.txt', text);
  const f = await nativeFolders();
  await native.writeText(join(f.local, 'nonstop.txt'), text);
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (!native) {
    webSettings = settings;
    return;
  }
  const f = await nativeFolders();
  await native.writeText(join(f.local, 'settings.json'), JSON.stringify(settings, null, 2));
}
