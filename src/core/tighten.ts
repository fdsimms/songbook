import { clampSwing } from './drums';
import type { Levels } from './duck';
import { barOneOf, gridSeconds } from './grid';
import { replaceClipWith } from './song';
import { beatUnitOf } from './timeSignature';
import { MIN_CLIP, fadeFields, fadesOf, playedAudio } from './timeline';
import type { Clip, Song } from './types';

/**
 * Tightening a take to the beat: finding where each note starts in a clip, cutting the clip there
 * and moving each piece part or all of the way to the nearest beat, eighth note (straight, swung or
 * a triplet) or sixteenth note, for one clip or every clip on its track.
 *
 * The engine only reads the recording's loudness (`peaks`, `ONSET_BUCKET` seconds a value) and plays
 * the clips this makes, as it plays any others. Nothing is time-stretched, so the sound of each note
 * is never changed: only where it starts.
 */

/** Seconds of audio per loudness value read to find notes: fine enough to place a note within 5 ms. */
export const ONSET_BUCKET = 0.005;

/** The grid that is a beat: the note the song's tempo counts (a quarter in 4/4, an eighth in 6/8, a half in 2/2). */
export const BEAT_GRID = 1;

/**
 * What a note's start is pulled toward (and what the piano roll snaps to, src/core/noteEntry.ts): a beat
 * (`BEAT_GRID`), or a note value, `grid` quarter notes long, so a 1/16 note is a sixteenth note whatever the
 * time signature, as the step grid's squares are (`gridSeconds`).
 */
export const TIGHTEN_GRIDS = [
  { grid: BEAT_GRID, title: 'Beat', name: 'beat' },
  { grid: 0.5, title: '1/8 note', name: 'eighth note' },
  { grid: 1 / 3, title: '1/8 triplet', name: 'eighth-note triplet' },
  { grid: 0.25, title: '1/16 note', name: 'sixteenth note' },
] as const;
export type TightenGrid = (typeof TIGHTEN_GRIDS)[number]['grid'];
export const DEFAULT_GRID: TightenGrid = 0.5;

export { gridSeconds };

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

/** What the Strength slider says beside it: the name, then the share of the way to the grid. */
export function strengthReadout(strength: number): string {
  return `${strengthName(strength)}, ${Math.round(strength * 100)}%`;
}

/** Whether a grid can swing: eighth and sixteenth notes can, a beat and a triplet can't. */
export function swingApplies(grid: number): boolean {
  return grid === 0.5 || grid === 0.25;
}

/** The grid's name for the panel's sentences: "swung eighth note" when it swings. */
export function gridName(grid: number, swing: number): string {
  const name = TIGHTEN_GRIDS.find((g) => g.grid === grid)?.name ?? 'beat';
  return swingApplies(grid) && swing >= 0.025 ? `swung ${name}` : name;
}

/**
 * The grid point nearest `t`, in seconds from the song's start: every `step` seconds from `origin` (where
 * bar 1 starts, src/core/grid.ts), with every second point `swing` of a step late (the same swing a Drums
 * track's beat has, src/core/drums.ts).
 */
export function nearestOnGrid(t: number, step: number, swing: number, origin: number): number {
  const k0 = Math.floor((t - origin) / step);
  let best = origin;
  let gap = Infinity;
  for (let k = k0 - 1; k <= k0 + 2; k++) {
    const point = origin + k * step + (Math.abs(k) % 2 === 1 ? swing * step : 0);
    if (Math.abs(point - t) < gap) {
      gap = Math.abs(point - t);
      best = point;
    }
  }
  return best;
}

/** What Tighten will do, said before it's pressed: to the clip, or (`trackName`) every clip on its track. */
export function tightenHint(strength: number, grid: string, trackName: string | null): string {
  const what = trackName === null ? 'the clip' : `every clip on the ${trackName} track`;
  return `Cuts ${what} where each note starts and moves each one ${strength < STRENGTH_MOST ? 'part of the way' : 'all the way'} to the nearest ${grid}.`;
}

/**
 * How much louder than the last 20 ms a bucket has to be to start a note. Chosen from how a struck or
 * plucked note's peak jumps over the last one's ringing, not yet tried on many real recordings: a
 * smooth legato line may show no jump at all, and then its notes aren't found (the panel says so).
 */
