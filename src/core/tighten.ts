import { replaceClipWith } from './song';
import { MIN_CLIP, fadesOf } from './timeline';
import type { Clip, Song } from './types';

/**
 * Tightening a take to the beat: finding where each note starts in a clip, cutting the clip there
 * and moving each piece part or all of the way to the nearest beat, eighth or sixteenth note.
 *
 * The engine only reads the recording's loudness (`peaks`, `ONSET_BUCKET` seconds a value) and plays
 * the clips this makes, as it plays any others. Nothing is time-stretched, so the sound of each note
 * is never changed: only where it starts.
 */

/** Seconds of audio per loudness value read to find notes: fine enough to place a note within 5 ms. */
export const ONSET_BUCKET = 0.005;

/** What a note's start is pulled toward, as a fraction of a beat. */
export const TIGHTEN_GRIDS = [
  { beats: 1, title: 'Beat', name: 'beat' },
  { beats: 0.5, title: '1/8 note', name: 'eighth note' },
  { beats: 0.25, title: '1/16 note', name: 'sixteenth note' },
] as const;
export type TightenGrid = (typeof TIGHTEN_GRIDS)[number]['beats'];
export const DEFAULT_GRID: TightenGrid = 0.5;

/** How far of the way to the grid each note moves: from taking the edge off to exactly on it. */
export const STRENGTH_LEAST = 0.25;
export const STRENGTH_MOST = 1;
export const DEFAULT_STRENGTH = 0.6;

/** A strength as the slider sets it: to the nearest 5%, within the range. */
export function strengthOf(value: number): number {
  return Math.min(STRENGTH_MOST, Math.max(STRENGTH_LEAST, Math.round(value * 20) / 20));
}

/** The name the panel gives a strength. Only Full puts the notes exactly on the grid. */
export function strengthName(strength: number): 'Light' | 'Medium' | 'Full' {
  return strength < 0.45 ? 'Light' : strength < STRENGTH_MOST ? 'Medium' : 'Full';
}

/** What Tighten will do, said before it's pressed. */
export function tightenHint(strength: number, gridName: string): string {
  return `Cuts the clip where each note starts and moves each one ${strength < STRENGTH_MOST ? 'part of the way' : 'all the way'} to the nearest ${gridName}.`;
}

/**
 * How much louder than the last 20 ms a bucket has to be to start a note. Chosen from how a struck or
 * plucked note's peak jumps over the last one's ringing, not yet tried on many real recordings: a
 * smooth legato line may show no jump at all, and then its notes aren't found (the panel says so).
 */
const RISE_DB = 6;
const RISE_LOOKBACK = 4;
/** A note starts within this many dB of the clip's loudest, and never below `ONSET_FLOOR_DB`: breath and hiss don't count. */
const ONSET_BELOW_LOUDEST = 30;
const ONSET_FLOOR_DB = -50;
/** Two notes closer than this are one (the strings of a strum, a flam): it's shorter than a sixteenth note at 200 BPM. */
export const MIN_NOTE_GAP = 0.07;
/** A cut goes this far before the note it starts, so the note's attack is never inside a fade. */
export const CUT_BEFORE = 0.015;
/** Where two pieces meet, the first fades out while the second fades in over this long, so the cut doesn't click. */
export const CUT_FADE = 0.01;

const toDb = (level: number) => 20 * Math.log10(Math.max(level, 1e-6));

/**
 * Where notes start in a recording between take times `from` and `to`, in take seconds, from its
 * loudness (`levels`, one peak per `bucket` seconds). A note starts where the level jumps `RISE_DB`
 * over the last 20 ms, loud enough to be playing rather than noise; the time is the first bucket of
 * the jump, so it's at most one bucket late.
 */
export function noteOnsets(levels: readonly number[], bucket: number, from: number, to: number): number[] {
  const first = Math.max(0, Math.floor(from / bucket));
  const last = Math.min(levels.length, Math.ceil(to / bucket));
  let loudest = 0;
  for (let i = first; i < last; i++) loudest = Math.max(loudest, levels[i]);
  if (loudest <= 0) return [];
  const floor = Math.max(toDb(loudest) - ONSET_BELOW_LOUDEST, ONSET_FLOOR_DB);
  // Before the recording began is silence.
  const dbAt = (i: number) => (i < 0 ? -120 : toDb(levels[i]));
  const out: number[] = [];
  let lastAt = -Infinity;
  for (let i = first; i < last; i++) {
    const db = dbAt(i);
    if (db < floor) continue;
    let quietest = i - 1;
    for (let j = i - 2; j >= i - RISE_LOOKBACK; j--) if (dbAt(j) < dbAt(quietest)) quietest = j;
    if (db - dbAt(quietest) < RISE_DB) continue;
    const at = (quietest + 1) * bucket;
    if (at - lastAt < MIN_NOTE_GAP || at < from || at >= to) continue;
    out.push(at);
    lastAt = at;
  }
  return out;
}

export interface Tightened {
  /** The clip cut into pieces, the first keeping its id; just the clip itself when nothing moves. */
  clips: Clip[];
  /** Notes found in the clip, and how many of them moved at all. */
  notes: number;
  moved: number;
  /** The most any note moved, in seconds. */
  furthest: number;
}

interface Piece {
  /** Where in the take the piece begins and ends. */
  from: number;
  to: number;
  /** How far it moves along the timeline. */
  shift: number;
  /** The note it starts with, in take seconds; null for what comes before the first note. */
  note: number | null;
}

