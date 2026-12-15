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
  /** Let go while the sustain pedal was down, so it lasts until the pedal comes up. */
  held: boolean;
  loop: Loop | null;
}

/** The notes a recording made, and how many keys were played and let go in the count-in, which aren't kept. */
export interface Recorded {
  notes: Note[];
  early: number;
}

export class KeysRecording {
  private presses: Press[] = [];
  private pedalDown: boolean;

  /** `pedalDown`: whether the sustain pedal is already down as the recording starts. */
  constructor(pedalDown: boolean) {
    this.pedalDown = pedalDown;
  }

  /** How many keys have gone down. */
  get played(): number {
    return this.presses.length;
  }

  /** Whether a note is still sounding: a key down, or one held by the pedal. */
  get sounding(): boolean {
    return this.presses.some((p) => p.up === null);
  }

  down(pitch: number, velocity: number, clock: SongClock): void {
    // A key struck again ends the note before it, pedal or not, as the synth does (src/core/liveSynth.ts).
    this.end((p) => p.pitch === pitch, clock);
    this.presses.push({ pitch, velocity, down: clock.at, up: null, held: false, loop: clock.loop });
  }

  up(pitch: number, clock: SongClock): void {
    if (this.pedalDown) {
      for (const p of this.presses) if (p.pitch === pitch && p.up === null) p.held = true;
    } else this.end((p) => p.pitch === pitch, clock);
  }

  /** The sustain pedal: a key let go while it's down lasts until it comes up, as it sounds. */
  pedal(down: boolean, clock: SongClock): void {
    this.pedalDown = down;
    if (!down) this.end((p) => p.held, clock);
  }

  private end(which: (p: Press) => boolean, clock: SongClock): void {
    for (const p of this.presses) {
      if (p.up === null && which(p)) {
        p.up = Math.max(p.down, clock.at);
        p.held = false;
      }
    }
  }

  /**
   * The notes, with every key still down (or held by the pedal) let go at `end`. A loop's notes are placed in the pass's song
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
      if (start < 0 && start + length <= 0) {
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
