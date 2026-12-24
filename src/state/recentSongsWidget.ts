import { SongFiles } from '../../modules/song-files';
import type { SongSummary } from '../core/types';
import { widgetJson, widgetWave, widgetWaveSong, type WidgetWave } from '../core/widget';
import { readSongPicture } from './peaks';
import type { Storage } from './storage';

/** How long the songs wait for the newest one's waveform, so the widget isn't drawn without it and then again with it. */
const WAVE_WAIT_MS = 2000;

let written: string | null = null;
/** The last waveform read, and the song it's of, as it was then. */
let last: { id: string; updatedAt: string; wave: WidgetWave } | null = null;
let turn = 0;

/**
 * Gives the Recent songs widget what it shows (src/core/widget.ts), rewritten only when that changed. Called whenever
 * the song list is read. A waveform that takes long to read (iCloud still bringing the recording over) doesn't hold the
 * songs back: they're written with the one the song had before, or none, and again once it's read.
 */
export async function updateRecentSongsWidget(songs: readonly SongSummary[], storage: Storage): Promise<void> {
  if (!SongFiles) return;
  const mine = ++turn;
  const song = widgetWaveSong(songs);
  const before = song && last?.id === song.id ? last : null;
  if (!song || before?.updatedAt === song.updatedAt) return write(widgetJson(songs, before?.wave ?? null));
  const late = setTimeout(() => mine === turn && write(widgetJson(songs, before?.wave ?? null)), WAVE_WAIT_MS);
  const wave = widgetWave(await readSongPicture(song.id, storage).catch(() => []));
  clearTimeout(late);
  // The list was read again meanwhile, and that reading writes it.
  if (mine !== turn) return;
  if (wave) last = { id: song.id, updatedAt: song.updatedAt, wave };
  write(widgetJson(songs, wave ?? before?.wave ?? null));
}

function write(json: string) {
  if (!SongFiles || json === written) return;
  written = json;
  SongFiles.updateRecentSongs(json).catch(() => (written = null));
}