/**
 * The clip cut at each note (`noteOnsets` in `levels`, read at `bucket`) and each piece moved
 * `strength` of the way to the nearest `beats` of a beat at `bpm`, counted from the song's start.
 *
 * Where two pieces meet is chosen so nothing is lost or heard twice: a note that moved later than
 * the one before it starts its piece earlier in the take, so the sound before it (the note before
 * ringing on) fills what would be a gap, and a note that moved earlier cuts the one before it short.
 * Either way each piece ends before the next note's attack and begins after the last one's. A note
 * that would land on top of the one before it, or too close to the clip's edge for a piece of its
 * own, stays with the piece before it.
 */
export function tightenClip(args: {
  clip: Clip;
  levels: readonly number[];
  bucket: number;
  bpm: number;
  beats: number;
  strength: number;
  newId: () => string;
}): Tightened {
  const { clip, levels, bucket, bpm, beats, newId } = args;
  const strength = Math.min(STRENGTH_MOST, Math.max(0, args.strength));
  const from = clip.offset;
  const to = clip.offset + clip.length;
  const step = (60 / bpm) * beats;
  const onsets = noteOnsets(levels, bucket, from, to);
  const shiftOf = (note: number) => {
    const t = clip.start + note - clip.offset;
    return (Math.round(t / step) * step - t) * strength;
  };

  const pieces: Piece[] = [{ from, to, shift: 0, note: null }];
  for (const note of onsets) {
    const shift = shiftOf(note);
    const prev = pieces[pieces.length - 1];
    if (prev.note === null && note - from < CUT_BEFORE + MIN_CLIP) {
      // The clip starts with this note: the first piece is the note's own.
      prev.shift = shift;
      prev.note = note;
      continue;
    }
    if (prev.note !== null && note + shift - (prev.note + prev.shift) < MIN_NOTE_GAP) continue;
    const start = note - CUT_BEFORE - Math.max(0, shift - prev.shift);
    const prevEnd = note - CUT_BEFORE - Math.max(0, prev.shift - shift);
    if (prevEnd - prev.from < MIN_CLIP || to - start < MIN_CLIP) continue;
    if (prev.note !== null && start < prev.note + MIN_CLIP) continue;
    prev.to = prevEnd;
    pieces.push({ from: start, to, shift, note });
  }

  const notes = pieces.filter((p) => p.note !== null);
  const moved = notes.filter((p) => Math.abs(p.shift) >= 0.0005);
  const furthest = Math.max(0, ...notes.map((p) => Math.abs(p.shift)));
  if (moved.length === 0) return { clips: [clip], notes: onsets.length, moved: 0, furthest: 0 };

  const { fadeIn, fadeOut } = fadesOf(clip);
  const clips = pieces.map((p, i): Clip => {
    const firstPiece = i === 0;
    const lastPiece = i === pieces.length - 1;
    // Each piece but the last runs on past where the next begins, fading out while it fades in.
    const length = p.to - p.from + (lastPiece ? 0 : CUT_FADE);
    let start = clip.start + (p.from - from) + p.shift;
    let offset = p.from;
    let cut = 0;
    // A first note moved earlier than the song's start is trimmed there rather than played early.
    if (start < 0) {
      cut = -start;
      offset += cut;
      start = 0;
    }
    const piece: Clip = { id: firstPiece ? clip.id : newId(), takeId: clip.takeId, start, offset, length: length - cut };
    const ins = firstPiece ? fadeIn : CUT_FADE;
    const outs = lastPiece ? fadeOut : CUT_FADE;
    return withFades(piece, ins, outs);
  });
  return { clips, notes: onsets.length, moved: moved.length, furthest };
}

/** The piece with fades of `fadeIn` and `fadeOut` as far as they fit, a fade of none left off. */
function withFades(clip: Clip, fadeIn: number, fadeOut: number): Clip {
  const fitted = fadesOf({ ...clip, fadeIn, fadeOut });
  const out: Clip = { ...clip };
  if (fitted.fadeIn > 0) out.fadeIn = fitted.fadeIn;
  if (fitted.fadeOut > 0) out.fadeOut = fitted.fadeOut;
  return out;
}

/** What the panel says after tightening: how many notes moved and by how much, or why none did. */
export function tightenedText(result: Pick<Tightened, 'notes' | 'moved' | 'furthest'>, gridName: string): string {
  if (result.notes === 0) return "Couldn't find where the notes start in this clip. It works best on clear notes played to the click, like drums, bass or strumming.";
  if (result.moved === 0) return `The notes in this clip are already on the nearest ${gridName}.`;
  const ms = Math.max(1, Math.round(result.furthest * 1000));
  const notes = result.moved === 1 ? '1 note' : `${result.moved} notes`;
  return `Moved ${notes}. The furthest moved ${ms} ms. Undo, at the top of the screen, puts the clip back as it was.`;
}

/** Whether every piece a tightening made is still in the song as it was made: not moved, trimmed or removed since. */
export function piecesIntact(song: Song, pieces: readonly Clip[]): boolean {
  const track = song.tracks.find((t) => t.clips.some((c) => c.id === pieces[0]?.id));
  return (
    !!track &&
    pieces.every((p) => {
      const now = track.clips.find((c) => c.id === p.id);
      return !!now && JSON.stringify(now) === JSON.stringify(p);
    })
  );
}

/**
 * The song with the pieces a tightening made put back together as `original`, where the first piece
 * was, so pressing Tighten again with another strength starts from the clip as it was rather than
 * from its first piece. Null when they aren't `piecesIntact`: then they're the person's own clips,
 * and they stay as they are.
 */
export function rejoinTightened(song: Song, original: Clip, pieces: readonly Clip[], now: Date): Song | null {
  if (!piecesIntact(song, pieces)) return null;
  const others = new Set(pieces.slice(1).map((p) => p.id));
  const joined = replaceClipWith(song, pieces[0].id, [original], now);
  return { ...joined, tracks: joined.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => !others.has(c.id)) })) };
}
