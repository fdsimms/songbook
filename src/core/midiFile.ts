import { barOneOf } from './grid';
import { newId } from './id';
import { editNotes, sortNotes, tidyNote } from './noteTrack';
import { beatUnitOf } from './timeSignature';
import type { Note, Song } from './types';

/**
 * Standard MIDI files: a Keys track's notes shared as one (`writeMidiFile`), and a file's notes brought into a
 * Keys track (`readMidiFile`, then `notesFromMidi`), so notes move between Tinpan and other music apps.
 *
 * A file counts time in ticks of a quarter note. Shared notes are written at the song's tempo and time
 * signature, so they land on the same bars in another app. Brought-in notes land on the song's beats when it
 * has a tempo, keeping their rhythm: a note a file has 9 quarter notes in is 9 quarter notes into the song. So
 * when the file's bars are as long as the song's (3/4 into 3/4 or 6/8, 4/4 into 4/4), its bar 3 is the song's
 * bar 3; when they aren't, the bars drift apart, and `meterLine` says so rather than stretching the notes to
 * fit. Without a tempo they land at the times the file plays them. Drum notes (MIDI channel 10) are left out,
 * since a Keys track would play them as pitches, and how many were is said.
 */

/** Ticks in a quarter note in a shared file: fine enough for any note a person plays. */
export const TICKS_PER_QUARTER = 480;
/** A tempo for a song without one: MIDI's own default, so notes keep their times in seconds. */
const DEFAULT_QUARTER_SECONDS = 0.5;
/** Channel 10, where General MIDI puts drums (9 counting from 0). */
const DRUM_CHANNEL = 9;

/** A file too damaged or of a kind that can't be read; its message is for a person. */
export class MidiFileError extends Error {}

// ==== Writing ====

/** Seconds in a quarter note at the song's tempo, counting its beat note; null without a tempo. */
export function quarterSeconds(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>): number | null {
  return song.bpm ? (60 / song.bpm) * (beatUnitOf(song) / 4) : null;
}

function varLength(n: number): number[] {
  let v = Math.max(0, Math.round(n));
  const out = [v & 0x7f];
  while ((v >>= 7) > 0) out.unshift((v & 0x7f) | 0x80);
  return out;
}

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function text(s: string): number[] {
  return Array.from(new TextEncoder().encode(s));
}

/** A marker in a MIDI file: a name at a time in seconds, as Logic and other apps show on their marker row. */
export interface MidiMarker {
  name: string;
  at: number;
}

/** The shortest stretch before bar 1 a file gives a pickup bar of its own; less is too little to hear, and is let go. */
const SHORTEST_PICKUP = 0.01;

/**
 * The bar a file written for the song (`writeMidiFile`) starts with, before the song's bar 1 (src/core/grid.ts),
 * which another app lines up at its own start along with the stems: `beats` beats of the song's beat note, played
 * at whatever tempo makes them last exactly as long as the song has before bar 1, so every bar after is where the
 * song's is. `firstBar` is the other app's number for the song's bar 1: the pickup's own bar (when it isn't whole
 * bars) and its whole bars come first. None without a tempo or with bar 1 at the start.
 */
export function pickupOf(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>): { beats: number; seconds: number; firstBar: number } | null {
  const one = barOneOf(song);
  if (!song.bpm || one < SHORTEST_PICKUP) return null;
  const per = Math.max(1, song.beatsPerBar);
  const beats = Math.max(1, Math.round(one / (60 / song.bpm)));
  return { beats, seconds: one, firstBar: 1 + (beats % per > 0 ? 1 : 0) + Math.floor(beats / per) };
}

/**
 * A format 0 MIDI file of `notes` on channel 1, named `name`, at the song's tempo and time signature (120
 * quarter notes a minute and 4/4 for a song without a tempo, so each note keeps its time in seconds), with
 * `markers` at their times. When the song's bar 1 starts after its start, the file starts with a pickup bar
 * that lasts exactly that long (`pickupOf`), so the bars of an app that lines the file up at its start, as Logic
 * does with the stems, fall where the song's do.
 */
