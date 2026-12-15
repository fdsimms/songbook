import { newId } from './id';
import { loopLength, loopTime, type Loop } from './loop';
import { sortNotes, tidyNote } from './noteTrack';
import type { Note } from './types';

/**
 * Recording what's played on a Keys track's keyboard (src/ui/song/PlayKeys.tsx) as notes, while the song
 * plays. Each key is stamped with the song's clock when it goes down and comes up, and the notes land
 * exactly where they were played: nothing is moved to the beat (the piano roll's snap and Tighten are
 * for that, afterwards).
 *
 * The clock is the engine's (src/state/useTransport.ts `songClock`): song time, running on past a loop's
 * end, with the loop going round then. A key's sound and the song both reach the ear through the same
 * output, so the moment a key is read on JavaScript's thread lines up with the song time playing then.
 */

/** The song's clock as a key is read: where the engine is, and the stretch it's going round, if any. */
export interface SongClock {
  /** Seconds of song time, running on through a loop's passes (negative in the count-in). */
  at: number;
  loop: Loop | null;
}

interface Press {
  pitch: number;
  velocity: number;
  down: number;
  up: number | null;
  loop: Loop | null;
}

/** The notes a recording made, and how many keys were played and let go in the count-in, which aren't kept. */
export interface Recorded {
  notes: Note[];
  early: number;
}

export class KeysRecording {
  private presses: Press[] = [];

  /** How many keys have gone down. */
  get played(): number {
    return this.presses.length;
  }

  down(pitch: number, velocity: number, clock: SongClock): void {
    this.up(pitch, clock);
    this.presses.push({ pitch, velocity, down: clock.at, up: null, loop: clock.loop });
  }

  up(pitch: number, clock: SongClock): void {
    for (const p of this.presses) if (p.pitch === pitch && p.up === null) p.up = Math.max(p.down, clock.at);
  }

  /**
   * The notes, with every key still down let go at `end`. A loop's notes are placed in the pass's song
   * time, and one held past the loop's end is cut there. A key let go before the song's start (in the
   * count-in) is counted in `early`; one held into it starts at 0.
   */
  notes(end: number, now: Date): Recorded {
    const notes: Note[] = [];
    let early = 0;
    for (const p of this.presses) {
      const up = p.up ?? Math.max(p.down, end);
      const loop = p.loop && loopLength(p.loop) > 0 ? p.loop : null;
      let start = loop ? loopTime(p.down, loop).time : p.down;
      let length = up - p.down;
      if (loop && start >= loop.start) length = Math.min(length, loop.end - start);
      if (start + length <= 0) {
        early += 1;
        continue;
      }
      if (start < 0) {
        length += start;
        start = 0;
      }
      notes.push(tidyNote({ id: newId(now), pitch: p.pitch, start, length, velocity: p.velocity }));
    }
    return { notes: sortNotes(notes), early };
  }
}
