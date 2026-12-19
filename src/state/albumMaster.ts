import { useEffect, useState } from 'react';
import { EXPORT_RATE, SongAudio } from '../../modules/song-audio';
import { SongFiles } from '../../modules/song-files';
import { albumFiles, changesPreview, masteringOf, renderLengths, songPlan, songTarget, wholeAlbum, type AlbumMastering, type AlbumSong, type JoinedFile } from '../core/albumMaster';
import { albumSongs, UNTITLED_ALBUM } from '../core/album';
import { failureText } from '../core/failure';
import { kWeightingList, truePeakFilter } from '../core/loudness';
import { exportFileName } from '../core/song';
import { mixCheckKey } from '../core/mixCheck';
import { correctedToward, mixExportFormat, PLAIN_MASTER, type MixFormat, type MixMeasure } from '../core/mixdown';
import type { Album, Song, SongSummary } from '../core/types';
import { demoAlbumMeasure } from './demo';
import { lateForRender } from './plugins';
import { songRender } from './share';
import type { Storage } from './storage';

/**
 * Mastering an album (src/core/albumMaster.ts): each song measured as Share mix measures it, for the
 * Mastering screen; then rendered once at its own loudness, to a float WAV that can't clip, and the
 * album's files put together from those renders by the engine's `join`. Measures and renders are kept
 * for the session by what the song is made of (`mixCheckKey`), so playing the changes and then sharing
 * renders each song once.
 */

/** The album's songs that are still there, in track order, read in full. A song that can't be read is left out. */
export async function loadAlbumSongs(album: Album, songs: readonly SongSummary[], storage: Storage): Promise<Song[]> {
  const full = await Promise.all(albumSongs(album, songs).map(({ song }) => storage.library.loadSong(song.id).catch(() => null)));
  return full.filter((s): s is Song => s !== null);
}

export type Measured = { ok: true; measure: MixMeasure; length: number } | { ok: false; reason: string };

const measured = new Map<string, { measure: MixMeasure; length: number }>();
const KEEP = 40;

const keyOf = (song: Song) => `${song.id}|${mixCheckKey(song)}`;

/** How loud the song is as mixed, and how long its render runs, measured once per change to it. */
export async function measureSong(full: Song, storage: Storage): Promise<Measured> {
  const known = measured.get(keyOf(full));
  if (known) return { ok: true, ...known };
  const engine = SongAudio;
  // The web preview renders nothing, so it shows sample levels.
  if (!engine) return { ok: true, ...demoAlbumMeasure(full) };
  const ready = await songRender(full, storage);
  if (!ready.ok) return ready;
  const { clips, mix, songReverb, wholeMix, length } = ready.render;
  const { segments, render: start } = await lateForRender(mix, wholeMix, ready.render.segments, clips, { from: 0 });
  const measure = await engine.measure(clips, mix, segments, PLAIN_MASTER, songReverb, wholeMix, { ...start, length, kWeights: kWeightingList(EXPORT_RATE), truePeak: truePeakFilter() });
  while (measured.size >= KEEP) measured.delete(measured.keys().next().value as string);
  measured.set(keyOf(full), { measure, length });
  return { ok: true, measure, length };
}

