import { auditionPhrase } from '../core/instruments';
import type { Note } from '../core/types';
import { keyDown, keyUp } from './keysSound';

/**
 * Plays the track's own first notes (or middle C) on the live keys over and over (src/core/instruments.ts
 * `auditionPhrase`), while an instrument's controls are open, so what a knob does is heard as it's turned.
 * Returns what stops it, letting every note go. Timers are close enough here: nothing plays along with it.
 */
export function startAudition(notes: readonly Note[]): () => void {
  const phrase = auditionPhrase(notes);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const sounding = new Set<number>();
  const later = (seconds: number, run: () => void) => {
    const t = setTimeout(() => {
      timers.delete(t);
      run();
    }, seconds * 1000);
    timers.add(t);
  };
  const round = () => {
    for (const n of phrase.notes) {
      later(n.start, () => {
        sounding.add(n.pitch);
        keyDown(n.pitch, n.velocity);
      });
      // A hair early, so the same key struck again right after isn't let go by the one before it.
      later(Math.max(0.02, n.start + n.length - 0.01), () => {
        sounding.delete(n.pitch);
        keyUp(n.pitch);
      });
    }
    later(phrase.seconds, round);
  };
  round();
  return () => {
    for (const t of timers) clearTimeout(t);
    timers.clear();
    for (const p of sounding) keyUp(p);
    sounding.clear();
  };
}
