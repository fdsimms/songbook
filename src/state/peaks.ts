import { useEffect, useMemo, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { LEVEL_BUCKET, type Levels } from '../core/duck';
import { mixPeaks, pictureFiles, songPicture } from '../core/mixPeaks';
import type { Song, SongSummary } from '../core/types';
import { previewPeaks } from './previewPeaks';
import type { Storage } from './storage';

/** Seconds of audio per waveform value: the same as the levels ducking reads, so one read serves both. */
export const PEAK_BUCKET = LEVEL_BUCKET;

const cache = new Map<string, Promise<number[]>>();
/** What `usePeaks` has read, by path, so a clip drawn again somewhere else (carried to another track) has its waveform from the first frame. */
const read = new Map<string, number[]>();

/** Whether there are levels to draw a waveform from at all: an engine to read them, or the web preview's made-up ones. */
export const canReadPeaks = !!SongAudio || !!previewPeaks;

/**
 * A recording's loudness, read once per file and size of step and kept for the session (`bucket`
 * seconds a value: `PEAK_BUCKET` for waveforms and ducking, finer for finding notes). Rejects on the
 * web preview (no engine) and while iCloud hasn't brought the file over, and a failed read is tried
 * again next time.
 */
export function readPeaks(path: string, ensureDownloaded: (path: string) => Promise<void>, bucket: number = PEAK_BUCKET): Promise<number[]> {
  const engine = SongAudio;
  if (!engine) return Promise.reject(new Error('No engine'));
  const key = `${bucket}\n${path}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = ensureDownloaded(path).then(() => engine.peaks(path, bucket));
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
  }
  return pending;
}

/** The levels a waveform is drawn from: the recording's, or made-up ones on the web preview, which has nothing to read them with. */
function drawnPeaks(path: string, ensureDownloaded: (path: string) => Promise<void>): Promise<number[]> {
  return previewPeaks ? Promise.resolve(previewPeaks(path)) : readPeaks(path, ensureDownloaded);
}

/**
 * A recording's loudness for drawing its waveform, read once per file and kept for the session.
 * Null until read. `ensureDownloaded` fetches a file iCloud
 * hasn't brought over yet.
 */
export function usePeaks(path: string | null, ensureDownloaded: (path: string) => Promise<void>): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(path ? (read.get(path) ?? null) : null);
  useEffect(() => {
    // Another file (a clip switched to another pass): not the last one's shape while this one loads.
    setPeaks(path ? (read.get(path) ?? null) : null);
    if (!canReadPeaks || !path || read.has(path)) return;
    let live = true;
    drawnPeaks(path, ensureDownloaded)
      .then((p) => {
        read.set(path, p);
        if (live) setPeaks(p);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path, ensureDownloaded]);
  return peaks;
}

/** The levels of a song's recordings, by file. One that can't be read yet is left out. */
async function levelsOf(songId: string, files: readonly string[], storage: Storage): Promise<Levels> {
  const read = await Promise.all(
    files.map((file) =>
      drawnPeaks(storage.library.path(songId, file), storage.ensureDownloaded).then(
        (levels) => [file, levels] as const,
        () => null,
      ),
    ),
  );
  return Object.fromEntries(read.filter((r): r is readonly [string, number[]] => r !== null));
}

/**
 * A song's picture (src/core/mixPeaks.ts `songPicture`), read outside a screen: loads the song and reads the levels
 * of every recording in it through the same cache as the waveforms. A recording that can't be read yet is left out.
 * Empty where there's nothing to read levels with, or the song is gone.
 */
export async function readSongPicture(id: string, storage: Storage): Promise<readonly number[]> {
  const loaded = canReadPeaks ? await storage.library.loadSong(id) : null;
  return loaded ? songPicture(loaded, await levelsOf(id, pictureFiles(loaded), storage)) : [];
}

/**
 * The song list's picture of a song's mix (`readSongPicture`). Null until read, and for a song with no mix.
 */
export function useMixPeaks(song: Pick<SongSummary, 'id' | 'updatedAt' | 'mix'>, storage: Storage | null): readonly number[] | null {
  const [peaks, setPeaks] = useState<readonly number[] | null>(null);
  const has = !!song.mix;
  useEffect(() => {
    setPeaks(null);
    if (!canReadPeaks || !storage || !has) return;
    let live = true;
    readSongPicture(song.id, storage)
      .then((read) => live && read.length > 0 && setPeaks(read))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // Read again when the song was changed (its clips or levels), not on every render.
  }, [song.id, song.updatedAt, has, storage]);
  return peaks;
}

const noDownload = async () => undefined;


/**
 * What the song list draws for a song: its mix (`useMixPeaks`) when it has one, else its latest take,
 * the same choice its play button makes. Null until read, and for a song with neither.
 */
export function useSongPeaks(song: Pick<SongSummary, 'id' | 'updatedAt' | 'mix' | 'latestTake'>, storage: Storage | null): readonly number[] | null {
  const take = song.mix ? null : song.latestTake;
  const path = storage && take ? storage.library.path(song.id, take.file) : null;
  const takePeaks = usePeaks(path, storage?.ensureDownloaded ?? noDownload);
  const mixPeaks = useMixPeaks(song, storage);
  return song.mix ? mixPeaks : takePeaks;
}

/**
 * The same picture of the song that's open (the tile at the top of its screens), drawn from the song as it is on the
 * screen, so it follows an edit without waiting for the save, and keeps the last one while a new recording is read. Null until the
 * first read; undefined for a song with nothing recorded, or where there's nothing to read levels with.
 */
export function useOpenSongPeaks(song: Song | null, storage: Storage | null): readonly number[] | null | undefined {
  const [levels, setLevels] = useState<Levels | null>(null);
  const files = useMemo(() => (song ? pictureFiles(song) : []), [song?.tracks, song?.takes]);
  const id = song?.id;
  useEffect(() => {
    if (!canReadPeaks || !storage || !id || files.length === 0) return;
    let live = true;
    void levelsOf(id, files, storage).then((read) => live && setLevels(read));
    return () => {
      live = false;
    };
    // By what's in it: the list is made again with every change to a track.
  }, [id, files.join('\n'), storage]);
  return useMemo(() => {
    if (!canReadPeaks || !song || files.length === 0) return undefined;
    return levels && songPicture(song, levels);
  }, [song?.tracks, song?.takes, files, levels]);
}
