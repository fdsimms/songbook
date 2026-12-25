import type { Sound } from './ear';
import type { Loop } from './loop';
import { isPlayed } from './stretchedTakes';
import { IN_TUNE } from './tuner';
import type { NoteEdit, Song, Take, TakeNotes, Track, TrackTune } from './types';

/**
 * Notes changed by hand, on top of a track's pitch correction (src/core/tune.ts): the Notes editor
 * (src/ui/song/NotesEditor.tsx) and the notes row on the Layers tab (src/ui/song/NotesLane.tsx).
 *
 * A take's pitch, followed frame by frame (`trackPitch`), is cut into notes where it settles on a new
 * pitch (`findNotes`), and where the owner split one by hand. A note changed by hand is kept as an
 * edit with its own start and end in the take (`NoteEdit`), so it stays where it was if the notes are
 * found a little differently later. Over an edit's frames, `applyNoteEdits` replaces what pitch
 * correction would do: the note is moved to its note (`noteTarget`), and its pitch around that note is
 * pulled apart into drift (the slow part) and vibrato (what's left), each kept, cut or scaled.
 *
 * An edit can also move a note in time or make it longer or shorter (`placeNotes`): the notes' starts
 * and ends make a map from the take to its tuned copy, the stretches between notes stretched or
 * squeezed to make room, and a note in the way shortened. `shiftPitch` (tune.ts) takes each slice it
 * lays down from where the map says, so the timing is changed by the same pass that moves the pitch.
 *
 * Nothing here knows about scales: what pitch correction would pull a note to comes in as `snap`, so
 * this file and tune.ts don't import each other.
 */

/** A note found in a take. */
export interface SungNote {
  /** Where it starts and ends in the take, in seconds. */
  start: number;
  end: number;
  /** Its frames: the first, and one past the last. */
  from: number;
  to: number;
  /** The middle of its pitch: the median of its frames, as MIDI with its fraction. */
  centre: number;
}

/** How the pitch is smoothed to find where it settles on a new note, and to tell drift from vibrato: four frames each side, 180 ms, about one cycle of vibrato. */
const SMOOTH = 4;
/** How far the smoothed pitch has to move from a note's middle, in semitones, to be a new note. */
const LEAP = 0.6;
/** For this many frames in a row (60 ms), so a scoop or a wobble isn't a new note. */
const SETTLED = 3;
/** The shortest note found on its own (100 ms), so a scoop into a note isn't a note of its own; a split made by hand can be shorter. */
const SHORTEST = 5;

/** The shortest a note can be made (40 ms). */
const SHORTEST_HEARD = 0.04;

/** The steps of Vibrato: how much of it is kept. */
const VIBRATO_SCALE = [0, 0.5, 1, 1.5, 2];
export const VIBRATO_LABELS = ['None', 'Less', 'As sung', 'More', 'Twice as much'];
export const DRIFT_LABELS = ['As sung', 'A little', 'Half', 'Mostly', 'Flat'];
/** The highest step of Drift and Vibrato (each has five). */
export const NOTE_TOP_STEP = 4;
/** Vibrato as sung. */
export const VIBRATO_AS_SUNG = 2;

const stepOf = (v: number) => Math.min(NOTE_TOP_STEP, Math.max(0, Math.round(v)));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Each frame in `from`..`to` as the mean of the frames within `SMOOTH` of it, in that range. */
function smoothed(values: ArrayLike<number>, from: number, to: number): Float32Array {
  const out = new Float32Array(to - from);
  for (let j = from; j < to; j++) {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(from, j - SMOOTH); k < Math.min(to, j + SMOOTH + 1); k++) {
      sum += values[k];
      count++;
    }
    out[j - from] = sum / count;
  }
  return out;
}

/** The frame a time in the take falls on. */
const frameOf = (seconds: number, frameSeconds: number) => Math.round(seconds / frameSeconds);

/**
 * The notes in a take's pitch (MIDI per frame, NaN where nothing's sung, a frame each
 * `frameSeconds`): each stretch that's sung, cut where the pitch settles on another note and at each
 * of `splits` (seconds).
 */