const RISE_DB = 6;
const RISE_LOOKBACK = 4;
/**
 * A jump only starts a note when it also rises this far above everything in the stretch before it,
 * `LOWEST_CYCLE` long: one whole cycle of the lowest note there is to play (a five-string bass's low
 * B, 31 Hz). A low note's own wave is slow enough for its peaks to come and go from one 5 ms bucket to
 * the next, which over 20 ms reads as a jump every cycle, and a held low note was cut up as if it were
 * many. The same peak one cycle earlier is the tell: a new note is louder than the last cycle, the next
 * swing of the same note isn't. A note played again while the last one still rings just as loud shows
 * no rise and isn't found, as before. Checked on made-up low voices and bass notes only (a pulse train
 * through a vowel's resonances, and a decaying stack of harmonics), not yet on a real bass take.
 */
const ABOVE_LAST_CYCLE_DB = 2;
const LOWEST_CYCLE = 0.035;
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
 * over the last 20 ms and above the whole cycle of the lowest note before that (`ABOVE_LAST_CYCLE_DB`),
 * loud enough to be playing rather than noise; the time is the first bucket of the jump, so it's at
 * most one bucket late.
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
  const cycle = Math.max(1, Math.ceil(LOWEST_CYCLE / bucket));
  const out: number[] = [];
  let lastAt = -Infinity;
  for (let i = first; i < last; i++) {
    const db = dbAt(i);
    if (db < floor) continue;
    let quietest = i - 1;
    for (let j = i - 2; j >= i - RISE_LOOKBACK; j--) if (dbAt(j) < dbAt(quietest)) quietest = j;
    if (db - dbAt(quietest) < RISE_DB) continue;
    // The loudest of the cycle before the jump: a low note's last swing, or the last note's ringing.
    let before = dbAt(quietest);
    for (let j = quietest - 1; j > quietest - cycle; j--) before = Math.max(before, dbAt(j));
    if (db - before < ABOVE_LAST_CYCLE_DB) continue;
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
 * `strength` of the way to the nearest `beats` of a beat at `bpm` (`nearestOnGrid`, swung by
 * `swing`), counted from the song's start.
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
  /** The note a beat is: the bottom of the song's time signature (`beatUnitOf`). */
  unit: number;
  /** A grid from `TIGHTEN_GRIDS`. */
  grid: number;
  /** Every second grid point this share of a step late; only where the grid can swing (`swingApplies`). */
  swing: number;
  strength: number;
  /** Where bar 1 starts (src/core/grid.ts `barOneOf`), which the grid is lined up with. */
  origin: number;
  newId: () => string;
}): Tightened {
  const { clip, levels, bucket, bpm, unit, grid, newId } = args;
  const swing = swingApplies(grid) ? clampSwing(args.swing) : 0;
  const strength = Math.min(STRENGTH_MOST, Math.max(0, args.strength));
  const from = clip.offset;
  const to = clip.offset + clip.length;
  const step = gridSeconds(bpm, unit, grid);
  const onsets = noteOnsets(levels, bucket, from, to);
  const shiftOf = (note: number) => {
    const t = clip.start + note - clip.offset;
    return (nearestOnGrid(t, step, swing, args.origin) - t) * strength;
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
    if (prev.note === null && start < from) {
      // Not enough of the clip before its first note to fill the gap the note leaves by moving later (there may be
      // no recording there at all, which plays as silence): what's before the note moves with it, in one piece.
      prev.shift = shift;
      prev.note = note;
      continue;
    }
    if (prevEnd - prev.from < MIN_CLIP || to - start < MIN_CLIP) continue;
    if (prev.note !== null && start < prev.note + MIN_CLIP) continue;
    prev.to = prevEnd;
    pieces.push({ from: start, to, shift, note });
  }

  const notes = pieces.filter((p) => p.note !== null);
  const moved = notes.filter((p) => Math.abs(p.shift) >= 0.0005);
  const furthest = Math.max(0, ...notes.map((p) => Math.abs(p.shift)));
  if (moved.length === 0) return { clips: [clip], notes: onsets.length, moved: 0, furthest: 0 };

  return { clips: cutInto(clip, pieces, newId), notes: onsets.length, moved: moved.length, furthest };
}

