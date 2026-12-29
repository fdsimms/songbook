import { parseHintsSeen } from './hints';
import { ALBUMS, mergeAlbum, parseAlbum, serializeAlbum } from './album';
import { EAR_FILE, EAR_FOLDER, NO_PROGRESS, mergeProgress, parseProgress, serializeProgress, type EarProgress } from './ear';
import { SAVED_LYRICS_FOLDER, newestSavedFirst, parseSaved, savedLyricsFile, serializeSaved, type SavedLyrics } from './savedLyrics';
import { LYRICS_FOLDER, dueVersion, keepAtClash, keepBeforeRestore, lyricsVersionFile, parseVersion, serializeVersion, thinVersions, type LyricsVersion } from './lyricsHistory';
import { DEFAULT_MARK_BACK, MARK_BACK_CHOICES } from './marks';
import { isTrackHeight } from './trackHeight';
import { DEFAULT_SNAP, isSnapValue } from './grid';
import { isNewerThan, keepUnknown, keepUnknownIn, withId } from './keepUnknown';
import { mergeConflict, mergeSong } from './merge';
import { mergeText } from './mergeText';
import { idTime, newId } from './id';
import type { MovedSongs } from './movedSongs';
import { DEFAULT_PERFORM_SIZE, PERFORM_SIZES } from './perform';
import { DEFAULT_A4, tunerA4 } from './tuner';
import { INSTALLED_PLUGINS_FOLDER, installedPluginsFile, parseSavedInstalledPlugins, samePlugins, type SavedInstalledPlugins } from './installedPlugins';
import { MIX_CHECK_FILE, parseSavedMixCheck, type SavedMixCheck } from './mixCheck';
import { MIX_LOUDNESS, parseMixFormat, type MixLoudness } from './mixdown';
import { parseNewTrackSound } from './newTrackSound';
import { isUntouched, parseSong, serializeSong, summarize, takeFile } from './song';
import { inputFileSuffix, inputsOfFile, leftRecordings, parseNote, recoveredFile, whereLeft, type RecordingTarget } from './recovery';
import { mergeScrap, parseScrap, scrapAudioFile, serializeScrap, type Scrap } from './scraps';
import { emptyScraps, trashedScraps, trashScrap, untrashScrap, type DeletedScrap, type ScrapFolders } from './scrapTrash';
import { mergeSetlist, parseSetlist, serializeSetlist, SETLISTS } from './setlist';
import { PLUGIN_PRESETS, parsePluginPreset, pluginPresetFile, serializePluginPreset, type PluginPreset } from './pluginPresets';
import { KITS, parseKit, serializeKit, type DrumKit } from './drumKits';
import { sampleFile } from './drumSamples';
import { parseSavedSound, serializeSavedSound, SOUNDS, type FileCopy, type SavedSound } from './savedSounds';
import { cleanedFile } from './clean';
import { versionTrackMixes, versionTunes, wholeMixesOf } from './mixVersions';
import { drumFile } from './drums';
import { pluginStateFiles, pluginStateTime } from './plugins';
import { KEEP_ROOM_DAYS, roomFile, roomFiles, roomIdOf } from './realRoom';
import { stretchedFile, stretchedFiles } from './stretchedTakes';
import { tunedFile } from './tune';
import { trashedFile } from './trash';
import { OutsideFolderError, checked, isInnerPath, isPlainName } from './storedNames';
import { parseArmedInputs, parseInputGains } from './recordingInput';
import { DEFAULT_APPEARANCE, parseAppearance } from './appearance';
import { RECENT_LIMIT } from './spotlight';
import { parsePanels } from './floatingPanel';
import { parseRecentControls } from './effectSearch';
import { parseTakeGroups } from './takeGroups';
import { isTrackWidth, parseDeskWidths, parseDrawerSizes, parsePanelSize } from './layout';
import { TRACK_PANEL_SECTIONS } from './trackPanel';
import type { Album, Setlist, Settings, Song, SongSummary, Take, TakePart } from './types';

/**
 * The songs on disk. Each song is a folder named by its id under the songs folder:
 *
 *     <songs>/<id>/song.json       the Song
 *     <songs>/<id>/audio/<take>.m4a  one file per take
 *     <songs>/<id>/lyrics/<day>.json  the lyrics as they were before that day's first edit (src/core/lyricsHistory.ts)
 *     <songs>/<id>/lyrics/saved/<id>.json  lyrics the person saved under a name (src/core/savedLyrics.ts)
 *     <songs>/<id>/deleted/<take>.m4a  a deleted take's file, until it's put back or 30 days pass
 *     <songs>/<id>/drums/<key>.m4a  what a Drums track made from its beats (src/core/drums.ts),
 *                                   and a note track from its notes. Still named for the first: files
 *                                   already here and on the other device are in it, and renaming it would orphan them
 *     <songs>/<id>/tuned/<key>.m4a  a take tuned by a track's pitch correction (src/core/tune.ts)
 *     <songs>/<id>/cleaned/<key>.m4a  a take cleaned by a track's Clean up (src/core/clean.ts)
 *     <songs>/<id>/tuned-parts/, cleaned-parts/  the same for a long take: only the parts its clips play (src/core/takeParts.ts)
 *     <songs>/<id>/rooms/<room>-<n>.m4a  a track played out loud in a room and recorded there, the nth time through (src/core/realRoom.ts)
 *     <songs>/<id>/plugins/<id>-<time>.aupreset  a track's plugin's settings (src/core/plugins.ts)
 *     <songs>/Recently Deleted/<id>/  a deleted song, until it is emptied
 *     <songs>/Recently Deleted/<id>.json, .m4a  a deleted scrap and its recording, until it is emptied (src/core/scrapTrash.ts)
 *     <songs>/Setlists/<id>.json   a setlist (src/core/setlist.ts)
 *     <songs>/Albums/<id>.json     an album or EP (src/core/album.ts)
 *     <songs>/Sounds/<id>.json     a track's effects saved as a sound, its plugins' settings in Sounds/<id>/ (src/core/savedSounds.ts)
 *     <songs>/Albums/<id>-cover-<time>.jpg  its cover art, when it has some
 *     <songs>/Plugin presets/<id>.json  a plugin's settings saved under a name, <id>.aupreset beside it (src/core/pluginPresets.ts)
 *     <songs>/Scraps/<id>.json     a scrap in the rummage bin (src/core/scraps.ts)
 *     <songs>/Scraps/<id>.m4a      its recording, when it has one
 *     <songs>/Ear training/progress.json  ear training's step and recent answers (src/core/ear.ts)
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
  /** Copies a file, replacing nothing: it fails if `to` exists. The file can be one that isn't text (a plugin's settings). */
  copy(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  /**
   * The text of each version iCloud kept aside because two devices saved the file while out of touch
   * (NSFileVersion's unresolved conflicts). Absent, or empty, where there's no iCloud.
   */
  conflicts?(path: string): Promise<string[]>;
  /** Marks those versions dealt with, so iCloud stops keeping them. */
  resolveConflicts?(path: string): Promise<void>;
}

/**
 * Saving a song whose file is gone: it was deleted (or moved to Recently Deleted) on another device
 * while this one had it open. Writing it would bring back a song without its recordings, which stay
 * in Recently Deleted, so the save is refused and the person is told where to find it.
 */
export class SongGoneError extends Error {
  constructor() {
    super('It was deleted on another device. Bring it back from Recently Deleted in Settings to keep working on it.');
    this.name = 'SongGoneError';
  }
}

/**
 * Saving a song whose file is in a newer shape than this app writes (`isNewerThan`): another device has a
 * newer Tinpan. Writing it would damage what that one keeps, so the save is refused.
 */
export class NewerSongError extends Error {
  constructor() {
    super('A newer version of Tinpan saved it on another device. Update Tinpan on this one to change it.');
    this.name = 'NewerSongError';
  }
}

/** A file's text read with `parse`, or null when it's missing or damaged. */
function readable<T>(text: string | null, parse: (text: string) => T): T | null {
  if (text === null) return null;
  try {
    return parse(text);
  } catch {
    return null;
  }
}

/**
 * As `readable`, for a save about to write over the file: a damaged one is written over, since ours is the
 * better copy, but one that names something outside its folder (src/core/storedNames.ts) is left as it is.
 */
function replaceable<T>(text: string | null, parse: (text: string) => T): T | null {
  if (text === null) return null;
  try {
    return parse(text);
  } catch (e) {
    if (e instanceof OutsideFolderError) throw e;
    return null;
  }
}

/** The shape of the files written here (`Song.version`). */
const FILE_VERSION = 1;

export const DELETED = 'Recently Deleted';
/** The rummage bin's folder, beside the songs (src/core/scraps.ts). */
export const SCRAPS = 'Scraps';
/**
 * What counts as a recording in a song's audio folder: what the engine writes, and what can be imported.
 * The share extension takes only these (targets/share/ShareViewController.swift `audioExtensions`).
 */
