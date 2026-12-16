import { integratedLoudness } from './loudness';
import { SQUASHED_DB } from './mixCheck';
import { limitedDb, loudnessTarget, planGainDb, planToward, type MasterPlan, type MixLoudness, type MixMeasure } from './mixdown';
import { exportFileName } from './song';
import type { Album } from './types';

/**
 * Mastering an album: every song shared at one loudness (Share mix's choices, src/core/mixdown.ts), each
 * nudged up or down by its own trim, with what goes between songs (nothing, a gap of silence, or a
 * crossfade) written into the files themselves, since streaming services and music apps play an album's
 * files back to back. Saved in the album's file (`Album.mastering`), so it syncs with the album.
 *
 * Every song is rendered once with its own plan (`songPlan`), and the files are put together from those
 * renders by the engine's `join`, which only copies the pieces `albumFiles` lists to where they go,
 * ramping each piece's start and end.
 */

/** What goes between one song and the next. */
export type Between = 'none' | 'gap' | 'crossfade';

export const BETWEEN: readonly Between[] = ['none', 'gap', 'crossfade'];

export interface AlbumMastering {
  loudness: MixLoudness;
  /** dB up (positive) or down from the album's loudness, by song id. A song not listed is 0. */
  trims: Record<string, number>;
  between: Between;
}

export const DEFAULT_MASTERING: AlbumMastering = { loudness: 'streaming', trims: {}, between: 'gap' };

/** Seconds of silence after each song but the last, with `gap`. */
export const GAP_SECONDS = 2;
/** How long one song fades into the next, with `crossfade`, at most: never past half of either song. */
export const CROSSFADE_SECONDS = 3;
/** How far a trim goes, in dB, and in what steps. */
export const TRIM_MIN = -6;
export const TRIM_MAX = 3;
export const TRIM_STEP = 1;
/** How much of each song either side of a change the preview plays, in seconds. */
export const PREVIEW_SECONDS = 10;
/** Silence between one change and the next in the preview. */
const PREVIEW_PAUSE = 1;
/** The preview's fade into and out of each change, so it doesn't start or stop on a cut. */
const PREVIEW_FADE = 0.5;

export function masteringOf(album: Pick<Album, 'mastering'>): AlbumMastering {
  return album.mastering ?? DEFAULT_MASTERING;
}

const LOUDNESS_CHOICES: readonly MixLoudness[] = ['asis', 'streaming', 'loud'];

/** The mastering as read from an album's file: anything missing or out of range is the default. Absent stays absent. */
export function parseMastering(raw: unknown): AlbumMastering | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const trims: Record<string, number> = {};
  if (r.trims && typeof r.trims === 'object') {
    for (const [id, db] of Object.entries(r.trims as Record<string, unknown>)) {
      if (typeof db === 'number' && Number.isFinite(db) && db !== 0) trims[id] = clampTrim(db);
    }
  }
  return {
    loudness: (LOUDNESS_CHOICES as readonly unknown[]).includes(r.loudness) ? (r.loudness as MixLoudness) : DEFAULT_MASTERING.loudness,
    trims,
    between: (BETWEEN as readonly unknown[]).includes(r.between) ? (r.between as Between) : DEFAULT_MASTERING.between,
  };
}

function clampTrim(db: number): number {
  return Math.max(TRIM_MIN, Math.min(TRIM_MAX, Math.round(db / TRIM_STEP) * TRIM_STEP));
}

export function trimOf(mastering: AlbumMastering, songId: string): number {
  return mastering.trims[songId] ?? 0;
}

/** The mastering with `changes`, a trim of 0 dropped rather than kept. */
export function editMastering(mastering: AlbumMastering, changes: Partial<Pick<AlbumMastering, 'loudness' | 'between'>> & { trim?: { songId: string; db: number } }): AlbumMastering {
  const { trim, ...rest } = changes;
  const trims = { ...mastering.trims };
  if (trim) {
    const db = clampTrim(trim.db);
    if (db === 0) delete trims[trim.songId];
    else trims[trim.songId] = db;
  }
  return { ...mastering, ...rest, trims };
}

/**
 * Two devices' changes since `base`: the loudness and what goes between from whichever side changed it
 * (ours when both did), and each song's trim the same way.
 */
