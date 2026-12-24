import { TUNE_ANALYSIS_RATE, TUNE_HOP } from '../core/tune';
import { hash } from '../core/drums';
import type { PartRead } from '../core/takeParts';

/**
 * The web preview's pitch for a recording (src/state/notePitch.ts is the app's). There's no engine to
 * read a recording with, so it's a made-up melody, the same each time for the same file, sung the way
 * a voice is: a scoop into each note, a little off pitch, vibrato on the long ones and gaps between
 * phrases. Only so the Notes editor and the notes row can be seen and checked in the browser.
 */

const cache = new Map<string, Float32Array>();

/** A major scale's notes from G3, two octaves. */
const MELODY_NOTES = [55, 57, 59, 60, 62, 64, 66, 67, 69, 71, 72];

export function readPitch(path: string, duration: number, _ensureDownloaded: (path: string) => Promise<void>, onProgress?: (done: number) => void, _reads?: readonly PartRead[] | null): Promise<Float32Array> {
  let pitch = cache.get(path);
  if (!pitch) {
    pitch = madeUpMelody(path, duration);
    cache.set(path, pitch);
  }
  onProgress?.(1);
  return Promise.resolve(pitch);
}

function madeUpMelody(path: string, duration: number): Float32Array {
  const frame = TUNE_HOP / TUNE_ANALYSIS_RATE;
  const out = new Float32Array(Math.ceil(duration / frame)).fill(NaN);
  // From the file's own name (audio/vox.m4a), not where the library is kept.
  let seed = parseInt(hash(path.split('/').slice(-2).join('/'), 0x811c9dc5), 16) || 1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  let at = Math.round(0.4 / frame);
  let degree = 4 + Math.floor(random() * 3);
  while (at < out.length) {
    const phrase = 4 + Math.floor(random() * 4);
    for (let k = 0; k < phrase && at < out.length; k++) {
      degree = Math.max(0, Math.min(MELODY_NOTES.length - 1, degree + Math.round((random() - 0.5) * 4)));
      const frames = Math.round((0.25 + random() * 0.65) / frame);
      const off = (random() - 0.5) * 0.7;
      const vibrato = frames * frame > 0.55 ? 0.25 : 0;
      for (let j = 0; j < frames && at + j < out.length; j++) {
        const scoop = j < 4 ? -0.6 * (1 - j / 4) : 0;
        out[at + j] = MELODY_NOTES[degree] + off + scoop + vibrato * Math.sin(2 * Math.PI * 5.5 * j * frame) * Math.min(1, j / 10);
      }
      at += frames + (random() < 0.5 ? 2 : 0);
    }
    at += Math.round((0.6 + random() * 0.6) / frame);
  }
  return out;
}
