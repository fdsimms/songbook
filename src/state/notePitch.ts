import { SongAudio } from '../../modules/song-audio';
import { pcmFromBase64 } from '../core/pcm';
import { TUNE_ANALYSIS_RATE, trackPitch } from '../core/tune';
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
 * and a failed read is tried again next time. `duration` is only for the web preview's.
 */
export function readPitch(path: string, _duration: number, ensureDownloaded: (path: string) => Promise<void>, onProgress?: (done: number) => void): Promise<Float32Array> {
  const engine = SongAudio;
  if (!engine) return Promise.reject(new Error('Pitch correction works in the iPhone and Mac app.'));
  let heard = listeners.get(path);
  if (!heard) listeners.set(path, (heard = new Set()));
  if (onProgress) heard.add(onProgress);
  let pending = cache.get(path);
  if (!pending) {
    const tell = (done: number) => {
      for (const l of listeners.get(path) ?? []) l(done);
    };
    pending = ensureDownloaded(path)
      .then(() => engine.readSamples(path, TUNE_ANALYSIS_RATE, 0, 0))
      .then((text) => drive(trackPitch(pcmFromBase64(text), TUNE_ANALYSIS_RATE), { onProgress: tell, cancelled: () => false }, 0, 1));
    cache.set(path, pending);
    pending.catch(() => cache.delete(path));
  }
  const done = () => {
    if (onProgress) listeners.get(path)?.delete(onProgress);
  };
  pending.then(done, done);
  return pending;
}
