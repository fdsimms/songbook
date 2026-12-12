import { useEffect, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { LEVEL_BUCKET } from '../core/duck';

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