export function mergeMastering(base: AlbumMastering | undefined, ours: AlbumMastering | undefined, theirs: AlbumMastering | undefined): AlbumMastering | undefined {
  if (!ours && !theirs) return undefined;
  const b = base ?? DEFAULT_MASTERING;
  const o = ours ?? DEFAULT_MASTERING;
  const t = theirs ?? DEFAULT_MASTERING;
  const trims: Record<string, number> = {};
  for (const id of new Set([...Object.keys(o.trims), ...Object.keys(t.trims), ...Object.keys(b.trims)])) {
    const db = trimOf(o, id) !== trimOf(b, id) ? trimOf(o, id) : trimOf(t, id);
    if (db !== 0) trims[id] = db;
  }
  return {
    loudness: o.loudness !== b.loudness ? o.loudness : t.loudness,
    trims,
    between: o.between !== b.between ? o.between : t.between,
  };
}

// ==== How loud each song comes out ====

/** The loudness (LUFS) a song is shared at on this album, or null as mixed (trims don't apply then). */
export function songTarget(mastering: AlbumMastering, songId: string): number | null {
  const target = loudnessTarget(mastering.loudness);
  return target === null ? null : target + trimOf(mastering, songId);
}

/** The gain and limiter for a song that measured `first` untouched (src/core/mixdown.ts `planToward`). */
export function songPlan(mastering: AlbumMastering, songId: string, first: MixMeasure): MasterPlan {
  return planToward(songTarget(mastering, songId), first);
}

export interface SongOutcome {
  /** How loud it was mixed, in LUFS; null when too short or quiet to measure. */
  mixed: number | null;
  /** How loud it will come out, in LUFS; null when it can't be measured. */
  out: number | null;
  /** How far the limiter pulls its loudest moments down to get there, in dB. */
  limited: number;
  /** Pulled down far enough to sound squashed: the mix check's `SQUASHED_DB` (src/core/mixCheck.ts). */
  squashed: boolean;
}

/** What the screen shows for a song before anything is written: as `songPlan` will share it. */
export function songOutcome(mastering: AlbumMastering, songId: string, first: MixMeasure): SongOutcome {
  const loudness = integratedLoudness(first.blocks);
  const mixed = Number.isFinite(loudness) ? loudness : null;
  const plan = songPlan(mastering, songId, first);
  const limited = limitedDb(plan, first);
  return { mixed, out: mixed === null ? null : mixed + planGainDb(plan), limited, squashed: limited > SQUASHED_DB };
}

/** Where a loudness sits on the screen's bars, 0 to 1: the bars run from `BAR_FLOOR` to `BAR_TOP` LUFS. */
export const BAR_FLOOR = -24;
export const BAR_TOP = -6;
export function barPosition(lufs: number): number {
  return Math.max(0, Math.min(1, (lufs - BAR_FLOOR) / (BAR_TOP - BAR_FLOOR)));
}

// ==== The files ====

/**
 * A stretch of one song's render placed in a file: `length` seconds of song `song` (an index into the
 * album's songs) from `from` seconds into the song, at `at` seconds into the file, rising from silence
 * over its first `fadeIn` seconds and falling to silence over its last `fadeOut`. The engine's `join`
 * adds overlapping pieces together; linear ramps, so a crossfade's two sides always add up to one and
 * can't go louder than either song.
 */
export interface Piece {
  song: number;
  from: number;
  length: number;
  at: number;
  fadeIn: number;
  fadeOut: number;
}

export interface JoinedFile {
  /** Without its extension. */
  name: string;
  pieces: Piece[];
  length: number;
}

/** A song as the files see it: its title and how long its render runs (src/core/timeline.ts `mixLength`). */
export interface AlbumSong {
  title: string;
  length: number;
}

/** "01 Porch Light", so the files sort in track order. */
export function trackFileName(n: number, title: string): string {
  return exportFileName(`${String(n).padStart(2, '0')} ${exportFileName(title)}`);
}

/** How long song `i` and the next overlap with `crossfade`: never past half of either. 0 for the last song, or another choice. */
export function overlapAfter(songs: readonly AlbumSong[], i: number, between: Between): number {
  if (between !== 'crossfade' || i >= songs.length - 1) return 0;
  return Math.max(0, Math.min(CROSSFADE_SECONDS, songs[i].length / 2, songs[i + 1].length / 2));
}