/** The clip cut into `pieces` of its take, each moved by its own shift: the first keeps the clip's id, and each one fades into the next. */
export function cutInto(clip: Clip, pieces: readonly Pick<Piece, 'from' | 'to' | 'shift'>[], newId: () => string): Clip[] {
  const { fadeIn, fadeOut } = fadesOf(clip);
  return pieces.map((p, i): Clip => {
    const firstPiece = i === 0;
    const lastPiece = i === pieces.length - 1;
    // Each piece but the last runs on past where the next begins, fading out while it fades in.
    const length = p.to - p.from + (lastPiece ? 0 : CUT_FADE);
    let start = clip.start + (p.from - clip.offset) + p.shift;
    let offset = p.from;
    let cut = 0;
    // A first note moved earlier than the song's start is trimmed there rather than played early.
    if (start < 0) {
      cut = -start;
      offset += cut;
      start = 0;
    }
    const piece: Clip = { id: firstPiece ? clip.id : newId(), takeId: clip.takeId, start, offset, length: length - cut, ...(clip.db !== undefined ? { db: clip.db } : {}) };
    return withFades(piece, firstPiece ? { ...fadeFields(clip, 'in'), fadeIn } : { fadeIn: CUT_FADE }, lastPiece ? { ...fadeFields(clip, 'out'), fadeOut } : { fadeOut: CUT_FADE });
  });
}

/** The piece with those two fades as far as they fit, a fade of none left off. */
function withFades(piece: Clip, ins: Pick<Clip, 'fadeIn' | 'fadeInShape'>, outs: Pick<Clip, 'fadeOut' | 'fadeOutShape'>): Clip {
  const faded = { ...piece, ...ins, ...outs };
  const fitted = { ...faded, ...fadesOf(faded) };
  return { ...piece, ...fadeFields(fitted, 'in'), ...fadeFields(fitted, 'out') };
}

/** What the panel says after tightening: how many notes moved and by how much, or why none did. */
export function tightenedText(result: Pick<TrackTightened, 'notes' | 'moved' | 'furthest' | 'clips'>, grid: string, whole: boolean): string {
  const where = whole ? 'on this track' : 'in this clip';
  if (result.notes === 0) return `Couldn't find where the notes start ${where}. It works best on clear notes played to the click, like drums, bass or strumming.`;
  if (result.moved === 0) return `The notes ${where} are already on the nearest ${grid}.`;
  const ms = Math.max(1, Math.round(result.furthest * 1000));
  const notes = result.moved === 1 ? '1 note' : `${result.moved} notes`;
  if (!whole) return `Moved ${notes}. The furthest moved ${ms} ms. Undo, at the top of the screen, puts the clip back as it was.`;
  const clips = result.clips === 1 ? '1 clip' : `${result.clips} clips`;
  return `Moved ${notes} in ${clips}. The furthest moved ${ms} ms. Undo, at the top of the screen, puts the track back as it was.`;
}