export function writeMidiFile(notes: readonly Note[], song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>, name: string, markers: readonly MidiMarker[] = []): Uint8Array {
  const quarter = quarterSeconds(song) ?? DEFAULT_QUARTER_SECONDS;
  const unit = song.bpm ? beatUnitOf(song) : 4;
  const beats = song.bpm ? Math.max(1, song.beatsPerBar) : 4;
  const pickup = pickupOf(song);
  const beatTicks = (TICKS_PER_QUARTER * 4) / unit;
  const pickupTicks = pickup ? pickup.beats * beatTicks : 0;
  const one = pickup ? pickup.seconds : 0;
  const tickOf = (seconds: number) => {
    const t = Math.max(0, seconds);
    return t < one ? Math.round((t / one) * pickupTicks) : pickupTicks + Math.round(((t - one) / quarter) * TICKS_PER_QUARTER);
  };

  const events: { tick: number; order: number; bytes: number[] }[] = [];
  for (const n of notes) {
    const on = tickOf(n.start);
    const off = Math.max(on + 1, tickOf(n.start + n.length));
    const pitch = Math.max(0, Math.min(127, Math.round(n.pitch)));
    // A note off before a note on at the same tick, so a repeated note is let go before it's struck again.
    events.push({ tick: off, order: 0, bytes: [0x80, pitch, 64] });
    events.push({ tick: on, order: 1, bytes: [0x90, pitch, Math.max(1, Math.min(127, Math.round(n.velocity)))] });
  }
  // A marker before any note at its tick, so the section it starts holds that note.
  for (const m of markers) events.push({ tick: tickOf(m.at), order: -1, bytes: [0xff, 0x06, ...varLength(text(m.name).length), ...text(m.name)] });
  const tempo = (secondsAQuarter: number) => {
    const micros = Math.round(secondsAQuarter * 1e6);
    return [0xff, 0x51, 3, (micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff];
  };
  const meter = (n: number) => [0xff, 0x58, 4, n & 0xff, Math.round(Math.log2(unit)), 24, 8];
  // The tempo and time signature, ahead of anything else at their tick.
  if (pickup) {
    const part = pickup.beats % beats;
    events.push({ tick: 0, order: -3, bytes: tempo((one / pickup.beats) * (unit / 4)) });
    events.push({ tick: 0, order: -2, bytes: meter(part > 0 ? part : beats) });
    if (part > 0) events.push({ tick: part * beatTicks, order: -2, bytes: meter(beats) });
    events.push({ tick: pickupTicks, order: -3, bytes: tempo(quarter) });
  } else {
    events.push({ tick: 0, order: -3, bytes: tempo(quarter) });
    events.push({ tick: 0, order: -2, bytes: meter(beats) });
  }
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const track: number[] = [0, 0xff, 0x03, ...varLength(text(name).length), ...text(name)];
  let last = 0;
  for (const e of events) {
    track.push(...varLength(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  track.push(0, 0xff, 0x2f, 0);

  const header = [...text('MThd'), ...u32(6), 0, 0, 0, 1, (TICKS_PER_QUARTER >> 8) & 0xff, TICKS_PER_QUARTER & 0xff];
  return new Uint8Array([...header, ...text('MTrk'), ...u32(track.length), ...track]);
}

// ==== Reading ====

/** A note as a file has it: where in quarter notes, and in seconds at the file's own tempo. */
export interface MidiNote {
  pitch: number;
  velocity: number;
  /** Quarter notes from the start, and how many it lasts. */
  quarter: number;
  quarters: number;
  /** Seconds from the start at the file's tempo, and how long. */
  start: number;
  length: number;
}

/** A time signature a file declares: beats in a bar and the note a beat is (4 for a quarter). */
export interface MidiMeter {
  beats: number;
  unit: number;
}

export interface MidiRead {
  notes: MidiNote[];
  /** Drum notes on channel 10, left out. */
  drums: number;
  /** The time signatures the file declares, in the order they come; empty when it declares none. */
  meters: MidiMeter[];
}

class Reader {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}
  get done(): boolean {
    return this.at >= this.bytes.length;
  }
  byte(): number {
    if (this.at >= this.bytes.length) throw new MidiFileError('The file ends part way through.');
    return this.bytes[this.at++];
  }
  u16(): number {
    return (this.byte() << 8) | this.byte();
  }
  u32(): number {
    return ((this.byte() << 24) >>> 0) + (this.byte() << 16) + (this.byte() << 8) + this.byte();
  }
  tag(): string {
    return String.fromCharCode(this.byte(), this.byte(), this.byte(), this.byte());
  }
  varLength(): number {
    let v = 0;
    for (let i = 0; i < 4; i++) {
      const b = this.byte();
      v = (v << 7) | (b & 0x7f);
      if (!(b & 0x80)) return v;
    }
    throw new MidiFileError("The file isn't a MIDI file Tinpan can read.");
  }
  skip(n: number): void {
    if (this.at + n > this.bytes.length) throw new MidiFileError('The file ends part way through.');
    this.at += n;
  }
}

interface Pending {
  tick: number;
  velocity: number;
}

/** Reads a standard MIDI file (format 0, 1 or 2) into its notes, with the file's tempo changes applied. */
export function readMidiFile(bytes: Uint8Array): MidiRead {
  const r = new Reader(bytes);
  if (bytes.length < 14 || r.tag() !== 'MThd') throw new MidiFileError("The file isn't a MIDI file.");
  const headerLength = r.u32();
  if (headerLength < 6) throw new MidiFileError("The file isn't a MIDI file Tinpan can read.");
  r.u16(); // The format: 0, 1 or 2 are all read as tracks of events on one timeline.
  const trackCount = r.u16();
  const division = r.u16();
  r.skip(headerLength - 6);

  // Ticks are quarter-note divisions, or (top bit set) frames of SMPTE time: a fixed number a second.
  let ticksPerQuarter = division;
  let ticksPerSecond: number | null = null;
  if (division & 0x8000) {
    const fps = 256 - (division >> 8);
    ticksPerSecond = (fps === 29 ? 29.97 : fps) * (division & 0xff);
    ticksPerQuarter = TICKS_PER_QUARTER;
  }
  if (ticksPerQuarter <= 0 || (ticksPerSecond !== null && ticksPerSecond <= 0)) throw new MidiFileError("The file isn't a MIDI file Tinpan can read.");

  const tempos: { tick: number; seconds: number }[] = [];
  const meters: { tick: number; meter: MidiMeter }[] = [];
  const raw: { pitch: number; velocity: number; on: number; off: number }[] = [];
  let drums = 0;

  // Only track chunks count toward the header's number of tracks: a chunk of another kind is stepped over.
  for (let t = 0; t < trackCount && !r.done; ) {
    const tag = r.tag();
    const length = r.u32();
    const end = r.at + length;
    if (tag !== 'MTrk') {
      r.skip(length);
      continue;
    }
    t++;
    let tick = 0;
    let status = 0;
    const held = new Map<number, Pending[]>();
    while (r.at < end) {
      tick += r.varLength();
      let first = r.byte();
      if (first < 0x80) {
        // Running status: the byte is data for the last status.
        if (!status) throw new MidiFileError("The file isn't a MIDI file Tinpan can read.");
        r.at--;
        first = status;
      } else if (first < 0xf0) {
        status = first;
      }
      if (first === 0xff) {
        const type = r.byte();
        const len = r.varLength();
        if (type === 0x51 && len === 3) {
          const micros = (r.byte() << 16) | (r.byte() << 8) | r.byte();
          if (micros > 0) tempos.push({ tick, seconds: micros / 1e6 });
        } else if (type === 0x58 && len >= 2) {
          const beats = r.byte();
          const power = r.byte();
          r.skip(len - 2);
          if (beats > 0 && power <= 6) meters.push({ tick, meter: { beats, unit: 2 ** power } });
        } else {
          r.skip(len);
        }
        if (type === 0x2f) break;
        continue;
      }
      if (first === 0xf0 || first === 0xf7) {
        r.skip(r.varLength());
        continue;
      }
      if (first > 0xf0) continue;
      const kind = first & 0xf0;
      const channel = first & 0x0f;
      const d1 = r.byte() & 0x7f;
      const d2 = kind === 0xc0 || kind === 0xd0 ? 0 : r.byte() & 0x7f;
      if (kind !== 0x80 && kind !== 0x90) continue;
      const key = channel * 128 + d1;
      if (kind === 0x90 && d2 > 0) {
        if (channel === DRUM_CHANNEL) {
          drums += 1;
          continue;
        }
        const list = held.get(key) ?? [];
        list.push({ tick, velocity: d2 });
        held.set(key, list);
      } else {
        const started = held.get(key)?.shift();
        if (started) raw.push({ pitch: d1, velocity: started.velocity, on: started.tick, off: tick });
      }
    }
    // A note never let go ends with its track.
    for (const [key, list] of held) for (const p of list) raw.push({ pitch: key % 128, velocity: p.velocity, on: p.tick, off: tick });
    r.at = end;
  }

  const secondsAt = secondsOfTicks(tempos, ticksPerQuarter, ticksPerSecond);
  const notes = raw
    .map((n) => {
      const start = secondsAt(n.on);
      const quarter = ticksPerSecond === null ? n.on / ticksPerQuarter : start / DEFAULT_QUARTER_SECONDS;
      const quarterEnd = ticksPerSecond === null ? n.off / ticksPerQuarter : secondsAt(n.off) / DEFAULT_QUARTER_SECONDS;
      return { pitch: n.pitch, velocity: n.velocity, quarter, quarters: quarterEnd - quarter, start, length: secondsAt(n.off) - start };
    })
    .sort((a, b) => a.quarter - b.quarter || a.pitch - b.pitch);
  const declared = meters.sort((a, b) => a.tick - b.tick).map((m) => m.meter);
  return { notes, drums, meters: declared.filter((m, i) => i === 0 || m.beats !== declared[i - 1].beats || m.unit !== declared[i - 1].unit) };
}

/** A tick's time in seconds, through the file's tempo changes (MIDI's 120 quarter notes a minute before the first). */
function secondsOfTicks(tempos: { tick: number; seconds: number }[], ticksPerQuarter: number, ticksPerSecond: number | null): (tick: number) => number {
  if (ticksPerSecond !== null) return (tick) => tick / ticksPerSecond;
  const changes = [...tempos].sort((a, b) => a.tick - b.tick);
  return (tick) => {
    let seconds = 0;
    let from = 0;
    let quarter = DEFAULT_QUARTER_SECONDS;
    for (const c of changes) {
      if (c.tick >= tick) break;
      seconds += ((c.tick - from) / ticksPerQuarter) * quarter;
      from = c.tick;
      quarter = c.seconds;
    }
    return seconds + ((tick - from) / ticksPerQuarter) * quarter;
  };
}

/**
 * A file's notes as a Keys track's: on the song's beats from its bar 1 when it has a tempo, and at the file's own times when
 * it hasn't. Each gets its own id.
 */
export function notesFromMidi(read: MidiRead, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>, now: Date): Note[] {
  const quarter = quarterSeconds(song);
  // The file's start is its bar 1, which goes on the song's.
  const one = barOneOf(song);
  return sortNotes(
    read.notes.map((n) =>
      tidyNote({
        id: newId(now),
        pitch: n.pitch,
        start: quarter === null ? n.start : one + n.quarter * quarter,
        length: quarter === null ? n.length : n.quarters * quarter,
        velocity: n.velocity,
      }),
    ),
  );
}

/**
 * Whether a file's bars drift apart from the song's once its notes are in, and how to say so: the line when
 * a time signature the file declares has bars of another length than the song's (3/4 into 4/4), null when
 * they line up (6/8 into 3/4 is the same three quarter notes a bar), when the file declares none, or when the
 * song has no tempo (the notes keep the file's own times, and there are no bars to line up).
 */
export function meterLine(read: Pick<MidiRead, 'meters'>, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>, fileName: string): string | null {
  if (!song.bpm) return null;
  const unit = beatUnitOf(song);
  const songBar = (Math.max(1, song.beatsPerBar) * 4) / unit;
  const other = read.meters.find((m) => Math.abs((m.beats * 4) / m.unit - songBar) > 1e-9);
  if (!other) return null;
  return `${fileName} is in ${other.beats}/${other.unit} and the song is in ${Math.max(1, song.beatsPerBar)}/${unit}. Its notes keep their rhythm, so its bars don't line up with the song's.`;
}

/** How a file's notes go into a track that already has some: in place of them, or added to them. */
export type BringInHow = 'replace' | 'add';

/**
 * A file's notes put into the note track `trackId` (`notesFromMidi`, on the song's beats as they are now):
 * added to the notes it has, or in their place. One change, so one Undo puts back what was there.
 */
export function bringInMidi(song: Song, trackId: string, read: MidiRead, how: BringInHow, now: Date): Song {
  if (read.notes.length === 0) return song;
  const brought = notesFromMidi(read, song, now);
  return editNotes(song, trackId, (ns) => sortNotes(how === 'add' ? [...ns, ...brought] : brought), now);
}

/** What bringing in a file did, a line each, for under the Notes card's buttons. */
export function broughtInLines(added: number, drums: number, fileName: string, how: BringInHow): string[] {
  const notes = (n: number) => (n === 1 ? '1 note' : `${n} notes`);
  const lines = [added === 0 ? `${fileName} has no notes to add.` : how === 'replace' ? `Replaced the notes with ${notes(added)} from ${fileName}.` : `Added ${notes(added)} from ${fileName}.`];
  if (drums > 0) lines.push(`${drums === 1 ? "1 drum note wasn't" : `${drums} drum notes weren't`} added (MIDI channel 10).`);
  return lines;
}