export function findNotes(pitch: Float32Array, frameSeconds: number, splits: readonly number[] = []): SungNote[] {
  const cuts = new Set(splits.map((s) => frameOf(s, frameSeconds)));
  const ranges: [number, number][] = [];
  const n = pitch.length;
  for (let a = 0; a < n; ) {
    if (Number.isNaN(pitch[a])) {
      a++;
      continue;
    }
    let b = a;
    while (b < n && !Number.isNaN(pitch[b])) b++;
    const smooth = smoothed(pitch, a, b);
    let start = a;
    let sum = 0;
    let count = 0;
    let away = 0;
    for (let j = a; j < b; j++) {
      if (j > start && cuts.has(j)) {
        ranges.push([start, j]);
        start = j;
        sum = 0;
        count = 0;
        away = 0;
      }
      const v = smooth[j - a];
      if (count > 0 && Math.abs(v - sum / count) > LEAP) {
        away++;
        // The smoothing starts moving a few frames before the pitch does: cut where the pitch itself first leaves.
        const mean = sum / count;
        let at = j - away + 1;
        for (let k = at; k < Math.min(b, at + SMOOTH + 1); k++) {
          if (Math.abs(pitch[k] - mean) > LEAP) {
            at = k;
            break;
          }
        }
        if (away >= SETTLED && at - start >= SHORTEST && at <= j) {
          ranges.push([start, at]);
          start = at;
          sum = 0;
          count = 0;
          for (let k = at; k <= j; k++) {
            sum += pitch[k];
            count++;
          }
          away = 0;
        }
        continue;
      }
      away = 0;
      // The note's middle is the mean of the pitch itself, which the smoothing would drag toward the notes either side.
      sum += pitch[j];
      count++;
    }
    // A last piece too short to be a note on its own belongs to the one before, unless it was split off by hand.
    const last = ranges[ranges.length - 1];
    if (last && last[1] === start && b - start < SHORTEST && !cuts.has(start)) last[1] = b;
    else ranges.push([start, b]);
    a = b;
  }
  return ranges.map(([from, to]) => {
    const sung: number[] = [];
    for (let j = from; j < to; j++) sung.push(pitch[j]);
    return { from, to, start: from * frameSeconds, end: to * frameSeconds, centre: median(sung) };
  });
}

/** The edit made to `note`, if any: the one whose middle is inside it. */
export function editOf(note: Pick<SungNote, 'start' | 'end'>, notes: TakeNotes | undefined): NoteEdit | null {
  return notes?.edits.find((e) => (e.start + e.end) / 2 >= note.start && (e.start + e.end) / 2 < note.end) ?? null;
}

/** The note a note is tuned to: where it was moved, or what pitch correction pulls its middle to. */
export function noteTarget(centre: number, edit: Pick<NoteEdit, 'to'> | null, snap: (midi: number) => number): number {
  return edit?.to ?? snap(centre);
}

/** The edit a note starts with when it's first changed: as pitch correction would have it, with drift and vibrato as sung. */
const untouched = (note: Pick<SungNote, 'start' | 'end'>): NoteEdit => ({ start: note.start, end: note.end, to: null, drift: 0, vibrato: VIBRATO_AS_SUNG });

const isUntouched = (e: NoteEdit) => e.to === null && e.drift === 0 && e.vibrato === VIBRATO_AS_SUNG && !e.move && !e.lengthen;

/** Seconds to the nearest thousandth, so steps of a hundredth add up to what's shown. */
const ms = (seconds: number) => Math.round(seconds * 1000) / 1000;

const tidy = (notes: TakeNotes): TakeNotes => ({ edits: [...notes.edits].sort((a, b) => a.start - b.start), splits: [...notes.splits].sort((a, b) => a - b) });

const NONE: TakeNotes = { edits: [], splits: [] };

/**
 * The take's notes with `note` changed by `patch`, its edit taking the note's start and end. An edit
 * left as it started (`untouched`) is dropped, so the note goes back to plain pitch correction.
 */