/** Whether every piece a tightening made is still in the song as it was made: not moved, trimmed or removed since. */
export function piecesIntact(song: Song, pieces: readonly Clip[]): boolean {
  const track = song.tracks.find((t) => t.clips.some((c) => c.id === pieces[0]?.id));
  return (
    !!track &&
    pieces.every((p) => {
      const now = track.clips.find((c) => c.id === p.id);
      // Field by field: a save that merged, or the song read back from its file, lists a clip's fields
      // in another order, which is no change.
      const keys = new Set([...Object.keys(p), ...(now ? Object.keys(now) : [])]) as Set<keyof Clip>;
      return !!now && [...keys].every((k) => now[k] === p[k]);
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

/** One clip a tightening cut into pieces: kept so pressing Tighten again can start over from it. */
export interface ClipTightening {
  original: Clip;
  pieces: Clip[];
  /** The clips on other tracks cut the same way with it (src/core/tightenTogether.ts), put back when it is. */
  others?: readonly ClipTightening[];
}

/** The song with a clip put back as it was before `made`, and the ones cut along with it. Null when any piece has been changed since: then they all stay. */
function untightened(song: Song, made: ClipTightening, now: Date): Song | null {
  const all = [made, ...(made.others ?? [])];
  if (!all.every((m) => piecesIntact(song, m.pieces))) return null;
  return all.reduce((s, m) => rejoinTightened(s, m.original, m.pieces, now) ?? s, song);
}

export interface TrackTightened extends Omit<Tightened, 'clips'> {
  /** How many clips were cut into pieces. */
  clips: number;
}

/** The recordings `tightenInSong` reads for the clip `clipId`, or every clip on its track (`whole`). */
export function tightenFiles(song: Song, clipId: string, whole: boolean): string[] {
  const track = song.tracks.find((t) => t.clips.some((c) => c.id === clipId));
  if (!track) return [];
  const clips = whole ? track.clips : track.clips.filter((c) => c.id === clipId);
  const files = clips.flatMap((c) => {
    const take = song.takes.find((t) => t.id === c.takeId);
    return take ? [playedAudio(track, take, c).file] : [];
  });
  return [...new Set(files)];
}

/**
 * Tightens the clip `clipId`, or every clip on its track (`whole`), from `levels` (each recording's,
 * read at `ONSET_BUCKET`, by its file as `tightenFiles` names it). Each earlier tightening in `made`
 * whose pieces are still as it left them (`piecesIntact`) is put back together first, so another
 * strength or grid starts over from the clips as they were, in one step. A clip whose recording
 * isn't in `levels` is left as it is. Null when the clip is gone.
 */
export function tightenInSong(args: {
  song: Song;
  clipId: string;
  whole: boolean;
  made: readonly ClipTightening[];
  levels: Levels;
  bpm: number;
  /** A grid from `TIGHTEN_GRIDS`, on the song's time signature. */
  grid: number;
  swing: number;
  strength: number;
  newId: () => string;
  now: Date;
}): { song: Song; result: TrackTightened; made: ClipTightening[]; pieces: Clip[] } | null {
  const { clipId, whole, levels, now } = args;
  const trackId = args.song.tracks.find((t) => t.clips.some((c) => c.id === clipId))?.id;
  if (!trackId) return null;
  let song = args.song;
  const made = [...args.made];
  // Latest first: a later tightening's pieces may sit inside what an earlier one is put back from.
  for (let i = made.length - 1; i >= 0; i--) {
    const m = made[i];
    if (!whole && m.pieces[0]?.id !== clipId) continue;
    if (!song.tracks.find((t) => t.id === trackId)?.clips.some((c) => c.id === m.pieces[0]?.id)) continue;
    const joined = untightened(song, m, now);
    if (!joined) continue;
    song = joined;
    made.splice(i, 1);
  }
  const track = song.tracks.find((t) => t.id === trackId)!;
  const targets = whole ? track.clips : track.clips.filter((c) => c.id === clipId);
  const result: TrackTightened = { clips: 0, notes: 0, moved: 0, furthest: 0 };
  const pieces: Clip[] = [];
  for (const clip of targets) {
    const take = song.takes.find((t) => t.id === clip.takeId);
    const played = take ? playedAudio(track, take, clip) : null;
    const clipLevels = played ? levels[played.file] : undefined;
    if (!played || !clipLevels) continue;
    // Its notes are found where the clip is in the file played, and the pieces put back to where they are in the take.
    const intoFile = played.offset - clip.offset;
    const r = tightenClip({ clip: { ...clip, offset: played.offset }, levels: clipLevels, bucket: ONSET_BUCKET, bpm: args.bpm, unit: beatUnitOf(song), grid: args.grid, swing: args.swing, strength: args.strength, origin: barOneOf(song), newId: args.newId });
    result.notes += r.notes;
    if (r.moved === 0) continue;
    result.moved += r.moved;
    result.clips += 1;
    result.furthest = Math.max(result.furthest, r.furthest);
    const cut = intoFile === 0 ? r.clips : r.clips.map((c) => ({ ...c, offset: c.offset - intoFile }));
    song = replaceClipWith(song, clip.id, cut, now);
    made.push({ original: clip, pieces: cut });
    pieces.push(...cut);
  }
  return { song, result, made: made.slice(-50), pieces };
}