/** Each song's measure by id, filled in one song at a time; a song not there yet is still being measured. */
export function useAlbumMeasures(songs: Song[] | null, storage: Storage | null): Record<string, Measured> {
  const [results, setResults] = useState<Record<string, Measured>>({});
  const key = songs ? songs.map(keyOf).join(',') : '';
  useEffect(() => {
    if (!songs || !storage) return;
    let gone = false;
    void (async () => {
      for (const song of songs) {
        let result: Measured;
        try {
          result = await measureSong(song, storage);
        } catch (e) {
          result = { ok: false, reason: failureText("Couldn't measure the song.", e) };
        }
        if (gone) return;
        setResults((was) => ({ ...was, [song.id]: result }));
      }
    })();
    return () => {
      gone = true;
    };
    // `key` stands for the songs: a new copy of the same songs isn't measured again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, storage]);
  return results;
}

/** Renders kept for the session: by song, what it's made of and its loudness, the render's path and how far it runs. */
const renders = new Map<string, { path: string; length: number }>();
const KEEP_RENDERS = 24;

/**
 * The song rendered from its start for `upTo` seconds at its loudness on the album (`songPlan`, held
 * down by the limiter and corrected as Share mix does), as a float WAV. A render already made that runs
 * as far is used again.
 */
async function renderSong(full: Song, storage: Storage, mastering: AlbumMastering, upTo: number): Promise<{ ok: true; path: string } | { ok: false; reason: string }> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Mastering an album works in the iPhone and Mac app.' };
  const target = songTarget(mastering, full.id);
  const key = `${keyOf(full)}|${target ?? 'asis'}`;
  const known = renders.get(key);
  if (known && known.length >= upTo - 1e-6) return { ok: true, path: known.path };
  const first = await measureSong(full, storage);
  if (!first.ok) return first;
  const ready = await songRender(full, storage);
  if (!ready.ok) return ready;
  const { clips, mix, songReverb, wholeMix, length } = ready.render;
  const { segments, render: start } = await lateForRender(mix, wholeMix, ready.render.segments, clips, { from: 0 });
  const kWeights = kWeightingList(EXPORT_RATE);
  let plan = songPlan(mastering, full.id, first.measure);
  if (plan.limiter) {
    // Measured over the whole song, as the plan was, whatever part is written.
    const limited = await engine.measure(clips, mix, segments, plan, songReverb, wholeMix, { ...start, length, kWeights, truePeak: truePeakFilter() });
    plan = correctedToward(target, plan, first.measure, limited) ?? plan;
  }
  const written = await engine.export(clips, mix, segments, plan, songReverb, wholeMix, { ...start, length: Math.min(upTo, length), kWeights, truePeak: [], name: `album-render-${full.id}-${Date.now()}`, format: 'wav' });
  if (known) await storage.files.remove(known.path).catch(() => undefined);
  while (renders.size >= KEEP_RENDERS) {
    const [oldest, was] = renders.entries().next().value as [string, { path: string }];
    renders.delete(oldest);
    await storage.files.remove(was.path).catch(() => undefined);
  }
  renders.set(key, { path: written.path, length: Math.min(upTo, length) });
  return { ok: true, path: written.path };
}

export type AlbumResult = { ok: true; paths: string[] } | { ok: false; reason: string };

/**
 * Writes `files` (laid out from `songs` by src/core/albumMaster.ts), rendering each song once, as far as
 * the files use it. `onStep` says what it's doing, for the screen.
 */
async function writeFiles(files: (songs: AlbumSong[]) => JoinedFile[], songs: Song[], storage: Storage, mastering: AlbumMastering, format: 'aac' | 'lossless' | 'wav24' | 'wav', onStep: (text: string) => void): Promise<AlbumResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Mastering an album works in the iPhone and Mac app.' };
  if (songs.length === 0) return { ok: false, reason: 'There are no songs on this album yet. Add some on the album.' };
  const laid: AlbumSong[] = [];
  for (const song of songs) {
    onStep(`Measuring ${song.title}`);
    const m = await measureSong(song, storage);
    if (!m.ok) return { ok: false, reason: `${song.title}: ${m.reason}` };
    laid.push({ title: song.title, length: m.length });
  }
  const joined = files(laid);
  const paths = new Map<number, string>();
  for (const [i, upTo] of renderLengths(joined)) {
    onStep(`Rendering ${songs[i].title}`);
    const made = await renderSong(songs[i], storage, mastering, upTo);
    if (!made.ok) return { ok: false, reason: `${songs[i].title}: ${made.reason}` };
    paths.set(i, made.path);
  }
  const out: string[] = [];
  for (const file of joined) {
    onStep(`Writing ${file.name}`);
    const pieces = file.pieces.map(({ song, ...piece }) => ({ ...piece, path: paths.get(song)! }));
    out.push(await engine.join(pieces, { length: file.length, name: file.name, format }));
  }
  return { ok: true, paths: out };
}

/**
 * Shares the album: a file per song, numbered in track order, at the album's loudness with what goes
 * between songs written in, the whole album as one file too when `whole`, and its cover art, all in
 * one share sheet.
 */
export async function shareAlbum(album: Album, songs: Song[], storage: Storage, options: { format: MixFormat; whole: boolean }, onStep: (text: string) => void): Promise<AlbumResult> {
  const files = SongFiles;
  if (!files) return { ok: false, reason: 'Sharing an album works in the iPhone and Mac app.' };
  const mastering = masteringOf(album);
  const name = album.name.trim() || UNTITLED_ALBUM;
  const made = await writeFiles((laid) => [...albumFiles(laid, mastering.between), ...(options.whole ? [wholeAlbum(name, laid, mastering.between)] : [])], songs, storage, mastering, mixExportFormat(options.format), onStep);
  if (!made.ok) return made;
  const paths = [...made.paths];
  if (album.cover) {
    const cover = await coverCopy(album.cover, name, storage);
    if (cover) paths.push(cover);
  }
  onStep('Opening the share sheet');
  await files.shareFiles(paths);
  return made;
}

/** The cover art copied beside the album's files, named after the album; null when it can't be. */
async function coverCopy(cover: string, name: string, storage: Storage): Promise<string | null> {
  const temp = (await SongFiles?.folders())?.temp;
  if (!temp) return null;
  const from = storage.library.coverPath(cover);
  await storage.ensureDownloaded(from);
  const ext = /\.(\w+)$/.exec(cover)?.[1] ?? 'jpg';
  const named = `${temp.replace(/\/+$/, '')}/Exports/${exportFileName(`${name} cover`)}.${ext}`;
  await storage.files.remove(named).catch(() => undefined);
  await storage.files.copy(from, named);
  return named;
}

/** The changes between songs as one file to play (src/core/albumMaster.ts `changesPreview`), and how long it runs. */
export async function previewChanges(album: Album, songs: Song[], storage: Storage, onStep: (text: string) => void): Promise<{ ok: true; path: string; length: number } | { ok: false; reason: string }> {
  if (songs.length < 2) return { ok: false, reason: 'There are no changes between songs to play yet. Add a second song to the album.' };
  const mastering = masteringOf(album);
  let length = 0;
  const made = await writeFiles(
    (laid) => {
      const preview = changesPreview(laid, mastering.between)!;
      length = preview.length;
      return [preview];
    },
    songs,
    storage,
    mastering,
    'wav',
    onStep,
  );
  return made.ok ? { ok: true, path: made.paths[0], length } : made;
}
