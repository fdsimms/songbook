import { dayKeyOf } from './dates';
import { diffCounts, lineDiff } from './lineDiff';
import { editSong } from './song';
import type { Song } from './types';

/**
 * Earlier versions of a song's lyrics, to look back at and restore. Undo only reaches back to when the
 * song was opened; these reach back to yesterday or last month.
 *
 * One copy is kept a day at most: the lyrics as they were just before the first edit of that day. Each
 * is its own small file in the song's folder (`lyrics/<day>.json`, written once and never edited), not
 * a list inside song.json, so iCloud Drive syncs them like any file and two devices can never write
 * the same file differently: a copy's id is its day, so both devices' copy for a day is the same one.
 * That is why `mergeSong` needs no knowledge of them.
 *
 * Restoring is an ordinary edit of the lyrics (`restoreLyrics`), so Undo takes it back. Nothing here
 * writes a word: a version is only ever lyrics the person wrote.
 */

export interface LyricsVersion {
  /** The local calendar day the copy was taken on, "2026-12-15", and its file's name. A second copy that day (`keepBeforeRestore`) adds the time: "2026-12-15-143005". */
  id: string;
  /** When the copy was taken. */
  keptAt: string;
  /** When these lyrics were last changed, so the list can say how old they are. */
  asOf: string;
  lyrics: string;
}

/** The folder in a song's folder holding them. */
export const LYRICS_FOLDER = 'lyrics';

/** Most copies kept. Past it, the oldest are thinned (`thinVersions`). */
export const MOST_VERSIONS = 60;

/** Copies this old or older are thinned to one a month once there are more than `MOST_VERSIONS`. */
const THIN_AFTER_DAYS = 60;

export function lyricsVersionFile(id: string): string {
  return `${LYRICS_FOLDER}/${id}.json`;
}

export function serializeVersion(v: LyricsVersion): string {
  return JSON.stringify(v, null, 2) + '\n';
}

/** A copy read back from its file, or null when the file isn't one (damaged, or something else). */
export function parseVersion(text: string): LyricsVersion | null {
  try {
    const v = JSON.parse(text) as Partial<LyricsVersion> | null;
    if (!v || typeof v.id !== 'string' || !/^\d{4}-\d{2}-\d{2}(-\d{6})?$/.test(v.id) || typeof v.lyrics !== 'string') return null;
    const keptAt = typeof v.keptAt === 'string' ? v.keptAt : '';
    return { id: v.id, keptAt, asOf: typeof v.asOf === 'string' && v.asOf ? v.asOf : keptAt, lyrics: v.lyrics };
  } catch {
    return null;
  }
}

/**
 * The copy to keep for a save that changes the lyrics, or null when none is due. `before` is the song
 * as last saved (what was on disk before this save) and `after` what is being saved. A copy is due
 * when the lyrics changed, the earlier ones weren't blank, no copy was taken today, and the newest copy
 * isn't already these words (a restore, or an undo, back to a kept version).
 */
export function dueVersion(versions: readonly LyricsVersion[], before: Pick<Song, 'lyrics' | 'updatedAt'>, after: Pick<Song, 'lyrics'>, now: Date): LyricsVersion | null {
  if (before.lyrics === after.lyrics || !before.lyrics.trim()) return null;
  const id = dayKeyOf(now);
  if (versions.some((v) => v.id.startsWith(id))) return null;
  if (newestFirst(versions)[0]?.lyrics === before.lyrics) return null;
  return { id, keptAt: now.toISOString(), asOf: before.updatedAt, lyrics: before.lyrics };
}

/** Newest first. */
export function newestFirst(versions: readonly LyricsVersion[]): LyricsVersion[] {
  return [...versions].sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/**
 * The copies to keep: all of them up to `most`; past that, copies at least `THIN_AFTER_DAYS` old are cut
 * to one a month (the newest of each month), then the oldest go until `most` remain. Newest first.
 */
export function thinVersions(versions: readonly LyricsVersion[], now: Date, most = MOST_VERSIONS): LyricsVersion[] {
  let list = newestFirst(versions);
  if (list.length <= most) return list;
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - THIN_AFTER_DAYS);
  const months = new Set<string>();
  list = list.filter((v) => {
    if (v.id >= dayKeyOf(cutoff)) return true;
    const month = v.id.slice(0, 7);
    if (months.has(month)) return false;
    months.add(month);
    return true;
  });
  return list.slice(0, most);
}

/**
 * The copy to keep just before a restore, so the lyrics being replaced are never lost, even when today
 * already has its copy: a second one for the day, its id with the time added. Null when the lyrics are
 * blank or the newest copy already holds them.
 */
export function keepBeforeRestore(versions: readonly LyricsVersion[], song: Pick<Song, 'lyrics' | 'updatedAt'>, now: Date): LyricsVersion | null {
  if (!song.lyrics.trim() || newestFirst(versions)[0]?.lyrics === song.lyrics) return null;
  const day = dayKeyOf(now);
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join('');
  const id = versions.some((v) => v.id === day) ? `${day}-${time}` : day;
  if (versions.some((v) => v.id === id)) return null;
  return { id, keptAt: now.toISOString(), asOf: song.updatedAt, lyrics: song.lyrics };
}

/**
 * The copies to keep for a save that merged another device's lyrics and left some of its lines out,
 * because both changed the same ones (src/core/mergeText.ts): the day's copy of `before` when one is due,
 * then the other device's lyrics, `theirs`, with the time added. The day's first, since `dueVersion`
 * keeps none once today has any.
 */
export function keepAtClash(versions: readonly LyricsVersion[], before: Pick<Song, 'lyrics' | 'updatedAt'>, theirs: Pick<Song, 'lyrics' | 'updatedAt'>, after: Pick<Song, 'lyrics'>, now: Date): LyricsVersion[] {
  const due = dueVersion(versions, before, after, now);
  const other = keepBeforeRestore(due ? [...versions, due] : versions, theirs, now);
  return [...(due ? [due] : []), ...(other ? [other] : [])];
}

/** The day a copy's id names, "2026-12-15". */
export function versionDay(v: Pick<LyricsVersion, 'id'>): string {
  return v.id.slice(0, 10);
}

/** The song with the lyrics put back to a kept copy: an ordinary edit, which Undo takes back. */
export function restoreLyrics(song: Song, version: Pick<LyricsVersion, 'lyrics'>, now: Date): Song {
  return version.lyrics === song.lyrics ? song : editSong(song, { lyrics: version.lyrics }, now);
}

/**
 * What restoring a copy would do to the lyrics: how many lines it takes out, and how many it brings back.
 * Counted by the same line diff Compare shows (src/core/lineDiff.ts), so a row and its Compare agree.
 */
export function lineChanges(version: Pick<LyricsVersion, 'lyrics'>, current: string): { removed: number; added: number } {
  return diffCounts(lineDiff(current, version.lyrics));
}
