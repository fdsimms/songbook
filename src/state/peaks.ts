import { useEffect, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { LEVEL_BUCKET } from '../core/duck';
import { mixPeaks } from '../core/mixPeaks';
import { scheduleOf } from '../core/timeline';
import type { SongSummary } from '../core/types';
import type { Storage } from './storage';

/** Seconds of audio per waveform value: the same as the levels ducking reads, so one read serves both. */
export const PEAK_BUCKET = LEVEL_BUCKET;

const cache = new Map<string, Promise<number[]>>();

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

/**
 * A recording's loudness for drawing its waveform, read once per file and kept for the session.
 * Null until read, and on the web preview (no engine). `ensureDownloaded` fetches a file iCloud
 * hasn't brought over yet.
 */
export function usePeaks(path: string | null, ensureDownloaded: (path: string) => Promise<void>): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  useEffect(() => {
    // Another file (a clip switched to another pass): not the last one's shape while this one loads.
    setPeaks(null);
    if (!SongAudio || !path) return;
    let live = true;
    readPeaks(path, ensureDownloaded)
      .then((p) => live && setPeaks(p))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path, ensureDownloaded]);
  return peaks;
}

/**
 * The song list's picture of a song's mix (src/core/mixPeaks.ts): loads the song, reads the levels of
 * every recording it plays through the same cache as the waveforms, and mixes them. Null until read, for
 * a song with no mix, and on the web preview. A recording that can't be read yet is left out.
 */
export function useMixPeaks(song: Pick<SongSummary, 'id' | 'updatedAt' | 'mix'>, storage: Storage | null): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const has = !!song.mix;
  useEffect(() => {
    setPeaks(null);
    if (!SongAudio || !storage || !has) return;
    let live = true;
    void (async () => {
      const loaded = await storage.library.loadSong(song.id);
      if (!loaded) return;
      const files = [...new Set(scheduleOf(loaded).map((c) => c.file))];
      const read = await Promise.all(
        files.map((file) =>
          readPeaks(storage.library.path(song.id, file), storage.ensureDownloaded).then(
            (levels) => [file, levels] as const,
            () => null,
          ),
        ),
      );
      if (live) setPeaks(mixPeaks(loaded, Object.fromEntries(read.filter((r): r is readonly [string, number[]] => r !== null))));
    })().catch(() => undefined);
    return () => {
      live = false;
    };
    // Read again when the song was changed (its clips or levels), not on every render.
  }, [song.id, song.updatedAt, has, storage]);
  return peaks;
}

const noDownload = async () => undefined;

/** Whether this device can read a recording's peaks at all (not the web preview, which has no engine). */
export const canReadPeaks = !!SongAudio;

/**
 * What the song list draws for a song: its mix (`useMixPeaks`) when it has one, else its latest take,
 * the same choice its play button makes. Null until read, for a song with neither, and on the web preview.
 */
export function useSongPeaks(song: Pick<SongSummary, 'id' | 'updatedAt' | 'mix' | 'latestTake'>, storage: Storage | null): number[] | null {
  const take = song.mix ? null : song.latestTake;
  const path = storage && take ? storage.library.path(song.id, take.file) : null;
  const takePeaks = usePeaks(path, storage?.ensureDownloaded ?? noDownload);
  const mixPeaks = useMixPeaks(song, storage);
  return song.mix ? mixPeaks : takePeaks;
}