/**
 * One file per song, in track order. With a gap, silence after each song but the last. With a crossfade,
 * each song's file ends with the next one's opening fading in under its own ending, and the next file
 * starts where that left off, so the files played back to back are one unbroken crossfade.
 */
export function albumFiles(songs: readonly AlbumSong[], between: Between): JoinedFile[] {
  return songs.map((song, i) => {
    const skip = i > 0 ? overlapAfter(songs, i - 1, between) : 0;
    const overlap = overlapAfter(songs, i, between);
    const own = song.length - skip;
    const pieces: Piece[] = [{ song: i, from: skip, length: own, at: 0, fadeIn: 0, fadeOut: overlap }];
    if (overlap > 0) pieces.push({ song: i + 1, from: 0, length: overlap, at: own - overlap, fadeIn: overlap, fadeOut: 0 });
    const gap = between === 'gap' && i < songs.length - 1 ? GAP_SECONDS : 0;
    return { name: trackFileName(i + 1, song.title), pieces, length: own + gap };
  });
}

/** Where each song starts in the whole album, in seconds, and how long the album runs. */
function albumStarts(songs: readonly AlbumSong[], between: Between): { starts: number[]; length: number } {
  const starts: number[] = [];
  let at = 0;
  songs.forEach((song, i) => {
    starts.push(at);
    at += song.length - overlapAfter(songs, i, between) + (between === 'gap' && i < songs.length - 1 ? GAP_SECONDS : 0);
  });
  return { starts, length: at };
}

/** The whole album as one file, as the song files would play back to back. */
export function wholeAlbum(name: string, songs: readonly AlbumSong[], between: Between): JoinedFile {
  const { starts, length } = albumStarts(songs, between);
  const pieces = songs.map((song, i): Piece => {
    const fadeIn = i > 0 ? overlapAfter(songs, i - 1, between) : 0;
    return { song: i, from: 0, length: song.length, at: starts[i], fadeIn, fadeOut: overlapAfter(songs, i, between) };
  });
  return { name: exportFileName(name), pieces, length };
}

/**
 * The changes between songs, one after another: the last `PREVIEW_SECONDS` of each song into the first
 * of the next, as the album plays them, a moment of silence between one change and the next. Null with
 * fewer than two songs.
 */
export function changesPreview(songs: readonly AlbumSong[], between: Between): JoinedFile | null {
  if (songs.length < 2) return null;
  const { starts } = albumStarts(songs, between);
  const pieces: Piece[] = [];
  let at = 0;
  for (let i = 0; i < songs.length - 1; i++) {
    // The stretch of the album from PREVIEW_SECONDS before song i ends (or starts fading) to PREVIEW_SECONDS into song i + 1.
    const overlap = overlapAfter(songs, i, between);
    const from = Math.max(starts[i], starts[i] + songs[i].length - overlap - PREVIEW_SECONDS);
    const to = Math.min(starts[i + 1] + songs[i + 1].length, starts[i + 1] + overlap + PREVIEW_SECONDS);
    for (const j of [i, i + 1]) {
      const start = Math.max(from, starts[j]);
      const end = Math.min(to, starts[j] + songs[j].length);
      if (end <= start) continue;
      const fadeIn = j === i ? PREVIEW_FADE : start === starts[j] ? (i + 1 === j ? overlap : 0) : PREVIEW_FADE;
      const fadeOut = j === i + 1 ? PREVIEW_FADE : end === starts[j] + songs[j].length ? overlap : PREVIEW_FADE;
      pieces.push({ song: j, from: start - starts[j], length: end - start, at: at + start - from, fadeIn: Math.min(fadeIn, (end - start) / 2), fadeOut: Math.min(fadeOut, (end - start) / 2) });
    }
    at += to - from + PREVIEW_PAUSE;
  }
  return { name: 'Changes between songs', pieces, length: at - PREVIEW_PAUSE };
}

/**
 * How much of each song a set of files uses, from its start, in seconds: by song index, absent for a song
 * none of them use. Each song is rendered once from its start to there (a render that started partway
 * would miss the reverb and echo still ringing from before), so the preview's last song is rendered only
 * as far as it's heard.
 */
export function renderLengths(files: readonly JoinedFile[]): Map<number, number> {
  const need = new Map<number, number>();
  for (const piece of files.flatMap((f) => f.pieces)) need.set(piece.song, Math.max(need.get(piece.song) ?? 0, piece.from + piece.length));
  return need;
}