export function withNoteEdit(notes: TakeNotes | undefined, note: Pick<SungNote, 'start' | 'end'>, patch: Partial<Pick<NoteEdit, 'to' | 'drift' | 'vibrato' | 'move' | 'lengthen'>>): TakeNotes {
  const base = notes ?? NONE;
  const old = editOf(note, base);
  const next: NoteEdit = { ...(old ?? untouched(note)), ...patch, start: note.start, end: note.end };
  next.drift = stepOf(next.drift);
  next.vibrato = stepOf(next.vibrato);
  // No shorter than the shortest a note is heard.
  const lengthen = Math.max(next.lengthen ?? 0, SHORTEST_HEARD - (note.end - note.start));
  const move = ms(next.move ?? 0);
  delete next.move;
  delete next.lengthen;
  if (move !== 0) next.move = move;
  if (ms(lengthen) !== 0) next.lengthen = ms(lengthen);
  const others = base.edits.filter((e) => e !== old);
  return tidy({ ...base, edits: isUntouched(next) ? others : [...others, next] });
}

/** The take's notes with `note`'s edit taken off: pulled to pitch as the rest of the track is. */
export function withoutNoteEdit(notes: TakeNotes | undefined, note: Pick<SungNote, 'start' | 'end'>): TakeNotes {
  const base = notes ?? NONE;
  const old = editOf(note, base);
  return { ...base, edits: base.edits.filter((e) => e !== old) };
}

/**
 * Where to split a note in two: the frame its pitch moves most from one to the next (smoothed, so not
 * a wobble), which is usually where one sung syllable meets the next; its middle when nothing moves.
 * Null when it's too short to split (a frame each side at least).
 */
export function splitPoint(pitch: Float32Array, note: Pick<SungNote, 'from' | 'to'>, frameSeconds: number): number | null {
  if (note.to - note.from < 2) return null;
  const smooth = smoothed(pitch, note.from, note.to);
  let best = Math.round((note.from + note.to) / 2);
  let most = 0.25;
  // Not right at either end, where the smoothing runs out of frames to smooth with.
  for (let j = note.from + 2; j < note.to - 1; j++) {
    const move = Math.abs(smooth[j - note.from] - smooth[j - note.from - 1]);
    if (move > most) {
      most = move;
      best = j;
    }
  }
  return best * frameSeconds;
}

/** The take's notes with a note split at `at` (seconds): an edit across it becomes two, each keeping its changes. */
export function withSplit(notes: TakeNotes | undefined, at: number): TakeNotes {
  const base = notes ?? NONE;
  if (base.splits.some((s) => Math.abs(s - at) < 1e-6)) return base;
  const edits = base.edits.flatMap((e) => (e.start < at && at < e.end ? [{ ...e, end: at }, { ...e, start: at }] : [e]));
  return tidy({ edits, splits: [...base.splits, at] });
}

/** Whether `note` starts at a split made by hand, so it can be joined to the note before it. */
export function splitBefore(notes: TakeNotes | undefined, note: Pick<SungNote, 'start'>, frameSeconds: number): number | null {
  return notes?.splits.find((s) => Math.abs(s - note.start) < frameSeconds / 2) ?? null;
}

/**
 * The take's notes with the split at `at` taken out, joining the notes either side. Their edits go
 * too: they were made to two notes, and the one note now found there starts as pitch correction has it.
 */
export function withoutSplit(notes: TakeNotes | undefined, at: number): TakeNotes {
  const base = notes ?? NONE;
  const edits = base.edits.filter((e) => Math.abs(e.end - at) > 1e-6 && Math.abs(e.start - at) > 1e-6);
  return { edits, splits: base.splits.filter((s) => s !== at) };
}

/** The next note up (`dir` 1) or down (-1) that's one of `pitchClasses` (0 is C), from `midi`. */
export function stepNote(midi: number, dir: 1 | -1, pitchClasses: readonly number[]): number {
  let m = Math.round(midi) + dir;
  for (let k = 0; k < 12 && !pitchClasses.includes(((m % 12) + 12) % 12); k++) m += dir;
  return m;
}

/** What dragging a note on the Notes editor's rows does: `dragNote`. */
export interface NoteDrag {
  note: Pick<SungNote, 'start' | 'end'>;
  /** The note it's tuned to now, and how far it's moved in time (seconds, later is positive). */
  target: number;
  move: number;
  /** How far the finger has gone: across and down, in points. */
  dx: number;
  dy: number;
  /** Points to a second across, and to a row (a semitone) down. */
  pps: number;
  rowH: number;
  pitchClasses: readonly number[];
  /** The lowest and highest row drawn, which a note is kept between while it's dragged. */
  range: readonly [number, number];
  duration: number;
}

