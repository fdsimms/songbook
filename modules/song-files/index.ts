import { requireOptionalNativeModule } from 'expo';

/** modules/song-files/ios/SongFilesModule.swift. Null where it isn't built in (the web preview). */
export interface SongFilesNative {
  folders(): Promise<{ local: string; icloud?: string; temp: string; recording?: string; inbox?: string }>;
  list(path: string): Promise<string[]>;
  exists(path: string): Promise<boolean>;
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<void>;
  makeDir(path: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  /** Copies a file; fails if `to` exists. */
  copy(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  ensureDownloaded(path: string): Promise<void>;
  /** The text of each version iCloud kept aside as a conflict (two devices saved while out of touch). */
  conflicts(path: string): Promise<string[]>;
  /** Marks the file's conflict versions dealt with and removes them. */
  resolveConflicts(path: string): Promise<void>;
  /** When "Record an idea" was pressed outside the app and not yet acted on (an ISO date), taking it. */
  takeRecordRequest(): Promise<string | null>;
  /** Writes what the Recent songs widget shows (src/core/widget.ts `widgetJson`) and has it redrawn. */
  updateRecentSongs(json: string): Promise<void>;
  /** Writes the songs the share extension offers under "Add to a song" (src/core/widget.ts `shareSongsJson`). */
  updateShareSongs(json: string): Promise<void>;
  /** Opens the share sheet with all these files at once (stems); resolves when it's closed. */
  shareFiles(paths: string[]): Promise<void>;
  /** Fires when "Record an idea" leaves a request while the app is running (already open, say). */
  addListener(event: 'onRecordRequest', listener: () => void): { remove(): void };
}

export const SongFiles = requireOptionalNativeModule<SongFilesNative>('SongFiles');
