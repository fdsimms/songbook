import { LEVEL_BUCKET } from '../core/duck';
import { hash } from '../core/drums';

/**
 * The web preview's levels for a recording (src/state/peaks.ts reads the app's). There's no engine to read a recording
 * with, so they're made up, the same each time for the same file: a voice comes in words with a breath between lines, and
 * anything else is struck and fades. Only so waveforms can be seen and checked in the browser: nothing that works from a
 * recording's loudness (Tighten, Check the mix, turning down under another track) uses them.
 */
const SECONDS = 240;
const SUNG = /vox|harm|hook|melody|voice/;

const cache = new Map<string, number[]>();

export const previewPeaks: ((path: string) => number[]) | null = (path) => {
  // From the file's own name (audio/vox.m4a), not where the library is kept.
  const name = path.split('/').slice(-2).join('/');
  let peaks = cache.get(name);
  if (!peaks) cache.set(name, (peaks = madeUp(name)));
  return peaks;
};

function madeUp(name: string): number[] {
  const out = new Array<number>(Math.ceil(SECONDS / LEVEL_BUCKET)).fill(0.004);
  let seed = parseInt(hash(name, 0x811c9dc5), 16) || 1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const sung = SUNG.test(name);
  let at = sung ? 0.4 : 0;
  while (at < SECONDS) {
    for (let k = sung ? 5 + Math.floor(random() * 4) : 8; k > 0; k--) {
      const length = sung ? 0.22 + random() * 0.4 : 0.326;
      const loud = sung ? 0.12 + random() * 0.5 : (k % 2 ? 0.2 : 0.4) + random() * 0.25;
      const n = Math.round(length / LEVEL_BUCKET);
      for (let i = 0; i < n; i++) {
        const j = Math.round(at / LEVEL_BUCKET) + i;
        if (j >= out.length) break;
        const shape = sung ? Math.sin((Math.PI * (i + 0.5)) / n) ** 0.7 : Math.exp((-2.6 * i) / n);
        out[j] = Math.max(0.004, loud * shape * (0.85 + random() * 0.15));
      }
      at += length;
    }
    if (sung) at += 0.5 + random() * 0.5;
  }
  return out;
}