/** The step a dragged note's start is moved in (10 ms), so a drag lands on the same values the Starts buttons do. */
const DRAG_STEP = 0.01;

/**
 * Where a note dragged by a finger ends up: the note it's tuned to (a row for each `rowH` down, the one in
 * the key nearest to it on the side dragged, as Lower and Higher keep to it) and how far it starts later
 * or earlier (a hundredth of a second at a time, kept inside the take). Dragging up is higher.
 */
export function dragNote(a: NoteDrag): { to: number; move: number } {
  const [low, high] = a.range;
  const rows = Math.round(-a.dy / a.rowH);
  let to = a.target;
  if (rows !== 0) {
    const wanted = Math.min(high, Math.max(low, a.target + rows));
    const dir = rows > 0 ? 1 : -1;
    to = wanted;
    for (let d = 0; d <= 6 && a.pitchClasses.length > 0; d++) {
      const hit = [d * dir, -d * dir].map((s) => wanted + s).find((m) => m >= low && m <= high && a.pitchClasses.includes(((m % 12) + 12) % 12));
      if (hit !== undefined) {
        to = hit;
        break;
      }
    }
  }
  const earliest = Math.min(-a.note.start, a.move);
  const latest = Math.max(a.duration - a.note.start - SHORTEST_HEARD, a.move);
  const move = ms(Math.min(latest, Math.max(earliest, Math.round((a.move + a.dx / a.pps) / DRAG_STEP) * DRAG_STEP)));
  return { to, move };
}

/**
 * How far to move each frame (semitones, up is positive): `auto`, what pitch correction does, with
 * each edit's frames worked out from the edit instead. Over an edit, a frame lands at the edit's note,
 * plus its drift (its pitch around the note's middle, smoothed) cut by Drift, plus its vibrato (what
 * the smoothing took out) scaled by Vibrato. Frames where nothing's sung aren't moved.
 */
export function applyNoteEdits(pitch: Float32Array, auto: Float32Array, notes: TakeNotes | undefined, snap: (midi: number) => number, frameSeconds: number): Float32Array {
  const out = Float32Array.from(auto);
  for (const e of notes?.edits ?? []) {
    const from = Math.max(0, frameOf(e.start, frameSeconds));
    const to = Math.min(pitch.length, frameOf(e.end, frameSeconds));
    // Each sung stretch in the edit on its own, so a gap's NaN doesn't reach the smoothing.
    const sung: number[] = [];
    for (let j = from; j < to; j++) if (!Number.isNaN(pitch[j])) sung.push(pitch[j]);
    if (sung.length === 0) continue;
    const centre = median(sung);
    const target = noteTarget(centre, e, snap);
    const keepDrift = 1 - stepOf(e.drift) / NOTE_TOP_STEP;
    const vibrato = VIBRATO_SCALE[stepOf(e.vibrato)];
    for (let a = from; a < to; ) {
      if (Number.isNaN(pitch[a])) {
        a++;
        continue;
      }
      let b = a;
      while (b < to && !Number.isNaN(pitch[b])) b++;
      const slow = smoothed(pitch, a, b);
      for (let j = a; j < b; j++) {
        const drift = slow[j - a] - centre;
        const wobble = pitch[j] - slow[j - a];
        out[j] = target + drift * keepDrift + wobble * vibrato - pitch[j];
      }
      a = b;
    }
  }
  return out;
}

/** A map from times in a take to times in its tuned copy: `from` (increasing) to `to` (never decreasing), straight between. */
export interface TimeMap {
  from: number[];
  to: number[];
}

/**
 * Where each of `notes` (in order) is heard in the tuned copy, once the ones edited to be moved or
 * made longer or shorter are, and the map from the take to the copy that puts them there; null when
 * nothing's moved (every note where it was). The copy is as long as the take. Between notes, the take
 * is stretched or squeezed to fill. A note that runs into one moved or lengthened next to it is cut
 * short on that side, and a note pushed past the end of the take is cut at it.
 */