export const AUDIO_FILE = /\.(m4a|caf|wav|aif|aiff|mp3|aac|flac)$/i;
const SONG_FILE = 'song.json';
/** What the engine writes a made take (tuned, cleaned) as, in the order they're looked for. */
const MADE_EXTS = ['m4a', 'caf'];
/** The folders beside the songs that aren't songs: the song list skips them, and `moveSongs` moves what's in each. */
const OWN_FOLDERS = new Set([DELETED, SETLISTS, ALBUMS, SCRAPS, EAR_FOLDER, SOUNDS, INSTALLED_PLUGINS_FOLDER, PLUGIN_PRESETS, KITS]);
const OWN_FOLDERS_LOWER = new Set([...OWN_FOLDERS].map((name) => name.toLowerCase()));
/** Whether a song's folder can have this name. One of the app's own is refused in any case, since a Mac takes "scraps" for "Scraps". */
const isSongFolder = (name: string): boolean => isPlainName(name) && !OWN_FOLDERS_LOWER.has(name.toLowerCase());

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  useICloud: true,
  songsInICloud: false,
  extraDelay: { speaker: 0, wired: 0, usb: 0, bluetooth: 0, airplay: 0, other: 0 },
  countInBars: 1,
  metronome: true,
  snapToGrid: true,
  snapValue: DEFAULT_SNAP,
  linesFollowClips: true,
  trackWidth: null,
  trackHeight: 'normal',
  wordsLane: true,
  deskLyrics: true,
  deskInspector: true,
  deskWidths: { lyrics: null, inspector: null },
  deskDrawer: true,
  drawerTab: 'effects',
  drawerSizes: { mixer: null, panel: null },
  clickVolume: 1,
  monitor: false,
  songOut: true,
  listen: false,
  input: null,
  stereo: false,
  rawInput: false,
  inputGains: {},
  armedInputs: {},
  newTrackSound: null,
  syllables: false,
  stresses: false,
  rhymeScheme: false,
  chordTray: false,
  spotlight: false,
  focusSounds: false,
  chordView: 'chords',
  mixLoudness: 'streaming',
  matchLoudness: false,
  mixFormat: 'aac',
  stemSound: 'mix',
  songSort: 'edited',
  performSize: DEFAULT_PERFORM_SIZE,
  tunerA4: DEFAULT_A4,
  appearance: DEFAULT_APPEARANCE,
  trackPanel: null,
  tracksView: 'timeline',
  panelSize: { bottom: null, right: null, editor: null },
  appleMusic: false,
  findPlugins: false,
  shakeToUndo: true,
  tapToUndo: true,
  scrubToHear: false,
  markBackUp: DEFAULT_MARK_BACK,
  walkthroughSeen: false,
  sampleAdded: false,
  sendDragHintSeen: false,
  hintsSeen: [],
  recentSearches: [],
  recentControls: [],
  takeGroups: {},
  panels: {},
};

/** The mix loudness, or what the old "Make the mix a usual loudness" switch (`levelMix`) comes to. */
function parseMixLoudness(raw: Partial<Settings> & { levelMix?: unknown }): MixLoudness {
  if (typeof raw.mixLoudness === 'string' && (MIX_LOUDNESS as readonly string[]).includes(raw.mixLoudness)) return raw.mixLoudness;
  if (raw.levelMix === false) return 'asis';
  return DEFAULT_SETTINGS.mixLoudness;
}

