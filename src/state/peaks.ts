import { useEffect, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';

/** Seconds of audio per waveform value. */
export const PEAK_BUCKET = 0.05;

const cache = new Map<string, Promise<number[]>>();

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
    const engine = SongAudio;
    if (!engine || !path) return;
    let live = true;
    let pending = cache.get(path);
    if (!pending) {
      pending = ensureDownloaded(path).then(() => engine.peaks(path, PEAK_BUCKET));
      cache.set(path, pending);
      // A failed read (the file is still downloading) is tried again next time.
      pending.catch(() => cache.delete(path));
    }
    pending.then((p) => live && setPeaks(p)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path, ensureDownloaded]);
  return peaks;
}