export function placeNotes(notes: readonly SungNote[], takeNotes: TakeNotes | undefined, duration: number): { map: TimeMap | null; placed: { start: number; end: number }[] } {
  const from: number[] = [0];
  const to: number[] = [0];
  const fixed: boolean[] = [false];
  let any = false;
  for (const n of notes) {
    const e = editOf(n, takeNotes);
    const move = e?.move ?? 0;
    const lengthen = e?.lengthen ?? 0;
    const timed = move !== 0 || lengthen !== 0;
    any ||= timed;
    const start = n.start + move;
    from.push(Math.min(n.start, duration), Math.min(n.end, duration));
    to.push(start, start + Math.max(SHORTEST_HEARD, n.end - n.start + lengthen));
    fixed.push(timed, timed);
  }
  from.push(duration);
  to.push(duration);
  fixed.push(false);
  if (!any) return { map: null, placed: notes.map((n) => ({ start: n.start, end: n.end })) };
  for (let k = 0; k < to.length; k++) to[k] = Math.min(duration, Math.max(0, to[k]));
  // A note moved earlier than the end of the one before cuts that one short, back to front so it carries on past more than one.
  for (let k = to.length - 2; k >= 0; k--) if (!fixed[k] && to[k] > to[k + 1]) to[k] = to[k + 1];
  // Anything still out of order (a note moved or made longer into the next) is pushed later.
  for (let k = 1; k < to.length; k++) if (to[k] < to[k - 1]) to[k] = to[k - 1];
  return { map: { from, to }, placed: notes.map((_, i) => ({ start: to[1 + 2 * i], end: to[2 + 2 * i] })) };
}

/**
 * Where a moment of the tuned copy is taken from in the take: the map read backwards. A stretch of
 * the copy made from no time in the take (a note pushed later than a note it was sung right after)
 * holds the moment the take leaves off at. As a function that keeps its place, for reading moment
 * after moment in order, as tuning does (it starts over when asked about an earlier one).
 */
export function takeTimeReader(map: TimeMap): (t: number) => number {
  const { from, to } = map;
  const last = to.length - 2;
  let k = 0;
  return (t) => {
    if (t <= to[0]) return from[0];
    if (t < to[k]) k = 0;
    while (k < last && t >= to[k + 1]) k++;
    const span = to[k + 1] - to[k];
    return span > 0 ? from[k] + ((Math.min(t, to[k + 1]) - to[k]) * (from[k + 1] - from[k])) / span : from[k + 1];
  };
}

/** How far a note was sung from the note nearest it, in cents, and that note. */
export function centsOff(centre: number): { cents: number; nearest: number } {
  const nearest = Math.round(centre);
  return { cents: Math.round((centre - nearest) * 100), nearest };
}

/** What's said under a picked note: where it was moved from, or how far off it was sung. `name` spells a MIDI note ("F#4"). */
export function noteAbout(centre: number, edit: NoteEdit | null, snap: (midi: number) => number, name: (midi: number) => string): string {
  const tuned = snap(centre);
  if (edit?.to != null && edit.to !== tuned) return `Moved ${edit.to > tuned ? 'up' : 'down'} from ${name(tuned)}.`;
  const { cents, nearest } = centsOff(centre);
  if (Math.abs(cents) < IN_TUNE) return `Sung in tune on ${name(nearest)}.`;
  return `Sung ${Math.abs(cents)} cents ${cents < 0 ? 'flat' : 'sharp'} of ${name(nearest)}.`;
}

/** The takes a track's clips play, whose notes can be changed, in the order they're first heard. */
export function notesTakes(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips'>): Take[] {
  const ids = [...new Set([...track.clips].sort((a, b) => a.start - b.start).map((c) => c.takeId))];
  return ids.flatMap((id) => song.takes.filter((t) => t.id === id && isPlayed(t)));
}

/**
 * Where a stretch of a take (`from` to `to` seconds into it) is first heard in the song: through the
 * first of the track's clips that plays any of it, from where that clip starts playing it. Null when
 * no clip does.
 */
export function songTimeOf(track: Pick<Track, 'clips'>, takeId: string, from: number, to: number = from): number | null {
  const clip = track.clips.find((c) => c.takeId === takeId && (to > from ? from < c.offset + c.length && to > c.offset : from >= c.offset && from < c.offset + c.length));
  return clip ? clip.start + Math.max(from, clip.offset) - clip.offset : null;
}

// ==== Hearing a note ====

