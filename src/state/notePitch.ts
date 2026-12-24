import { SongAudio } from '../../modules/song-audio';
import { readMono } from './samples';
import { framesOfParts, type PartRead } from '../core/takeParts';
import { TUNE_ANALYSIS_RATE, TUNE_HOP, trackPitch } from '../core/tune';
import { drive } from './synth';

/**
 * A recording's pitch, frame by frame (`trackPitch`), followed once per file and kept for the session:
 * what the Notes editor draws and what tuning a track starts from (src/state/tune.ts), so changing one
 * note doesn't follow the whole take's pitch again. notePitch.web.ts is the web preview's, which has
 * no engine to read a recording with.
 */

const cache = new Map<string, Promise<Float32Array>>();
const listeners = new Map<string, Set<(done: number) => void>>();

/**
 * `path`'s pitch, read and followed once and then kept. `onProgress` hears how far along it is while
 * it's being followed, whoever started it. Rejects when there's no engine or the file can't be read,
 * and a failed read is tried again next time. With `reads`, the parts of a take `duration` seconds long
 * to follow (src/core/takeParts.ts), the pitch is still the whole take's, with nothing sung outside them.
 */
export function readPitch(path: string, duration: number, ensureDownloaded: (path: string) => Promise<void>, onProgress?: (done: number) => void, reads: readonly PartRead[] | null = null): Promise<Float32Array> {
  if (!SongAudio) return Promise.reject(new Error('Pitch correction works in the iPhone and Mac app.'));
  if (!reads) return followed(path, 0, 0, ensureDownloaded, onProgress);
  return (async () => {
    const found: Float32Array[] = [];
    for (const [i, r] of reads.entries()) found.push(await followed(path, r.at, r.to - r.from, ensureDownloaded, onProgress && ((done) => onProgress((i + done) / reads.length))));
    return framesOfParts(duration, TUNE_HOP / TUNE_ANALYSIS_RATE, reads, found);
  })();
}

/** The pitch of `length` seconds of the file from `from` (to its end when `length` is 0). */
function followed(path: string, from: number, length: number, ensureDownloaded: (path: string) => Promise<void>, onProgress?: (done: number) => void): Promise<Float32Array> {
  const key = length > 0 ? `${path}:${from}+${length}` : path;
  let heard = listeners.get(key);
  if (!heard) listeners.set(key, (heard = new Set()));
  if (onProgress) heard.add(onProgress);
  let pending = cache.get(key);
  if (!pending) {
    const tell = (done: number) => {
      for (const l of listeners.get(key) ?? []) l(done);
    };
    pending = ensureDownloaded(path)
      .then(() => readMono(path, TUNE_ANALYSIS_RATE, from, length))
      .then((samples) => drive(trackPitch(samples, TUNE_ANALYSIS_RATE), { onProgress: tell, cancelled: () => false }, 0, 1));
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
  }
  const done = () => {
    if (onProgress) listeners.get(key)?.delete(onProgress);
  };
  pending.then(done, done);
  return pending;
}