export function parseSettings(text: string | null): Settings {
  if (!text) return DEFAULT_SETTINGS;
  try {
    const raw = JSON.parse(text) as Partial<Settings> & { mixLossless?: unknown };
    const delay = { ...DEFAULT_SETTINGS.extraDelay };
    for (const k of Object.keys(delay) as (keyof Settings['extraDelay'])[]) {
      const v = raw.extraDelay?.[k];
      if (typeof v === 'number' && Number.isFinite(v)) delay[k] = v;
    }
    return {
      version: 1,
      useICloud: typeof raw.useICloud === 'boolean' ? raw.useICloud : DEFAULT_SETTINGS.useICloud,
      songsInICloud: raw.songsInICloud === true,
      extraDelay: delay,
      countInBars: typeof raw.countInBars === 'number' ? Math.max(0, Math.min(4, Math.round(raw.countInBars))) : DEFAULT_SETTINGS.countInBars,
      metronome: typeof raw.metronome === 'boolean' ? raw.metronome : DEFAULT_SETTINGS.metronome,
      snapToGrid: typeof raw.snapToGrid === 'boolean' ? raw.snapToGrid : DEFAULT_SETTINGS.snapToGrid,
      snapValue: isSnapValue(raw.snapValue) ? raw.snapValue : DEFAULT_SETTINGS.snapValue,
      linesFollowClips: typeof raw.linesFollowClips === 'boolean' ? raw.linesFollowClips : DEFAULT_SETTINGS.linesFollowClips,
      // The old `narrowTracks` boolean is not read: it was written as false by every save, so a stored false never meant a choice.
      trackHeight: isTrackHeight(raw.trackHeight) ? raw.trackHeight : DEFAULT_SETTINGS.trackHeight,
      wordsLane: typeof raw.wordsLane === 'boolean' ? raw.wordsLane : DEFAULT_SETTINGS.wordsLane,
      trackWidth: isTrackWidth(raw.trackWidth) ? raw.trackWidth : DEFAULT_SETTINGS.trackWidth,
      deskLyrics: typeof raw.deskLyrics === 'boolean' ? raw.deskLyrics : DEFAULT_SETTINGS.deskLyrics,
      deskInspector: typeof raw.deskInspector === 'boolean' ? raw.deskInspector : DEFAULT_SETTINGS.deskInspector,
      deskWidths: parseDeskWidths(raw),
      deskDrawer: typeof raw.deskDrawer === 'boolean' ? raw.deskDrawer : DEFAULT_SETTINGS.deskDrawer,
      drawerTab: raw.drawerTab === 'mixer' || raw.drawerTab === 'part' ? raw.drawerTab : DEFAULT_SETTINGS.drawerTab,
      drawerSizes: parseDrawerSizes(raw),
      clickVolume: typeof raw.clickVolume === 'number' ? Math.max(0, Math.min(1, raw.clickVolume)) : DEFAULT_SETTINGS.clickVolume,
      monitor: typeof raw.monitor === 'boolean' ? raw.monitor : DEFAULT_SETTINGS.monitor,
      songOut: typeof raw.songOut === 'boolean' ? raw.songOut : DEFAULT_SETTINGS.songOut,
      listen: typeof raw.listen === 'boolean' ? raw.listen : DEFAULT_SETTINGS.listen,
      input: typeof raw.input === 'string' && raw.input !== '' ? raw.input : DEFAULT_SETTINGS.input,
      stereo: typeof raw.stereo === 'boolean' ? raw.stereo : DEFAULT_SETTINGS.stereo,
      rawInput: typeof raw.rawInput === 'boolean' ? raw.rawInput : DEFAULT_SETTINGS.rawInput,
      inputGains: parseInputGains(raw.inputGains),
      armedInputs: parseArmedInputs(raw.armedInputs),
      newTrackSound: parseNewTrackSound(raw.newTrackSound),
      syllables: typeof raw.syllables === 'boolean' ? raw.syllables : DEFAULT_SETTINGS.syllables,
      stresses: typeof raw.stresses === 'boolean' ? raw.stresses : DEFAULT_SETTINGS.stresses,
      rhymeScheme: typeof raw.rhymeScheme === 'boolean' ? raw.rhymeScheme : DEFAULT_SETTINGS.rhymeScheme,
      chordTray: typeof raw.chordTray === 'boolean' ? raw.chordTray : DEFAULT_SETTINGS.chordTray,
      spotlight: typeof raw.spotlight === 'boolean' ? raw.spotlight : DEFAULT_SETTINGS.spotlight,
      focusSounds: typeof raw.focusSounds === 'boolean' ? raw.focusSounds : DEFAULT_SETTINGS.focusSounds,
      chordView: raw.chordView === 'shapes' || raw.chordView === 'numbers' ? raw.chordView : DEFAULT_SETTINGS.chordView,
      mixLoudness: parseMixLoudness(raw),
      matchLoudness: typeof raw.matchLoudness === 'boolean' ? raw.matchLoudness : DEFAULT_SETTINGS.matchLoudness,
      mixFormat: parseMixFormat(raw),
      stemSound: raw.stemSound === 'dry' || raw.stemSound === 'mix' || raw.stemSound === 'both' ? raw.stemSound : DEFAULT_SETTINGS.stemSound,
      songSort: raw.songSort === 'title' || raw.songSort === 'status' ? raw.songSort : DEFAULT_SETTINGS.songSort,
      performSize: typeof raw.performSize === 'number' && raw.performSize > 0 ? Math.max(PERFORM_SIZES[0], Math.min(PERFORM_SIZES[PERFORM_SIZES.length - 1], raw.performSize)) : DEFAULT_SETTINGS.performSize,
      tunerA4: tunerA4(raw.tunerA4),
      appearance: parseAppearance(raw.appearance && typeof raw.appearance === 'object' ? (raw.appearance as unknown as Record<string, unknown>) : {}),
      trackPanel: TRACK_PANEL_SECTIONS.find((s) => s === raw.trackPanel) ?? DEFAULT_SETTINGS.trackPanel,
      tracksView: raw.tracksView === 'mixer' ? 'mixer' : DEFAULT_SETTINGS.tracksView,
      panelSize: parsePanelSize(raw),
      appleMusic: typeof raw.appleMusic === 'boolean' ? raw.appleMusic : DEFAULT_SETTINGS.appleMusic,
      findPlugins: typeof raw.findPlugins === 'boolean' ? raw.findPlugins : DEFAULT_SETTINGS.findPlugins,
      shakeToUndo: typeof raw.shakeToUndo === 'boolean' ? raw.shakeToUndo : DEFAULT_SETTINGS.shakeToUndo,
      scrubToHear: typeof raw.scrubToHear === 'boolean' ? raw.scrubToHear : DEFAULT_SETTINGS.scrubToHear,
      tapToUndo: typeof raw.tapToUndo === 'boolean' ? raw.tapToUndo : DEFAULT_SETTINGS.tapToUndo,
      markBackUp: (MARK_BACK_CHOICES as readonly unknown[]).includes(raw.markBackUp) ? (raw.markBackUp as number) : DEFAULT_SETTINGS.markBackUp,
      walkthroughSeen: typeof raw.walkthroughSeen === 'boolean' ? raw.walkthroughSeen : DEFAULT_SETTINGS.walkthroughSeen,
      sampleAdded: typeof raw.sampleAdded === 'boolean' ? raw.sampleAdded : DEFAULT_SETTINGS.sampleAdded,
      sendDragHintSeen: typeof raw.sendDragHintSeen === 'boolean' ? raw.sendDragHintSeen : DEFAULT_SETTINGS.sendDragHintSeen,
      hintsSeen: parseHintsSeen(raw.hintsSeen),
      takeGroups: parseTakeGroups(raw.takeGroups),
      panels: parsePanels(raw.panels),
      recentSearches: Array.isArray(raw.recentSearches) ? raw.recentSearches.filter((r): r is string => typeof r === 'string' && r.trim() !== '').slice(0, RECENT_LIMIT) : DEFAULT_SETTINGS.recentSearches,
      recentControls: parseRecentControls(raw.recentControls),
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

/**
 * A file:// URL for a path, for the share sheet and for showing a picture. A shared mix is named
 * after its song, so the path can hold anything a title can: a space, and a "#" or "?" too, which
 * `encodeURI` leaves alone and a URL reads as the start of its fragment or query, cutting the path
 * short ("Idea #3.m4a" pointed at a file called "Idea ").
 */
export function fileUrlOf(path: string): string {
  return 'file://' + path.split('/').map(encodeURIComponent).join('/');
}

/** A song in Recently Deleted, with the name of its folder there. */
export type DeletedSong = SongSummary & { folder: string };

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

  /** A song's folder. Refused for a name that leads out of the songs folder, or is one of the app's own folders in it. */
  folder(id: string): string {
    return join(this.root, checked(id, isSongFolder));
  }

  /** The absolute path of a file inside a song's folder (`Take.file` is relative). */
  path(songId: string, relative: string): string {
    return join(this.folder(songId), checked(relative, isInnerPath));
  }

  /** The absolute path of `name` in one of the app's own folders beside the songs. */
  private inFolder(folder: string, name: string): string {
    return join(this.root, folder, checked(name, isInnerPath));
  }

  /**
   * Every song, newest edit first. A folder whose name isn't its song's id is put right on the way
   * (`repairFolder`), which writes; with `repair` false it's left as it is and counted as unreadable,
   * for a caller that must only read.
   */
  async listSongs({ repair = true }: { repair?: boolean } = {}): Promise<SongList> {
    // A loose file someone left in the folder (a recording dragged in from Finder) isn't a song that
    // hasn't downloaded yet. Song folders are named by id, which never has a dot.
    const names = (await this.files.list(this.root)).filter((n) => !OWN_FOLDERS.has(n) && !n.startsWith('.') && !n.includes('.'));
    let unreadable = 0;
    const found: { name: string; song: Song; text: string }[] = [];
    await Promise.all(
      names.map(async (name) => {
        try {
          const text = await this.files.readText(join(this.root, name, SONG_FILE));
          if (text === null) throw new Error('missing');
          found.push({ name, song: parseSong(text), text });
        } catch {
          unreadable++;
        }
      }),
    );
    const songs: SongSummary[] = [];
    const named = new Set(found.filter((f) => f.name === f.song.id).map((f) => f.song.id));
    for (const f of found.sort((a, b) => a.name.localeCompare(b.name))) {
      if (f.name === f.song.id) {
        songs.push(summarize(f.song));
        continue;
      }
      // A folder renamed or duplicated in Finder: every path here is the song's id, so put it back
      // under one (a copy gets an id of its own) rather than list a song that can't be opened.
      try {
        if (!repair) throw new Error('not repaired');
        songs.push(summarize(await this.repairFolder(f.name, f.song, f.text, named)));
      } catch {
        unreadable++;
      }
    }
    songs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { songs, unreadable };
  }

  /** Moves a song folder whose name isn't its song's id to one that is, making a copy a song of its own. */
  private async repairFolder(name: string, song: Song, text: string, named: Set<string>): Promise<Song> {
    let fixed = song;
    if (named.has(song.id) || (await this.files.exists(this.folder(song.id)))) {
      fixed = { ...song, id: newId() };
      await this.files.writeText(join(this.root, name, SONG_FILE), withId(text, fixed.id));
    }
    await this.files.move(join(this.root, name), this.folder(fixed.id));
    named.add(fixed.id);
    return fixed;
  }

  /**
   * The song, with any versions iCloud kept aside as conflicts merged in first (`mergeConflict`), so
   * what was saved on a device while it was out of touch is never left where nothing reads it.
   */
  async loadSong(id: string): Promise<Song | null> {
    // An id no song can have (one typed into a link) is a song that isn't here.
    if (!isSongFolder(id)) return null;
    const path = join(this.folder(id), SONG_FILE);
    const text = await this.files.readText(path);
    if (text === null) return null;
    return (await this.settleConflicts(path, text, parseSong(text)))?.song ?? parseSong(text);
  }

  /**
   * Merges the file's conflict versions into `song` (what `text`, the file, reads as), writes the result and
   * resolves them; null when there are none, when one is from a newer Tinpan, which settles them itself, or
   * when one is refused (src/core/storedNames.ts).
   */
  private async settleConflicts(path: string, text: string, song: Song): Promise<{ song: Song; text: string } | null> {
    const versions = (await this.files.conflicts?.(path)) ?? [];
    if (versions.length === 0 || [text, ...versions].some((v) => isNewerThan(v, FILE_VERSION))) return null;
    let merged = song;
    const read = [text];
    for (const version of versions) {
      try {
        const other = parseSong(version);
        if (other.id !== song.id) continue;
        merged = mergeConflict(merged, other);
        read.push(version);
      } catch (e) {
        // One that's refused stays where iCloud keeps it, and so do the rest, rather than be marked dealt with.
        if (e instanceof OutsideFolderError) return null;
        // A damaged version adds nothing.
      }
    }
    // What any of them holds that this app can't read stays in the file, the file's own first.
    const written = read.reduce((next, raw) => keepUnknownIn(raw, next, parseSong, serializeSong), serializeSong(merged));
    await this.files.writeText(path, written);
    await this.files.resolveConflicts?.(path);
    return { song: merged, text: written };
  }

  /**
   * Writes the song. `base` is the version this caller last loaded or saved: when the file on disk has
   * moved on since (another device saved), the two are merged (src/core/merge.ts) rather than one
   * overwriting the other. Returns what was written, which the caller should hold from now on.
   */
  async saveSong(song: Song, base: Song | null): Promise<Song> {
    const dir = this.folder(song.id);
    const path = join(dir, SONG_FILE);
    let toWrite = song;
    let theirs: Song | null = null;
    let raw: string | null = null;
    if (base) {
      raw = await this.files.readText(path);
      // Gone since this screen loaded it: deleted on the other device. Never write it back.
      if (raw === null) throw new SongGoneError();
      if (isNewerThan(raw, FILE_VERSION)) throw new NewerSongError();
      // Only a file that can't be read as a song is written over (`replaceable`). Anything
      // else that goes wrong on the way to the merge must not end in writing ours unmerged: that would
      // drop what the other device saved.
      const parsed = replaceable(raw, parseSong);
      if (parsed) {
        let onDisk = parsed;
        try {
          const settled = await this.settleConflicts(path, raw, parsed);
          if (settled) [onDisk, raw] = [settled.song, settled.text];
        } catch {
          // The versions iCloud kept aside stay there for the next read; the file itself is still merged.
        }
        // Compared by what's in it, not by `updatedAt`: a merge keeps the later of two devices' times,
        // and a file edited by hand may keep its old one, so an equal time doesn't mean an equal song.
        if (serializeSong(onDisk) !== serializeSong(base)) {
          toWrite = mergeSong(base, song, onDisk);
          theirs = onDisk;
        }
      }
    } else {
      await this.files.makeDir(dir);
    }
    const clash = base && theirs && mergeText(base.lyrics, song.lyrics, theirs.lyrics).lost ? theirs : null;
    // The other device's lyrics are only in the file, until it's written over.
    if (base && clash) await this.keepLyrics(base, clash, toWrite);
    await this.files.writeText(path, keepUnknown(raw, toWrite, parseSong, serializeSong));
    if (base && !clash) await this.keepLyrics(base, null, toWrite);
    return toWrite;
  }

  /** The kept earlier versions of the song's lyrics, newest first. A file that can't be read is left out. */
  async lyricsVersions(songId: string): Promise<LyricsVersion[]> {
    const dir = join(this.folder(songId), LYRICS_FOLDER);
    const found: LyricsVersion[] = [];
    for (const name of await this.files.list(dir)) {
      if (!name.endsWith('.json')) continue;
      const text = await this.files.readText(join(dir, name));
      const version = text === null ? null : parseVersion(text);
      if (version) found.push(version);
    }
    return thinVersions(found, new Date(), Infinity);
  }

  /**
   * Keeps the song's lyrics as they are now as a copy, before they are replaced by a restore or a merge
   * (src/core/lyricsHistory.ts `keepBeforeRestore`, src/core/mergeSongs.ts), and returns the copies after.
   * Unlike a save's copy, this one reports a failure: a restore or merge that can't keep what it replaces
   * shouldn't go ahead.
   */
  async keepBeforeRestore(song: Song): Promise<LyricsVersion[]> {
    const now = new Date();
    const versions = await this.lyricsVersions(song.id);
    const copy = keepBeforeRestore(versions, song, now);
    if (!copy) return versions;
    await this.files.makeDir(join(this.folder(song.id), LYRICS_FOLDER));
    await this.files.writeText(this.path(song.id, lyricsVersionFile(copy.id)), serializeVersion(copy));
    const kept = thinVersions([...versions, copy], now);
    const keep = new Set(kept.map((v) => v.id));
    for (const v of versions) if (!keep.has(v.id)) await this.files.remove(this.path(song.id, lyricsVersionFile(v.id)));
    return kept;
  }

  /** The versions of the song's lyrics saved under a name, newest first. A file that can't be read is left out. */
  async savedLyrics(songId: string): Promise<SavedLyrics[]> {
    const dir = join(this.folder(songId), SAVED_LYRICS_FOLDER);
    const found: SavedLyrics[] = [];
    for (const name of await this.files.list(dir)) {
      if (!name.endsWith('.json')) continue;
      const text = await this.files.readText(join(dir, name));
      const saved = text === null ? null : parseSaved(text);
      if (saved) found.push(saved);
    }
    return newestSavedFirst(found);
  }

  /** Writes a saved version of the lyrics (src/core/savedLyrics.ts) into the song's folder. */
  async saveLyrics(songId: string, saved: SavedLyrics): Promise<void> {
    if (!(await this.files.exists(this.folder(songId)))) throw new SongGoneError();
    await this.files.makeDir(join(this.folder(songId), SAVED_LYRICS_FOLDER));
    await this.files.writeText(this.path(songId, savedLyricsFile(saved.id)), serializeSaved(saved));
  }

  /** Deletes a saved version of the lyrics for good. */
  async deleteSavedLyrics(songId: string, id: string): Promise<void> {
    await this.files.remove(this.path(songId, savedLyricsFile(id)));
  }

  /**
   * Keeps the lyrics as they were before this save when it is the day's first change to them
   * (`dueVersion`), and the other device's (`clash`) when the merge left some of its lines out
   * (`keepAtClash`), and thins the oldest copies past the cap. Never fails the save: a copy that can't
   * be written is one the next edit tries again.
   */
  private async keepLyrics(base: Song, clash: Song | null, after: Song): Promise<void> {
    if (base.lyrics === after.lyrics && !clash) return;
    try {
      const now = new Date();
      const versions = await this.lyricsVersions(after.id);
      const due = dueVersion(versions, base, after, now);
      const copies = clash ? keepAtClash(versions, base, clash, after, now) : due ? [due] : [];
      if (copies.length === 0) return;
      await this.files.makeDir(join(this.folder(after.id), LYRICS_FOLDER));
      for (const copy of copies) await this.files.writeText(this.path(after.id, lyricsVersionFile(copy.id)), serializeVersion(copy));
      const keep = new Set(thinVersions([...versions, ...copies], now).map((v) => v.id));
      for (const v of versions) if (!keep.has(v.id)) await this.files.remove(this.path(after.id, lyricsVersionFile(v.id)));
    } catch {
      // The song itself is saved; a copy of its old lyrics is only a convenience.
    }
  }

  /**
   * Moves a finished recording into the song's folder and returns the take for it. The engine records
   * to a temporary file first, so a file iCloud is busy uploading is never one still being written.
   */
  async importRecording(songId: string, tempPath: string, duration: number, name: string, now: Date): Promise<Take> {
    // A song deleted on the other device while this one recorded has no folder now. Making one again
    // would leave a folder with a recording and no song, which the song list can't show: the caller
    // keeps the recording somewhere it can be found instead.
    if (!(await this.files.exists(this.folder(songId)))) throw new SongGoneError();
    const id = newId(now);
    const file = takeFile(id, /\.(\w+)$/.exec(tempPath)?.[1] ?? 'm4a');
    await this.files.makeDir(join(this.folder(songId), 'audio'));
    await this.files.move(tempPath, this.path(songId, file));
    return { id, file, name, duration, recordedAt: now.toISOString(), starred: false, note: '' };
  }

  /**
   * Copies recordings from one song into another before clips pasted there name them (src/core/clipboard.ts
   * `takesToBring`). A take keeps its id and file name, so a file already there is the same recording, pasted
   * before, and isn't copied again.
   */
  async copyTakes(fromSongId: string, toSongId: string, takes: readonly Take[]): Promise<void> {
    await this.copyFiles(fromSongId, toSongId, takes.map((t) => t.file));
  }

  /**
   * Copies files from one song's folder into another's, each to the same place in it (relative to the
   * folder), and returns those it copied. One already there isn't copied again. With `first`, `files` are
   * the places one file may be: only the first that's there is copied, and none being there is no error.
   */
  async copyFiles(fromSongId: string, toSongId: string, files: readonly string[], { first = false }: { first?: boolean } = {}): Promise<string[]> {
    if (!(await this.files.exists(this.folder(toSongId)))) throw new SongGoneError();
    const copied: string[] = [];
    for (const file of files) {
      const from = this.path(fromSongId, file);
      if (first && !(await this.files.exists(from))) continue;
      const to = this.path(toSongId, file);
      if (!(await this.files.exists(to))) {
        await this.files.makeDir(join(this.folder(toSongId), file.split('/').slice(0, -1).join('/') || '.'));
        await this.files.copy(from, to);
        copied.push(file);
      }
      if (first) break;
    }
    return copied;
  }

  /** Removes a file from the song's folder (`relative` to it): one a merge copied in before failing (src/core/mergeSongs.ts). */
  async removeFile(songId: string, relative: string): Promise<void> {
    await this.files.remove(this.path(songId, relative));
  }

  /**
   * Where drums made from `key` already are (`drumFile`, either extension `writeAudio` writes), or
   * null when they haven't been made on this device or the other: the same beats make the same file.
   */
  async findMadeTake(songId: string, key: string): Promise<string | null> {
    return this.findMade(songId, (ext) => drumFile(key, ext));
  }

  /** Moves drums the engine wrote to `tempPath` into the song as `drumFile(key)`, over any copy already there; returns that file. */
  async importMadeTake(songId: string, tempPath: string, key: string): Promise<string> {
    return this.importMade(songId, tempPath, (ext) => drumFile(key, ext));
  }

  /**
   * Removes drums no take lists: made from beats since changed. Only when a song is opened, so undo,
   * which can bring an older beat back while it's open, finds its file still there.
   */
  async cleanMadeTakes(song: Song): Promise<void> {
    const known = new Set([...song.takes, ...(song.deletedTakes ?? []).map((d) => d.take)].map((t) => t.file));
    await this.cleanMade(song.id, 'drums', known);
  }

  /** Where a take (or the `parts` of it a track plays) tuned as `key` says already is (`tunedFile`), or null when it hasn't been made on this device or the other. */
  async findTuned(songId: string, key: string, parts: readonly TakePart[] | null): Promise<string | null> {
    return this.findMade(songId, (ext) => tunedFile(key, ext, parts));
  }

  /** Moves a tuned take the engine wrote to `tempPath` into the song as `tunedFile(key)`; returns that file. */
  async importTuned(songId: string, tempPath: string, key: string, parts: readonly TakePart[] | null): Promise<string> {
    return this.importMade(songId, tempPath, (ext) => tunedFile(key, ext, parts));
  }

  /**
   * Removes tuned takes no track lists, made with settings since changed, unless a mix version would play
   * them (`versionTunes`), so switching back to one doesn't tune again. Only when a song is opened, as `cleanMadeTakes`.
   */
  async cleanTuned(song: Song): Promise<void> {
    const listed = song.tracks.flatMap((t) => Object.values(t.tuned ?? {}).map((x) => x.file));
    const versions = versionTunes(song).flatMap(({ key, parts }) => MADE_EXTS.map((ext) => tunedFile(key, ext, parts)));
    const known = new Set([...listed, ...versions]);
    await this.cleanMade(song.id, 'tuned', known);
    await this.cleanMade(song.id, 'tuned-parts', known);
  }

  /** Where a take (or the `parts` of it a track plays) cleaned as `key` says already is (`cleanedFile`), or null when it hasn't been made on this device or the other. */
  async findCleaned(songId: string, key: string, parts: readonly TakePart[] | null): Promise<string | null> {
    return this.findMade(songId, (ext) => cleanedFile(key, ext, parts));
  }

  /** Moves a cleaned take the engine wrote to `tempPath` into the song as `cleanedFile(key)`; returns that file. */
  async importCleaned(songId: string, tempPath: string, key: string, parts: readonly TakePart[] | null): Promise<string> {
    return this.importMade(songId, tempPath, (ext) => cleanedFile(key, ext, parts));
  }

  /** Removes cleaned takes no track lists: made with settings since changed. Only when a song is opened, as `cleanMadeTakes`. */
  async clearOldCleaned(song: Song): Promise<void> {
    const known = new Set(song.tracks.flatMap((t) => Object.values(t.cleaned ?? {}).map((x) => x.file)));
    await this.cleanMade(song.id, 'cleaned', known);
    await this.cleanMade(song.id, 'cleaned-parts', known);
  }

  /**
   * Moves a time through a room (src/core/realRoom.ts) the engine recorded to `tempPath` into the song; returns its
   * file. Like `importRecording`, a song deleted meanwhile is refused rather than given a folder again.
   */
  async importRoom(songId: string, tempPath: string, roomId: string, n: number): Promise<string> {
    return this.importMade(songId, tempPath, (ext) => roomFile(roomId, n, ext));
  }

  /**
   * Removes the recordings of rooms nothing names anymore, `KEEP_ROOM_DAYS` after they were made. The app can't make
   * one again, so one that isn't named yet stays: undo may bring its room back, or the other device's song file, which
   * names it, may still be on its way. Only when a song is opened.
   */
  async clearOldRooms(song: Song, now: Date): Promise<void> {
    await this.clearOld(song.id, 'rooms', roomFiles(song.tracks), (name) => idTime(roomIdOf(name)), now);
  }

  /** Moves the sound of a stretched clip (src/core/stretch.ts) the engine wrote to `tempPath` into the song; returns its file. */
  async importStretched(songId: string, tempPath: string, takeId: string): Promise<string> {
    return this.importMade(songId, tempPath, (ext) => stretchedFile(takeId, ext));
  }

  /**
   * Removes the sounds of stretches since undone or changed, `KEEP_ROOM_DAYS` after they were made: undo may bring one
   * back, or the other device's song file, which names it, may still be on its way. Only when a song is opened.
   */
  async clearOldStretched(song: Song, now: Date): Promise<void> {
    await this.clearOld(song.id, 'stretched', stretchedFiles(song), (name) => idTime(name.replace(/\.\w+$/, '')), now);
  }

  /** Removes the files in the song's `folder` that `known` doesn't list, made (`madeAt`) more than `KEEP_ROOM_DAYS` ago. */
  private async clearOld(songId: string, folder: string, known: ReadonlySet<string>, madeAt: (name: string) => Date | null, now: Date): Promise<void> {
    for (const name of await this.files.list(join(this.folder(songId), folder))) {
      const made = madeAt(name);
      if (known.has(`${folder}/${name}`) || !made || now.getTime() - made.getTime() < KEEP_ROOM_DAYS * 86_400_000) continue;
      await this.files.remove(this.path(songId, `${folder}/${name}`));
    }
  }

  /** Moves a plugin's settings the engine wrote to `tempPath` into the song as `file` (`pluginStateFile`); returns that file. */
  async importPluginState(songId: string, tempPath: string, file: string): Promise<string> {
    if (!(await this.files.exists(this.folder(songId)))) throw new SongGoneError();
    await this.files.makeDir(join(this.folder(songId), 'plugins'));
    await this.files.move(tempPath, this.path(songId, file));
    return file;
  }

  /**
   * Removes plugin settings no track uses, since changed or the plugin removed, `KEEP_ROOM_DAYS` after they were saved:
   * nothing can make them again, and the other device's song file, which names them, may still be on its way. Only when
   * a song is opened.
   */
  async cleanPluginStates(song: Song, now: Date): Promise<void> {
    // Settings a mix version still holds are kept too, for switching back to it.
    await this.clearOld(song.id, 'plugins', pluginStateFiles([...song.tracks, ...versionTrackMixes(song), ...wholeMixesOf(song)]), pluginStateTime, now);
  }

  private async findMade(songId: string, fileOf: (ext: string) => string): Promise<string | null> {
    for (const ext of MADE_EXTS) {
      const file = fileOf(ext);
      if (await this.files.exists(this.path(songId, file))) return file;
    }
    return null;
  }

  /** A song deleted meanwhile, here or on the other device, is refused, so no folder is made for it again. */
  private async importMade(songId: string, tempPath: string, fileOf: (ext: string) => string): Promise<string> {
    if (!(await this.files.exists(this.folder(songId)))) throw new SongGoneError();
    const file = fileOf(/\.(\w+)$/.exec(tempPath)?.[1] ?? 'm4a');
    await this.files.makeDir(join(this.folder(songId), file.split('/')[0]));
    const to = this.path(songId, file);
    if (await this.files.exists(to)) await this.files.remove(to);
    await this.files.move(tempPath, to);
    return file;
  }

  /** Removes every file in the song's `folder` that `known` doesn't list (as `<folder>/<name>`). */
  private async cleanMade(songId: string, folder: string, known: Set<string>): Promise<void> {
    for (const name of await this.files.list(join(this.folder(songId), folder))) {
      if (!known.has(`${folder}/${name}`)) await this.files.remove(this.path(songId, `${folder}/${name}`));
    }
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

  /**
   * Removes a deleted take's file for good, wherever it is: in deleted/, or still in audio/ when moving
   * it there failed. Not from audio/ while the song as saved lists it as a take: the other device put
   * the take back since this one last read the song, and that file is a recording in use again.
   */
  async removeTrashed(songId: string, relative: string): Promise<void> {
    await this.files.remove(this.path(songId, trashedFile(relative)));
    const text = await this.files.readText(join(this.folder(songId), SONG_FILE));
    let saved: Song | null = null;
    try {
      saved = text ? parseSong(text) : null;
    } catch {
      // Unreadable just now: leave the file, which then shows up as a stray rather than being lost.
      return;
    }
    if (saved?.takes.some((t) => t.file === relative)) return;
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
    if (await this.files.exists(to)) {
      // Deleted before (on this device or the other) and still there: keep its recordings, which this
      // copy may not have, beside it under a name of its own. It's still listed and can be brought back.
      await this.files.move(to, join(trash, `${id}-${newId()}`));
    }
    await this.files.move(this.folder(id), to);
  }

  /**
   * The songs in Recently Deleted, each with `folder`, the name of its folder there: a song deleted
   * twice keeps both copies (`deleteSong`), so the name, not the id, says which one is meant.
   * `unreadable` is the folders of those still downloading from iCloud or damaged.
   */
  async deletedSongs(): Promise<{ songs: DeletedSong[]; unreadable: string[] }> {
    const trash = join(this.root, DELETED);
    const songs: DeletedSong[] = [];
    const unreadable: string[] = [];
    // A loose file isn't a song, as in `listSongs`.
    for (const name of (await this.files.list(trash)).filter((n) => !n.includes('.'))) {
      try {
        const text = await this.files.readText(join(trash, name, SONG_FILE));
        if (text === null) throw new Error('missing');
        songs.push({ ...summarize(parseSong(text)), folder: name });
      } catch {
        unreadable.push(name);
      }
    }
    return { songs: songs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), unreadable };
  }

  /**
   * Brings a deleted song back from its folder in Recently Deleted. When a song with its id is in the
   * list already (the other copy of one deleted twice, or one saved back by an older build), this one
   * comes back as a song of its own rather than failing. Returns the id it came back under, which isn't
   * always the folder's name.
   */
  async restoreSong(folder: string): Promise<string> {
    const from = this.inFolder(DELETED, folder);
    const text = await this.files.readText(join(from, SONG_FILE));
    const song = text === null ? null : parseSong(text);
    const id = song?.id ?? folder;
    if (!(await this.files.exists(this.folder(id)))) {
      await this.files.move(from, this.folder(id));
      return id;
    }
    const copy = newId();
    await this.files.writeText(join(from, SONG_FILE), withId(text!, copy));
    await this.files.move(from, this.folder(copy));
    return copy;
  }

  /**
   * Deletes for good the deleted songs given, by folder: the ones the person was shown, never the
   * whole folder, which may hold a song the other device deleted since (synced in unseen).
   * Deleted scraps are in the folder too and stay (`emptyDeletedScraps`).
   */
  async emptyDeleted(folders: readonly string[]): Promise<void> {
    for (const folder of folders) await this.files.remove(this.inFolder(DELETED, folder));
  }

  /**
   * Removes a song that was made and never changed (New song, then straight back), so leaving one
   * doesn't leave an empty "Untitled song" in the list. Reads the file first: one changed on the other
   * device since is kept, and so is one with a recording in its folder that it doesn't list yet (a
   * take is a file before it's in the song, and the song's save can fail after the file has moved).
   */
  async discardIfUntouched(id: string): Promise<boolean> {
    const song = await this.loadSong(id).catch(() => null);
    if (!song || !isUntouched(song)) return false;
    const audio = await this.files.list(join(this.folder(id), 'audio')).catch(() => ['?']);
    if (audio.length > 0) return false;
    await this.files.remove(this.folder(id));
    return true;
  }

  /** The absolute path of a file in the rummage bin (`Scrap.audio` is a bare file name). */
  scrapPath(file: string): string {
    return this.inFolder(SCRAPS, file);
  }

  /**
   * Every scrap in the rummage bin, newest first, and how many files couldn't be read (still
   * downloading, or damaged). A recording with no `.json` beside it (its details failed to save) is
   * listed too, as a scrap of its own in `found`, for the caller to measure and save.
   */
  async listScraps(): Promise<{ scraps: Scrap[]; unreadable: number; found: Scrap[] }> {
    const all = (await this.files.list(join(this.root, SCRAPS))).filter((n) => !n.startsWith('.'));
    const names = all.filter((n) => n.endsWith('.json'));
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
    const ids = new Set(names.map((n) => n.replace(/\.json$/, '')));
    const heard = new Set(scraps.flatMap((s) => (s.audio ? [s.audio] : [])));
    const found = all
      .filter((n) => AUDIO_FILE.test(n) && !heard.has(n) && !ids.has(n.replace(/\.\w+$/, '')))
      .map((n) => {
        const id = n.replace(/\.\w+$/, '');
        const at = (idTime(id) ?? new Date(0)).toISOString();
        return { version: 1 as const, id, text: '', tags: [], audio: n, duration: 0, createdAt: at, updatedAt: at, usedIn: [] };
      });
    scraps.push(...found);
    scraps.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { scraps, unreadable, found };
  }

  /** The scrap as its file has it now, or null when it's gone (deleted on another device). */
  async loadScrap(id: string): Promise<Scrap | null> {
    return readable(await this.files.readText(this.scrapPath(`${id}.json`)), parseScrap);
  }

  /**
   * Moves recordings left where the engine writes them (`tempDir`) to where they were headed (src/core/recovery.ts): the
   * app was closed or killed while recording, or a recording couldn't be moved into its song. One whose
   * note names a song that still exists goes into that song's audio folder, where `strayRecordings`
   * offers it back; any other goes into the rummage bin, one scrap each. `names` are what's in `tempDir`;
   * only the engine's own recordings (`take-...`) are taken, never a cut or a mix. A recording goes to
   * the bin whenever its song can't be reached, so nothing the microphone heard is lost.
   * Returns the new scraps' file names, for the caller to measure and save (see `listScraps`).
   */
  async rescueRecordings(tempDir: string, names: readonly string[], now: Date): Promise<string[]> {
    const out: string[] = [];
    const { recordings, strayNotes } = leftRecordings(names);
    // The files of one recording of several inputs all go where its one note says, under one id.
    const placed = new Map<string, { target: RecordingTarget; id: string }>();
    const finished = new Set<string>();
    for (const left of recordings) {
      const ext = /\.(\w+)$/.exec(left.audio)?.[1] ?? 'm4a';
      let where = placed.get(left.recording);
      if (!where) {
        const note = left.note ? parseNote(await this.files.readText(join(tempDir, left.note)).catch(() => null)) : null;
        where = { target: whereLeft(note, note?.target.kind === 'song' && isSongFolder(note.target.songId) && (await this.files.exists(this.folder(note.target.songId)))), id: newId(now) };
        placed.set(left.recording, where);
      }
      const channels = inputsOfFile(left.audio);
      if (where.target.kind === 'song') {
        await this.files.makeDir(join(this.folder(where.target.songId), 'audio'));
        await this.files.move(join(tempDir, left.audio), this.path(where.target.songId, recoveredFile(where.id, ext, channels)));
      } else {
        const file = scrapAudioFile(`${where.id}${inputFileSuffix(channels)}`, ext);
        await this.files.makeDir(join(this.root, SCRAPS));
        await this.files.move(join(tempDir, left.audio), this.scrapPath(file));
        out.push(file);
      }
      for (const gone of left.superseded) await this.files.remove(join(tempDir, gone)).catch(() => undefined);
      if (left.note) finished.add(left.note);
    }
    // Only once every file of a recording is safe: a failed move above leaves the note, and everything, for next launch.
    for (const note of finished) await this.files.remove(join(tempDir, note)).catch(() => undefined);
    for (const note of strayNotes) await this.files.remove(join(tempDir, note)).catch(() => undefined);
    return out;
  }

  /** Writes the scrap, merging with the file when it changed since `base` (another device, or a song it was put in from), as `saveSong` does. `base` is null for a new one. */
  async saveScrap(scrap: Scrap, base: Scrap | null): Promise<Scrap> {
    await this.files.makeDir(join(this.root, SCRAPS));
    let toWrite = scrap;
    const file = this.scrapPath(`${scrap.id}.json`);
    let raw = base ? await this.files.readText(file) : null;
    // Deleted on another device while it was being changed here: it comes back with its recording, since
    // writing only its words would leave the recording behind.
    if (base && raw === null && (await this.files.exists(join(this.root, DELETED, `${scrap.id}.json`)))) {
      await this.restoreScrap(scrap.id);
      raw = await this.files.readText(file);
    }
    if (base) {
      const onDisk = replaceable(raw, parseScrap);
      if (onDisk && serializeScrap(onDisk) !== serializeScrap(parseScrap(serializeScrap(base)))) toWrite = mergeScrap(base, scrap, onDisk);
    }
    await this.files.writeText(file, keepUnknown(raw, toWrite, parseScrap, serializeScrap));
    return toWrite;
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

  /** Where scraps are, and where deleted ones wait (src/core/scrapTrash.ts). */
  private get scrapFolders(): ScrapFolders {
    return { scraps: join(this.root, SCRAPS), trash: join(this.root, DELETED) };
  }

  /** Moves a scrap and its recording to Recently Deleted, from where `restoreScrap` brings it back. */
  async deleteScrap(scrap: Scrap): Promise<void> {
    await trashScrap(this.files, this.scrapFolders, scrap);
  }

  /** The scraps in Recently Deleted, newest first, and the names of those that couldn't be read. */
  async deletedScraps(): Promise<{ scraps: DeletedScrap[]; unreadable: string[] }> {
    return trashedScraps(this.files, this.scrapFolders);
  }

  /** Brings a deleted scrap back by its name in Recently Deleted; returns the id it came back under. */
  async restoreScrap(name: string): Promise<string> {
    return untrashScrap(this.files, this.scrapFolders, name);
  }

  /** Deletes for good the deleted scraps given, by name, as `emptyDeleted` does songs. */
  async emptyDeletedScraps(names: readonly string[]): Promise<void> {
    // Not a sound a scrap still there has, nor one that was since saved with a name.
    const gone = await emptyScraps(this.files, this.scrapFolders, names);
    if (gone.length === 0) return;
    const kept = new Set((await this.listScraps()).scraps.flatMap((s) => (s.sound ? [s.sound.id] : [])));
    for (const id of gone) if (!kept.has(id) && !(await this.files.exists(this.soundPath(id)))) await this.files.remove(this.inFolder(SOUNDS, id));
  }

  /**
   * What the `.json` files in one of the app's own folders hold, in no order, and how many couldn't be read
   * (still downloading from iCloud, damaged, or naming something outside the folder), for the screen that
   * lists them to say so: left out without a word, they'd look deleted.
   */
  private async readAll<T>(folder: string, parse: (text: string) => T | null): Promise<{ found: T[]; unreadable: number }> {
    const found: T[] = [];
    let unreadable = 0;
    for (const name of await this.files.list(join(this.root, folder))) {
      if (!name.endsWith('.json') || name.startsWith('.')) continue;
      try {
        const text = await this.files.readText(join(this.root, folder, name));
        // Deleted since the folder was listed.
        if (text === null) continue;
        const value = parse(text);
        if (value) found.push(value);
        else unreadable++;
      } catch {
        unreadable++;
      }
    }
    return { found, unreadable };
  }

  // ==== Setlists ====

  private setlistPath(id: string): string {
    return this.inFolder(SETLISTS, `${id}.json`);
  }

  /** Every readable setlist, most recently changed first, and how many couldn't be read. */
  async listSetlists(): Promise<{ setlists: Setlist[]; unreadable: number }> {
    const { found, unreadable } = await this.readAll(SETLISTS, parseSetlist);
    return { setlists: found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), unreadable };
  }

  async loadSetlist(id: string): Promise<Setlist | null> {
    return readable(await this.files.readText(this.setlistPath(id)), parseSetlist);
  }

  /** Writes the setlist, merging with the file when another device changed it since `base`, as `saveSong` does. */
  async saveSetlist(setlist: Setlist, base: Setlist | null): Promise<Setlist> {
    await this.files.makeDir(join(this.root, SETLISTS));
    let toWrite = setlist;
    const raw = base ? await this.files.readText(this.setlistPath(setlist.id)) : null;
    if (base) {
      const onDisk = replaceable(raw, parseSetlist);
      // By what's in it, as `saveSong` does: a merge keeps the later of the two devices' times.
      if (onDisk && serializeSetlist(onDisk) !== serializeSetlist(base)) toWrite = mergeSetlist(base, setlist, onDisk);
    }
    await this.files.writeText(this.setlistPath(setlist.id), keepUnknown(raw, toWrite, parseSetlist, serializeSetlist));
    return toWrite;
  }

  async deleteSetlist(id: string): Promise<void> {
    await this.files.remove(this.setlistPath(id));
  }

  // ==== Saved sounds ====

  private soundPath(id: string, file = ''): string {
    return this.inFolder(SOUNDS, file ? `${id}/${file}` : `${id}.json`);
  }

  /** Every readable saved sound, in no order (`sortedSounds`), and how many couldn't be read. */
  async listSounds(): Promise<{ sounds: SavedSound[]; unreadable: number }> {
    const { found, unreadable } = await this.readAll(SOUNDS, parseSavedSound);
    return { sounds: found, unreadable };
  }

  /**
   * Saves a sound made from a track of `songId` (`soundFromTrack`): its plugins' settings are copied
   * from the song first, so a sound is never written that names a file it hasn't got.
   */
  async saveSound(sound: SavedSound, songId: string, copies: readonly FileCopy[], from: Library = this): Promise<void> {
    await this.saveSoundFiles(sound.id, songId, copies, from);
    await this.files.writeText(this.soundPath(sound.id), serializeSavedSound(sound));
  }

  /**
   * The plugin settings of a sound copied from `songId` in `from`, which is another library for the guitar's sounds
   * (src/state/guitar.ts). On its own, for a sound kept in a scrap (`Scrap.sound`): its files are where a saved sound's are,
   * with no `.json` beside them, so nothing lists it.
   */
  async saveSoundFiles(soundId: string, songId: string, copies: readonly FileCopy[], from: Library = this): Promise<void> {
    await this.files.makeDir(join(this.root, SOUNDS));
    for (const c of copies) {
      const to = this.soundPath(soundId, c.to);
      if (await this.files.exists(to)) await this.files.remove(to);
      await this.files.copy(from.path(songId, c.from), to);
    }
  }

  /** The absolute path of one of a saved sound's plugin settings files (`TrackPlugin.state` in it). */
  soundFile(soundId: string, file: string): string {
    return this.soundPath(soundId, file);
  }

  /** Writes the sound as it is now (a new name). Its plugins' settings stay where they are. */
  async renameSound(sound: SavedSound): Promise<void> {
    const path = this.soundPath(sound.id);
    const raw = await this.files.readText(path);
    replaceable(raw, parseSavedSound);
    await this.files.writeText(path, keepUnknown(raw, sound, (t) => parseSavedSound(t)!, serializeSavedSound));
  }

  /** Removes the sound and its plugins' settings. Tracks it was picked on keep their effects. */
  async deleteSound(id: string): Promise<void> {
    await this.files.remove(this.soundPath(id));
    await this.files.remove(this.inFolder(SOUNDS, id));
  }

  /** Copies a saved sound's plugin settings into a song (`withSavedSound`'s copies), before the song names them. `into` is another library's song: the guitar's own. */
  async copySoundFiles(soundId: string, songId: string, copies: readonly FileCopy[], into: Library = this): Promise<void> {
    await into.copyIn(songId, copies, (file) => this.soundPath(soundId, file));
  }

  /** Copies files into a song, each from where `from` says it is, before the song names them. */
  async copyIn(songId: string, copies: readonly FileCopy[], from: (file: string) => string): Promise<void> {
    if (!(await this.files.exists(this.folder(songId)))) throw new SongGoneError();
    for (const c of copies) {
      await this.files.makeDir(join(this.folder(songId), c.to.split('/')[0]));
      await this.files.copy(from(c.from), this.path(songId, c.to));
    }
  }

  // ==== Drum kits ====

  private kitPath(id: string, file = ''): string {
    return this.inFolder(KITS, file ? `${id}/${file}` : `${id}.json`);
  }

  /** Every readable kit, in no order (`sortedKits`), and how many couldn't be read. */
  async listKits(): Promise<{ kits: DrumKit[]; unreadable: number }> {
    const { found, unreadable } = await this.readAll(KITS, parseKit);
    return { kits: found, unreadable };
  }

  /** Saves a kit made from a track of `songId` (`kitFrom`): its files are copied first, so a kit never names one it hasn't got. */
  async saveKit(kit: DrumKit, songId: string, copies: readonly FileCopy[]): Promise<void> {
    await this.files.makeDir(join(this.root, KITS));
    await this.files.makeDir(this.inFolder(KITS, kit.id));
    for (const c of copies) {
      const to = this.kitPath(kit.id, c.to);
      if (await this.files.exists(to)) await this.files.remove(to);
      await this.files.copy(this.path(songId, c.from), to);
    }
    await this.files.writeText(this.kitPath(kit.id), serializeKit(kit));
  }

  /** Writes the kit as it is now (a new name). */
  async renameKit(kit: DrumKit): Promise<void> {
    const path = this.kitPath(kit.id);
    const raw = await this.files.readText(path);
    replaceable(raw, parseKit);
    await this.files.writeText(path, keepUnknown(raw, kit, (t) => parseKit(t)!, serializeKit));
  }

  /** Removes the kit and its files. Songs it was picked in have their own copies. */
  async deleteKit(id: string): Promise<void> {
    await this.files.remove(this.kitPath(id));
    await this.files.remove(this.inFolder(KITS, id));
  }

  /** Copies a kit's files into a song (`kitCopies`), before the track names them. One already there is the same file. */
  async copyKitFiles(kitId: string, songId: string, copies: readonly FileCopy[]): Promise<void> {
    if (!(await this.files.exists(this.folder(songId)))) throw new SongGoneError();
    for (const c of copies) {
      const to = this.path(songId, c.to);
      if (await this.files.exists(to)) continue;
      await this.files.makeDir(join(this.folder(songId), 'samples'));
      await this.files.copy(this.kitPath(kitId, c.from), to);
    }
  }

  /** Moves a sound file the person picked (a copy in the cache) into the song's `samples/`; returns that file. */
  async importSample(songId: string, tempPath: string, name: string, now: Date): Promise<string> {
    if (!(await this.files.exists(this.folder(songId)))) throw new SongGoneError();
    const file = sampleFile(newId(now), /\.(\w+)$/.exec(name)?.[1] ?? 'wav');
    await this.files.makeDir(join(this.folder(songId), 'samples'));
    await this.files.move(tempPath, this.path(songId, file));
    return file;
  }

  // ==== Plugin presets ====

  private pluginPresetPath(file: string): string {
    return this.inFolder(PLUGIN_PRESETS, file);
  }

  /** Every readable preset of the owner's, for every plugin, in no order (`presetsFor`), and how many couldn't be read. */
  async listPluginPresets(): Promise<{ presets: PluginPreset[]; unreadable: number }> {
    const { found, unreadable } = await this.readAll(PLUGIN_PRESETS, parsePluginPreset);
    return { presets: found, unreadable };
  }

  /** Saves the plugin settings file `stateFile` of song `songId` as `preset`: the settings are copied first, so a preset is never written without them. */
  async savePluginPreset(preset: PluginPreset, songId: string, stateFile: string): Promise<void> {
    await this.files.makeDir(join(this.root, PLUGIN_PRESETS));
    const to = this.pluginPresetPath(pluginPresetFile(preset.id));
    if (await this.files.exists(to)) await this.files.remove(to);
    await this.files.copy(this.path(songId, stateFile), to);
    await this.files.writeText(this.pluginPresetPath(`${preset.id}.json`), serializePluginPreset(preset));
  }

  /** Writes the preset as it is now (a new name). Its settings stay where they are. */
  async renamePluginPreset(preset: PluginPreset): Promise<void> {
    const path = this.pluginPresetPath(`${preset.id}.json`);
    const raw = await this.files.readText(path);
    replaceable(raw, parsePluginPreset);
    await this.files.writeText(path, keepUnknown(raw, preset, (t) => parsePluginPreset(t)!, serializePluginPreset));
  }

  /** Removes the preset and its settings. Tracks it was picked on keep their settings. */
  async deletePluginPreset(id: string): Promise<void> {
    await this.files.remove(this.pluginPresetPath(`${id}.json`));
    await this.files.remove(this.pluginPresetPath(pluginPresetFile(id)));
  }

  /** Copies a preset's settings into a song as `file` (`pluginStateFile`), before a track names it; returns that file. */
  async copyPluginPreset(id: string, songId: string, file: string): Promise<string> {
    if (!(await this.files.exists(this.folder(songId)))) throw new SongGoneError();
    await this.files.makeDir(join(this.folder(songId), 'plugins'));
    await this.files.copy(this.pluginPresetPath(pluginPresetFile(id)), this.path(songId, file));
    return file;
  }

  // ==== Albums ====

  private albumPath(id: string): string {
    return this.inFolder(ALBUMS, `${id}.json`);
  }

  /** Where an album's cover art is, from its `cover` file name. */
  coverPath(file: string): string {
    return this.inFolder(ALBUMS, file);
  }

  /** Every readable album, most recently changed first, and how many couldn't be read. */
  async listAlbums(): Promise<{ albums: Album[]; unreadable: number }> {
    const { found, unreadable } = await this.readAll(ALBUMS, parseAlbum);
    return { albums: found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), unreadable };
  }

  async loadAlbum(id: string): Promise<Album | null> {
    return readable(await this.files.readText(this.albumPath(id)), parseAlbum);
  }

  /** Writes the album, merging with the file when another device changed it since `base`, as `saveSong` does. */
  async saveAlbum(album: Album, base: Album | null): Promise<Album> {
    await this.files.makeDir(join(this.root, ALBUMS));
    let toWrite = album;
    const raw = base ? await this.files.readText(this.albumPath(album.id)) : null;
    if (base) {
      const onDisk = replaceable(raw, parseAlbum);
      if (onDisk && serializeAlbum(onDisk) !== serializeAlbum(base)) toWrite = mergeAlbum(base, album, onDisk);
    }
    await this.files.writeText(this.albumPath(album.id), keepUnknown(raw, toWrite, parseAlbum, serializeAlbum));
    return toWrite;
  }

  /**
   * Moves a picture chosen for cover art into the albums folder as `file` (`coverFile`). The picker's
   * temporary copy is moved, never copied, like a recording.
   */
  async importCover(file: string, tempPath: string): Promise<void> {
    await this.files.makeDir(join(this.root, ALBUMS));
    await this.files.move(tempPath, this.coverPath(file));
  }

  /** Deletes a cover art file the album no longer names. */
  async removeCover(file: string): Promise<void> {
    await this.files.remove(this.coverPath(file));
  }

  /** Deletes an album and its cover art. The songs on it stay where they are. */
  async deleteAlbum(album: Album): Promise<void> {
    if (album.cover) await this.files.remove(this.coverPath(album.cover));
    await this.files.remove(this.albumPath(album.id));
  }

  // ==== Ear training ====

  private earPath(): string {
    return join(this.root, EAR_FOLDER, EAR_FILE);
  }

  /** The last Check the mix of a song, kept for the MCP (src/core/mixCheck.ts `SavedMixCheck`); null when there is none or it can't be read. */
  async loadMixCheck(songId: string): Promise<SavedMixCheck | null> {
    try {
      return parseSavedMixCheck(await this.files.readText(this.path(songId, MIX_CHECK_FILE)));
    } catch {
      return null;
    }
  }

  /** Keeps a song's last check beside it. A song deleted meanwhile is not brought back by it. */
  async saveMixCheck(songId: string, check: SavedMixCheck): Promise<void> {
    if (!(await this.files.exists(this.path(songId, SONG_FILE)))) return;
    await this.files.writeText(this.path(songId, MIX_CHECK_FILE), JSON.stringify(check, null, 2));
  }

  /** Every device's installed plugins (src/core/installedPlugins.ts), for the MCP; the ones that can't be read are left out. */
  async loadInstalledPlugins(): Promise<SavedInstalledPlugins[]> {
    const dir = join(this.root, INSTALLED_PLUGINS_FOLDER);
    const out: SavedInstalledPlugins[] = [];
    for (const name of await this.files.list(dir)) {
      if (!name.endsWith('.json')) continue;
      try {
        const saved = parseSavedInstalledPlugins(await this.files.readText(join(dir, name)));
        if (saved) out.push(saved);
      } catch {
        // A file iCloud hasn't downloaded yet: the device shows up once it has.
      }
    }
    return out.sort((a, b) => a.device.localeCompare(b.device));
  }

  /** Keeps this device's plugins in the library. Writes nothing when they're the ones already there, since iCloud syncs every write. */
  async saveInstalledPlugins(saved: SavedInstalledPlugins): Promise<void> {
    const path = join(this.root, INSTALLED_PLUGINS_FOLDER, installedPluginsFile(saved.device));
    const before = parseSavedInstalledPlugins(await this.files.readText(path).catch(() => null));
    if (before && samePlugins(before, saved)) return;
    await this.files.makeDir(join(this.root, INSTALLED_PLUGINS_FOLDER));
    await this.files.writeText(path, JSON.stringify(saved, null, 2));
  }

  /** Ear training's progress (src/core/ear.ts), or the start when there's none or it can't be read. */
  async loadEarProgress(): Promise<EarProgress> {
    try {
      const text = await this.files.readText(this.earPath());
      return text === null ? NO_PROGRESS : parseProgress(text);
    } catch {
      return NO_PROGRESS;
    }
  }

  /**
   * Writes the progress put together with what the file holds now (`mergeProgress`), so answers given
   * on the other device meanwhile are kept; returns what was written.
   */
  async saveEarProgress(progress: EarProgress): Promise<EarProgress> {
    const raw = await this.files.readText(this.earPath()).catch(() => null);
    const merged = mergeProgress(readable(raw, parseProgress) ?? NO_PROGRESS, progress);
    await this.files.makeDir(join(this.root, EAR_FOLDER));
    await this.files.writeText(this.earPath(), keepUnknown(raw, merged, parseProgress, serializeProgress));
    return merged;
  }
}

/**
 * An in-memory `Files`, for tests and for the web preview (where there's no file system). Folders
 * exist implicitly once something is written under them, or after `makeDir`.
 */
export class MemoryFiles implements Files {
  readonly data = new Map<string, string>();
  /** Conflict versions of a file (`Files.conflicts`), for tests. */
  readonly conflictData = new Map<string, string[]>();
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
  async copy(from: string, to: string): Promise<void> {
    if (await this.exists(to)) throw new Error(`${to} already exists`);
    const text = this.data.get(from);
    if (text === undefined) throw new Error(`${from} doesn't exist`);
    this.data.set(to, text);
  }
  async conflicts(path: string): Promise<string[]> {
    return this.conflictData.get(path) ?? [];
  }
  async resolveConflicts(path: string): Promise<void> {
    this.conflictData.delete(path);
  }
  async remove(path: string): Promise<void> {
    for (const p of [...this.data.keys()]) if (p === path || p.startsWith(path + '/')) this.data.delete(p);
    for (const d of [...this.dirs]) if (d === path || d.startsWith(path + '/')) this.dirs.delete(d);
  }
}

/**
 * Moves every song (and Recently Deleted, the setlists and the albums) from one songs folder to another, for turning iCloud Drive
 * on or off. A song already in the target (synced there from another device) is left where it was
 * rather than overwritten. Returns how many songs moved and how many were left behind.
 */
export async function moveSongs(files: Files, fromRoot: string, toRoot: string): Promise<MovedSongs> {
  const result: MovedSongs = { moved: 0, left: 0, failed: 0 };
  await files.makeDir(toRoot);
  const move = async (from: string, to: string): Promise<boolean> => {
    try {
      await files.move(from, to);
      return true;
    } catch (e) {
      result.failed++;
      result.error ??= e;
      return false;
    }
  };
  for (const name of await files.list(fromRoot)) {
    if (name.startsWith('.')) continue;
    // Deleted songs, setlists, albums, the rummage bin's files and ear training's progress move one by one, keeping any already there.
    if (OWN_FOLDERS.has(name)) {
      for (const inner of await files.list(join(fromRoot, name))) {
        if (!(await files.exists(join(toRoot, name, inner)))) {
          await files.makeDir(join(toRoot, name));
          await move(join(fromRoot, name, inner), join(toRoot, name, inner));
        }
      }
      continue;
    }
    if (!(await files.exists(join(fromRoot, name, SONG_FILE)))) continue;
    if (await files.exists(join(toRoot, name))) {
      result.left++;
      continue;
    }
    if (await move(join(fromRoot, name), join(toRoot, name))) result.moved++;
  }
  return result;
}