/** How much of the song a note's loop plays on each side of it, in seconds: the choices offered, the first ("Just the note") when a song has none. */
export const NOTE_LOOP_SIDES = [0, 0.5, 1, 2] as const;
/** The shortest a note's loop goes round, so a very short note isn't a buzz: it's widened evenly to this. */
export const NOTE_LOOP_SHORTEST = 0.3;

/** How much a song's note loops play on each side of the note (`Song.noteLoop`). */
export function noteLoopSide(song: Pick<Song, 'noteLoop'>): number {
  return (NOTE_LOOP_SIDES as readonly number[]).includes(song.noteLoop ?? 0) ? (song.noteLoop ?? 0) : 0;
}

/**
 * The stretch of the song a note's loop goes round: the note heard from `start` to `end` in the song,
 * with `side` seconds either side, widened to `NOTE_LOOP_SHORTEST`, and never before the song's start.
 */
export function noteLoop(start: number, end: number, side: number): Loop {
  const grow = Math.max(0, (NOTE_LOOP_SHORTEST - (end - start)) / 2);
  const from = start - side - grow;
  const to = end + side + grow;
  return from < 0 ? { start: 0, end: to - from } : { start: from, end: to };
}

/** A plain tone at `midi`, to hear the pitch a note is tuned to (ear training's synth plays it). */
export function noteTone(midi: number): Sound {
  return { tones: [{ midi, at: 0, length: 1.2, level: 0.9 }], duration: 1.8 };
}

/** Which take a moment in the song plays on the track, and where in it; null where no clip plays. */
export function takeTimeAt(track: Pick<Track, 'clips'>, songTime: number): { takeId: string; at: number } | null {
  const clip = [...track.clips].reverse().find((c) => songTime >= c.start && songTime < c.start + c.length);
  return clip ? { takeId: clip.takeId, at: clip.offset + songTime - clip.start } : null;
}

/** A track's pitch correction with one take's changed notes replaced by `next`; a take with nothing changed left goes from the list. */
export function withTakeNotes(tune: TrackTune, takeId: string, next: TakeNotes): TrackTune {
  const { notes: old, ...rest } = tune;
  const notes = { ...old };
  if (next.edits.length > 0 || next.splits.length > 0) notes[takeId] = next;
  else delete notes[takeId];
  return Object.keys(notes).length > 0 ? { ...rest, notes } : rest;
}

/** What a take's notes add to its tuned copy's key (`tuneKey`): nothing when no note's been changed, so a copy made before still counts. */
export function notesKeyPart(notes: TakeNotes | undefined): string {
  if (!notes || notes.edits.length === 0) return '';
  return `;n${notes.edits.map((e) => `${ms(e.start)}-${ms(e.end)}:${e.to ?? ''}:${stepOf(e.drift)}:${stepOf(e.vibrato)}${e.move || e.lengthen ? `:${ms(e.move ?? 0)}:${ms(e.lengthen ?? 0)}` : ''}`).join(',')}`;
}

// ==== Reading a song file ====

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** A track's hand-changed notes as read from a song file: only well-formed edits and splits; null when none. */
export function parseTakeNotes(raw: unknown): Record<string, TakeNotes> | null {
  if (!raw || typeof raw !== 'object') return null;
  const out: Record<string, TakeNotes> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const r = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
    const edits: NoteEdit[] = [];
    for (const x of Array.isArray(r.edits) ? r.edits : []) {
      const e = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
      const start = num(e.start);
      const end = num(e.end);
      if (start === null || end === null || end <= start || start < 0) continue;
      const to = num(e.to);
      const move = num(e.move);
      const lengthen = num(e.lengthen);
      edits.push({
        start,
        end,
        to: to === null ? null : Math.round(to),
        drift: stepOf(num(e.drift) ?? 0),
        vibrato: stepOf(num(e.vibrato) ?? VIBRATO_AS_SUNG),
        ...(move ? { move } : {}),
        ...(lengthen ? { lengthen: Math.max(lengthen, SHORTEST_HEARD - (end - start)) } : {}),
      });
    }
    const splits = (Array.isArray(r.splits) ? r.splits : []).map(num).filter((s): s is number => s !== null && s > 0);
    if (edits.length > 0 || splits.length > 0) out[id] = tidy({ edits, splits });
  }
  return Object.keys(out).length > 0 ? out : null;
}
