import { KeysRecording, type Recorded, type SongClock } from './keysRecording';

/**
 * What's played on a Keys track's keyboard (src/ui/song/PlayKeys.tsx) while Record is off, kept so Keep
 * can add the last run of it to the track's notes as if Record had been on (src/state/useRecordKeys.ts).
 *
 * A run is everything played since the song last started or stopped:
 * - While the song plays, each key is stamped with the song's clock, and the notes land where they were
 *   played, exactly as a recording places them (src/core/keysRecording.ts).
 * - While it's stopped, each key is stamped with the wall clock, and the notes start at the playhead as
 *   Keep is pressed, spaced as they were played. A pause of more than `PAUSE_SECONDS` with nothing
 *   sounding starts a new run, so noodling an hour ago doesn't come along with the idea just played.
 */

/** Seconds of silence, with the song stopped, after which the next key starts a new run. */
export const PAUSE_SECONDS = 5;

/** What Keep adds, in words: "the 12 notes you just played". */
export const justPlayed = (n: number): string => (n === 1 ? 'the note you just played' : `the ${n} notes you just played`);

/** When a key was read: the song's clock while the song plays (null while it's stopped), and the wall clock in seconds. */
export interface KeyMoment {
  song: SongClock | null;
  wall: number;
}

interface Run {
  /** Played along with the song (placed by its clock), or with it stopped (spaced by the wall clock). */
  along: boolean;
  take: KeysRecording;
  /** The wall clock at the run's first key, which a stopped run's times count from. */
  first: number;
  /** The song's clock as last read in this run, for a key let go after the song stopped. */
  last: SongClock | null;
}

export class KeysCapture {
  private run: Run | null = null;
  private pedalDown = false;
  /** The song started since the last key played along with it, so the next one starts a new run. */
  private fresh = true;
  /** The wall clock at the last key or pedal, for the pause that starts a new run. */
  private lastWall = -Infinity;

  /** How many keys the run Keep would add has. */
  get played(): number {
    return this.run?.take.played ?? 0;
  }

  /** The song started playing: the next key played along with it starts a new run. */
  songStarted(): void {
    this.fresh = true;
  }

  down(pitch: number, velocity: number, m: KeyMoment): void {
    const r = this.run;
    const along = m.song !== null;
    const same = r !== null && r.along === along && (along ? !this.fresh : r.take.sounding || m.wall - this.lastWall <= PAUSE_SECONDS);
    if (!same) this.run = { along, take: new KeysRecording(this.pedalDown), first: m.wall, last: null };
    if (along) this.fresh = false;
    const c = this.clock(m);
    if (c) this.run?.take.down(pitch, velocity, c);
    this.lastWall = m.wall;
  }

  up(pitch: number, m: KeyMoment): void {
    const c = this.clock(m);
    if (c) this.run?.take.up(pitch, c);
    this.lastWall = m.wall;
  }

  pedal(down: boolean, m: KeyMoment): void {
    this.pedalDown = down;
    const c = this.clock(m);
    if (c) this.run?.take.pedal(down, c);
    this.lastWall = m.wall;
  }

  /**
   * The run's notes, with every key still sounding let go now, and the run forgotten so it can't be kept
   * twice. A stopped run starts at `playhead`. Null when there's nothing to keep.
   */
  keep(m: KeyMoment, playhead: number, now: Date): Recorded | null {
    const r = this.run;
    if (!r || r.take.played === 0) return null;
    this.run = null;
    const end = this.clock(m, r)?.at ?? 0;
    const made = r.take.notes(end, now);
    if (r.along) return made;
    return { notes: made.notes.map((n) => ({ ...n, start: n.start + Math.max(0, playhead) })), early: made.early };
  }

  /** Forgets what was played (Record started, so it's being written down another way). */
  clear(): void {
    this.run = null;
  }

  /** The time in the run's own terms: the song's clock along with the song, seconds from its first key otherwise. */
  private clock(m: KeyMoment, r: Run | null = this.run): SongClock | null {
    if (!r) return null;
    if (!r.along) return { at: Math.max(0, m.wall - r.first), loop: null };
    if (m.song) r.last = m.song;
    return r.last;
  }
}
