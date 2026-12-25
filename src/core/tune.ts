import { keyMode, keySpelling, keyTonic, transposeChord } from './chords';
import { cleanedSource } from './clean';
import { hash } from './drums';
import { applyNoteEdits, findNotes, notesKeyPart, parseTakeNotes, placeNotes, takeTimeReader } from './notes';
import { isPlayed } from './stretchedTakes';
import { LONGEST_HELD, clipTooLong, clipTooLongText, madeCopyFile, parseMadeCopies, partReads, partsKeyPart, playedParts, type PartRead } from './takeParts';
import { detectPitch } from './tuner';
import type { MadeCopy, Song, TakeNotes, Take, TakePart, Track, TrackTune, TuneScale, TuneSettings } from './types';

/**
 * Pitch correction: each sung note pulled toward the nearest note of a scale, for a whole track (made
 * again in the background whenever its settings or its recordings change, src/state/useTune.ts) or as
 * a tuned version of one take (src/state/tune.ts).
 *
 * The pitch is followed frame by frame with YIN (`detectPitch`, the tuner's), each frame's correction
 * is how far it is from its note, smoothed by Speed and scaled by Amount (`corrections`), and the
 * recording is moved by that much with PSOLA (`shiftPitch`): two-period slices of the waveform, one
 * per cycle of the voice, laid down closer together to go up or further apart to go down. The voice
 * keeps its own tone (only the spacing changes, not what's in each slice) and its timing (each slice
 * is taken from the moment it's laid at).
 *
 * The engine only reads the take's samples and writes the tuned file; everything here is tested.
 */

// ==== Scales ====

export const TUNE_SCALES: readonly TuneScale[] = [
  'major',
  'minor',
  'majorPentatonic',
  'minorPentatonic',
  'blues',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'locrian',
  'chromatic',
];

export const TUNE_SCALE_LABEL: Record<TuneScale, string> = {
  major: 'Major',
  minor: 'Minor',
  majorPentatonic: 'Major pentatonic',
  minorPentatonic: 'Minor pentatonic',
  blues: 'Blues',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  locrian: 'Locrian',
  chromatic: 'All twelve',
};

/** Each scale's notes, in semitones above its first. */
const SCALE_STEPS: Record<TuneScale, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  majorPentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

/** How far each scale's first note is above the major key whose notes it shares, so its notes are spelled the way that key writes them. */
const ABOVE_MAJOR: Record<TuneScale, number> = {
  major: 0,
  majorPentatonic: 0,
  dorian: 2,
  phrygian: 4,
  lydian: 5,
  mixolydian: 7,
  minor: 9,
  minorPentatonic: 9,
  blues: 9,
  locrian: 11,
  chromatic: 0,
};

/** The twelve keys the picker offers, by their note from C. */
export const TUNE_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const pc = (n: number) => ((Math.round(n) % 12) + 12) % 12;

/** The scale's notes as pitch classes (0 is C), from its first. */
export function scaleNotes(tonic: number, scale: TuneScale): number[] {
  return SCALE_STEPS[scale].map((s) => pc(tonic + s));
}

/** The scale's notes by name, spelled with sharps or flats the way its key is: "G, A, B, C, D, E, F#". */
export function scaleNoteNames(tonic: number, scale: TuneScale): string[] {
  if (scale === 'chromatic') return [...TUNE_KEYS];
  const spelling = keySpelling(TUNE_KEYS[pc(tonic - ABOVE_MAJOR[scale])]);
  return scaleNotes(tonic, scale).map((n) => transposeChord('C', n, spelling));
}

/** "G major", "E minor pentatonic", "A blues", "D Dorian". */
export function scaleName(tonic: number, scale: TuneScale): string {
  const label = TUNE_SCALE_LABEL[scale];
  // The modes are named after places, so they keep their capital.
  const lower = ['major', 'minor', 'majorPentatonic', 'minorPentatonic', 'blues'].includes(scale);
  const first = scaleNoteNames(tonic, scale)[0];
  return `${first} ${lower ? label.toLowerCase() : label}`;
}

/** A note by name and octave, spelled the way the key writes it: "F#4" in G major, "Gb4" in Db major. */
export function noteName(midi: number, tonic: number, scale: TuneScale): string {
  const m = Math.round(midi);
  const spelling = keySpelling(TUNE_KEYS[pc(tonic - ABOVE_MAJOR[scale])]);
  return `${transposeChord('C', pc(m), spelling)}${Math.floor(m / 12) - 1}`;
}

/** What the picked notes do, for under the picker. */
export function notesHint(s: Pick<TuneSettings, 'tonic' | 'scale'>): string {
  if (s.scale === 'chromatic') return 'Pulls each note to the nearest of all twelve notes, for a song that leaves its key.';
  return `Pulls each note to the nearest of ${scaleName(s.tonic, s.scale)}: ${scaleNoteNames(s.tonic, s.scale).join(', ')}.`;
}

// ==== Strength ====

export const STRENGTH_LABELS = ['Natural', 'Light', 'Medium', 'Strong', 'Robot'];
export const SPEED_LABELS = ['Slow', 'Easy', 'Medium', 'Quick', 'Instant'];
export const AMOUNT_LABELS = ['20%', '40%', '60%', '80%', '100%'];
/** The highest step of Strength, Speed and Amount (each has five). */
export const TOP_STEP = 4;

/** The Speed and Amount each Strength stands for. */
const STRENGTH_IS: readonly { speed: number; amount: number }[] = [
  { speed: 0, amount: 3 },
  { speed: 1, amount: 3 },
  { speed: 2, amount: 4 },
  { speed: 3, amount: 4 },
  { speed: 4, amount: 4 },
];

/** How long a note takes to be pulled most of the way to pitch at each Speed, in seconds; Instant is at once. */
const RETUNE_SECONDS = [0.25, 0.12, 0.06, 0.025, 0];

const step = (v: number) => Math.min(TOP_STEP, Math.max(0, Math.round(v)));

/** Settings with Strength set, and the Speed and Amount it stands for with it. */
export function withStrength<T extends TuneSettings>(s: T, strength: number): T {
  const at = step(strength);
  return { ...s, strength: at, ...STRENGTH_IS[at] };
}

/**
 * Switched between Simple and Detailed. To Detailed, Speed and Amount are already what the Strength
 * stood for, so nothing heard changes; back to Simple, the nearest Strength is picked, with its Speed
 * and Amount.
 */
export function withDetailed<T extends TuneSettings>(s: T, detailed: boolean): T {
  if (detailed) return { ...s, detailed: true };
  let nearest = 0;
  let distance = Infinity;
  STRENGTH_IS.forEach((x, i) => {
    const d = Math.abs(x.speed - s.speed) + Math.abs(x.amount - s.amount);
    if (d < distance) {
      distance = d;
      nearest = i;
    }
  });
  return withStrength({ ...s, detailed: false }, nearest);
}

/** What the strength hint says, in each mode. */
export function strengthHint(detailed: boolean): string {
  return detailed
    ? 'Speed is how quickly a note is pulled to pitch: slow keeps slides and vibrato. Amount is how far: all the way lands right on the note.'
    : 'Natural leaves slides and vibrato alone and only steadies long notes. Robot snaps every note to pitch at once.';
}

/** The scale a song's key names: its mode when written with one ("D dorian", "G mixolydian"), else major or minor. */
export function songKeyScale(songKey: string): TuneScale {
  const mode = keyMode(songKey);
  return mode === 'ionian' ? 'major' : mode === 'aeolian' ? 'minor' : (mode as TuneScale);
}

/** Where a track or a tuned version starts: the song's key and scale, or all twelve notes without one, at Medium. */
export function tuneStart(songKey: string): TuneSettings {
  const tonic = keyTonic(songKey);
  const base: TuneSettings = { tonic: tonic ?? 0, scale: tonic === null ? 'chromatic' : songKeyScale(songKey), detailed: false, strength: 2, speed: 0, amount: 0 };
  return withStrength(base, 2);
}

/** A track's pitch correction, or where it would start (off) when it has none yet. */
export function tuneOf(track: Pick<Track, 'tune'>, songKey: string): TrackTune {
  return track.tune ?? { ...tuneStart(songKey), on: false };
}

/** Whether a track can have pitch correction: not a Drums or note track, which have no voice, nor a reference, which is someone else's recording. */
export function canTune(track: Pick<Track, 'drums' | 'notes' | 'reference' | 'isGroup'>): boolean {
  // A group plays no recordings of its own (src/core/groups.ts).
  return !track.drums && !track.notes && !track.reference && !track.isGroup;
}

// ==== Following the pitch ====

/** The rate the pitch is followed at: enough for a voice's notes, and a quarter of the work of the file's own. */
export const TUNE_ANALYSIS_RATE = 11025;
/** Samples looked at for each frame's pitch (46 ms at the analysis rate: two periods of the lowest note). */
export const TUNE_WINDOW = 512;
/** Samples between frames (20 ms). */
export const TUNE_HOP = 220;
/** The longest take, or clip of a longer one, that can be tuned, in seconds. */
export const MAX_TUNE_SECONDS = LONGEST_HELD;

/** Frames of the same note shorter than this (60 ms) are taken as a glitch, not a note. */
const SHORTEST_NOTE = 3;
/** Gaps in a note this short or shorter (40 ms) are bridged: a consonant or a crackle, not the end of the note. */
const LONGEST_GAP = 2;

const midiOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);
const hzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/**
 * The pitch of each frame, `TUNE_HOP` samples apart from the first sample, as a MIDI note with its
 * fraction (60.3 is a little sharp of middle C), or NaN where nothing is sung. Yields how far along it is.
 */
export function* trackPitch(samples: Float32Array, rate = TUNE_ANALYSIS_RATE): Generator<number, Float32Array> {
  const frames = Math.ceil(samples.length / TUNE_HOP);
  const raw = new Float32Array(frames);
  for (let j = 0; j < frames; j++) {
    const centre = j * TUNE_HOP;
    const window = samples.subarray(Math.max(0, centre - TUNE_WINDOW / 2), Math.min(samples.length, centre + TUNE_WINDOW / 2));
    const p = detectPitch(window, rate);
    raw[j] = p ? midiOf(p.frequency) : NaN;
    if (j % 50 === 49) yield j / frames;
  }
  return cleanPitch(raw);
}

/** Frames each side of a frame that say what note is being sung around it (60 ms). */
const AROUND = 3;
/** How far from the note around it, in semitones, a frame has to be to be taken as a slip rather than sung. */
const SLIP = 3;
/** The longest run of frames, away from the note around them and not an octave out, taken as a slip (40 ms). */
const LONGEST_SLIP = 2;

/**
 * A frame-by-frame pitch tidied: a frame an octave or two out from the note sung around it is put back
 * in that octave, a frame or two a long way off it in some other way is dropped, a frame out from both
 * neighbors is put back between them, notes too short to be notes are dropped, and short gaps inside a
 * note are bridged.
 */
export function cleanPitch(raw: Float32Array): Float32Array {
  const n = raw.length;
  const folded = foldSlips(raw);
  const out = Float32Array.from(folded);
  // The middle of each three, where all three are sung: one frame jumping is YIN's slip.
  for (let j = 1; j < n - 1; j++) {
    const a = folded[j - 1];
    const b = folded[j];
    const c = folded[j + 1];
    if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c)) continue;
    out[j] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
  }
  // Bridge short gaps between sung frames.
  for (let j = 0; j < n; j++) {
    if (!Number.isNaN(out[j])) continue;
    let end = j;
    while (end < n && Number.isNaN(out[end])) end++;
    const gap = end - j;
    if (j > 0 && end < n && gap <= LONGEST_GAP) {
      const from = out[j - 1];
      const to = out[end];
      for (let k = 0; k < gap; k++) out[j + k] = from + ((to - from) * (k + 1)) / (gap + 1);
    }
    j = end;
  }
  // Drop what's too short to be a note.
  for (let j = 0; j < n; j++) {
    if (Number.isNaN(out[j])) continue;
    let end = j;
    while (end < n && !Number.isNaN(out[end])) end++;
    if (end - j < SHORTEST_NOTE) out.fill(NaN, j, end);
    j = end;
  }
  return out;
}

/**
 * YIN's slips, which a voice through a phone's microphone (breathy, its lowest harmonic weak) makes now
 * and then: read against the middle of the frames around each one (`AROUND` each side, so a note as
 * short as 80 ms is its own), a frame an octave or two out is moved back by those octaves, which tuning
 * would have treated the same (it's the same note name) but drew across the rows, and a run of up to
 * `LONGEST_SLIP` frames more than `SLIP` semitones off in some other way is dropped, since tuning would
 * pull it to the wrong note and be heard as a blip. A leap sung and held is the note around itself, so
 * it stays.
 */
function foldSlips(raw: Float32Array): Float32Array {
  const n = raw.length;
  const out = Float32Array.from(raw);
  const around: number[] = [];
  const away = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
    if (Number.isNaN(raw[j])) continue;
    around.length = 0;
    for (let k = Math.max(0, j - AROUND); k <= Math.min(n - 1, j + AROUND); k++) if (!Number.isNaN(raw[k])) around.push(raw[k]);
    if (around.length < AROUND + 1) continue;
    around.sort((a, b) => a - b);
    const middle = around[around.length >> 1];
    const off = raw[j] - middle;
    const octaves = Math.round(off / 12);
    if (octaves !== 0 && Math.abs(off - 12 * octaves) < 1) out[j] = raw[j] - 12 * octaves;
    else if (Math.abs(off) > SLIP) away[j] = 1;
  }
  for (let j = 0; j < n; j++) {
    if (!away[j]) continue;
    let end = j;
    while (end < n && away[end]) end++;
    if (end - j <= LONGEST_SLIP) out.fill(NaN, j, end);
    j = end;
  }
  return out;
}

// ==== How far to move each frame ====

/** How much nearer a new note has to be before the pitch is pulled to it rather than the one it was going to: so a note sung between two doesn't flip back and forth. */
const HOLD = 0.25;

/**
 * The note in `notes` (pitch classes) nearest `midi`. `held` is the note the frame before was pulled
 * to, kept unless another is nearer by more than a quarter of a semitone.
 */
export function nearestNote(midi: number, notes: readonly number[], held: number | null): number {
  let best = Math.round(midi);
  let distance = Infinity;
  for (let k = -6; k <= 6; k++) {
    const candidate = Math.round(midi) + k;
    if (!notes.includes(pc(candidate))) continue;
    const d = Math.abs(candidate - midi);
    if (d < distance) {
      distance = d;
      best = candidate;
    }
  }
  if (held !== null && notes.includes(pc(held)) && Math.abs(held - midi) <= distance + HOLD) return held;
  return best;
}

/**
 * How far to move each frame, in semitones (up is positive): toward its note, by a share that grows
 * at the rate Speed sets (so slow lets slides and vibrato through, and steadies only what's held), and
 * only as far as Amount says. Nothing where nothing is sung, and each note starts again from nothing.
 */
export function corrections(pitch: Float32Array, s: TuneSettings, frameSeconds = TUNE_HOP / TUNE_ANALYSIS_RATE): Float32Array {
  const notes = scaleNotes(s.tonic, s.scale);
  const time = RETUNE_SECONDS[step(s.speed)];
  const follow = time > 0 ? 1 - Math.exp(-frameSeconds / time) : 1;
  const share = (step(s.amount) + 1) / (TOP_STEP + 1);
  const out = new Float32Array(pitch.length);
  let held: number | null = null;
  let pull = 0;
  for (let j = 0; j < pitch.length; j++) {
    const m = pitch[j];
    if (Number.isNaN(m)) {
      held = null;
      pull = 0;
      continue;
    }
    held = nearestNote(m, notes, held);
    pull += (held - m - pull) * follow;
    out[j] = pull * share;
  }
  return out;
}

/** The note pitch correction pulls a note's middle to, given its settings: what a note changed by hand starts from (src/core/notes.ts). */
export function snapOf(s: Pick<TuneSettings, 'tonic' | 'scale'>): (midi: number) => number {
  const notes = scaleNotes(s.tonic, s.scale);
  return (midi) => nearestNote(midi, notes, null);
}

/** How far to move each frame: pitch correction's `corrections`, with the notes changed by hand worked out from their edits (`applyNoteEdits`). */
export function noteCorrections(pitch: Float32Array, s: TuneSettings, notes: TakeNotes | undefined, frameSeconds = TUNE_HOP / TUNE_ANALYSIS_RATE): Float32Array {
  return applyNoteEdits(pitch, corrections(pitch, s, frameSeconds), notes, snapOf(s), frameSeconds);
}

// ==== Moving the pitch ====

/** The slice spacing where nothing is sung (10 ms): there's no cycle to follow, and nothing moves there. */
const UNSUNG_PERIOD = 0.01;

/** Hann windows by half-length, made once each. */
const windows = new Map<number, Float32Array>();
function windowOf(half: number): Float32Array {
  let w = windows.get(half);
  if (!w) {
    w = new Float32Array(2 * half + 1);
    for (let k = -half; k <= half; k++) w[k + half] = 0.5 + 0.5 * Math.cos((Math.PI * k) / half);
    if (windows.size > 4000) windows.clear();
    windows.set(half, w);
  }
  return w;
}

/**
 * `samples` (at `rate`) with each moment moved by `shift` semitones, given the sung `pitch` (MIDI, NaN
 * where nothing is sung), both a frame each `frameSeconds` from the start. As long as the input.
 * Where nothing moves, it's the input exactly. `takeFrom` says which sample of the input each sample
 * of the output is made from, when notes have been moved in time (`placeNotes`); each slice is then
 * taken from the cycle nearest that moment instead of the one at the same moment.
 */
export function* shiftPitch(samples: Float32Array, rate: number, pitch: Float32Array, shift: Float32Array, frameSeconds: number, takeFrom?: (sample: number) => number): Generator<number, Float32Array> {
  const n = samples.length;
  const frames = pitch.length;
  const frameAt = (t: number) => Math.min(frames - 1, Math.max(0, Math.round(t / rate / frameSeconds)));
  const periodAt = (t: number) => {
    const m = frames > 0 ? pitch[frameAt(t)] : NaN;
    return Number.isNaN(m) ? UNSUNG_PERIOD * rate : rate / hzOf(m);
  };
  const ratioAt = (t: number) => {
    if (frames === 0) return 1;
    const f = Math.min(frames - 1, Math.max(0, t / rate / frameSeconds));
    const j = Math.floor(f);
    const k = Math.min(frames - 1, j + 1);
    return 2 ** ((shift[j] + (shift[k] - shift[j]) * (f - j)) / 12);
  };

  // Where each cycle of the voice starts in the recording, one period after the last.
  const marks: number[] = [];
  const periods: number[] = [];
  for (let t = 0; t < n; ) {
    const p = periodAt(t);
    marks.push(t);
    periods.push(p);
    t += p;
  }

  const out = new Float32Array(n);
  const weight = new Float32Array(n);
  let i = 0;
  let next = rate;
  for (let at = 0; at < n; ) {
    // The cycle nearest where this slice is laid down, so the timing stays as sung, or nearest where it's taken from.
    const src = takeFrom ? takeFrom(at) : at;
    while (i + 1 < marks.length && Math.abs(marks[i + 1] - src) <= Math.abs(marks[i] - src)) i++;
    const period = periods[i];
    const spacing = period / ratioAt(src);
    // Two periods wide, or wider where slices are laid further apart than that, so they always overlap.
    const half = Math.max(1, Math.round(Math.max(period, spacing)));
    const w = windowOf(half);
    const from = Math.round(marks[i]);
    const to = Math.round(at);
    const lo = Math.max(-half, -to, -from);
    const hi = Math.min(half, n - 1 - to, n - 1 - from);
    for (let k = lo; k <= hi; k++) {
      const g = w[k + half];
      out[to + k] += samples[from + k] * g;
      weight[to + k] += g;
    }
    at += spacing;
    if (at >= next) {
      next += rate;
      yield at / n;
    }
  }
  for (let x = 0; x < n; x++) {
    // Not clipped: the file is written as float, and a sample past full scale is the take's own level,
    // turned down later by the clip's volume or the master, rather than squared off here.
    out[x] = weight[x] > 1e-3 ? out[x] / weight[x] : samples[x];
  }
  return out;
}

/** Runs `work`, reporting its progress as `from`..`to` of the whole. */
export function* part<T>(work: Generator<number, T>, from: number, to: number): Generator<number, T> {
  for (;;) {
    const s = work.next();
    if (s.done) return s.value;
    yield from + (to - from) * s.value;
  }
}

/**
 * A take tuned: its pitch, already followed in the recording read at `lowRate` (`trackPitch`), moved in
 * each of `full`'s channels (at `rate`), with any notes changed by hand (`noteCorrections`). Every channel is moved the same way at the same moments, since where
 * `shiftPitch` lays each slice depends only on the pitch, so a stereo recording keeps its left and
 * right. Yields how far along it is. With `within`, `full` is one part of a take that long
 * (src/core/takeParts.ts), starting on one of the frames of `pitch`, which is the whole take's.
 */
export function* tuneWithPitch(pitch: Float32Array, lowRate: number, full: readonly Float32Array[], rate: number, s: TuneSettings, notes?: TakeNotes, within?: { from: number; duration: number }): Generator<number, Float32Array[]> {
  const frameSeconds = TUNE_HOP / lowRate;
  const shift = noteCorrections(pitch, s, notes, frameSeconds);
  const duration = within?.duration ?? (full[0]?.length ?? 0) / rate;
  const first = Math.round((within?.from ?? 0) / frameSeconds);
  const from = first * frameSeconds;
  const { map } = notes?.edits.some((e) => e.move || e.lengthen) ? placeNotes(findNotes(pitch, frameSeconds, notes.splits), notes, duration) : { map: null };
  const share = 1 / Math.max(1, full.length);
  const out: Float32Array[] = [];
  for (const [i, channel] of full.entries()) {
    const read = map ? takeTimeReader(map) : null;
    const takeFrom = read ? (sample: number) => (read(sample / rate + from) - from) * rate : undefined;
    out.push(yield* part(shiftPitch(channel, rate, pitch.subarray(first), shift.subarray(first), frameSeconds, takeFrom), share * i, share * (i + 1)));
  }
  return out;
}

// ==== A tuned track ====

/** Raised when what `tuneWithPitch` makes changes, so every tuned file is made again. */
const TUNE_VERSION = 2;

/**
 * What a tuned copy is made from, as a file name: the same recording pulled to the same notes the same
 * way, with the same notes changed by hand, makes the same key. A key and its relative minor have the
 * same notes, so they share a file. `parts` are the parts of a long take it holds.
 */
export function tuneKey(take: Pick<Take, 'file'>, s: TuneSettings, notes?: TakeNotes, parts: readonly TakePart[] | null = null): string {
  const text = `v${TUNE_VERSION};${take.file};${[...scaleNotes(s.tonic, s.scale)].sort((a, b) => a - b).join('.')};${step(s.speed)};${step(s.amount)}${notesKeyPart(notes)}${partsKeyPart(parts)}`;
  return hash(text, 0x811c9dc5) + hash(text, 0x01000193);
}

/** Where a tuned copy made from `key` goes in the song's folder. */
export function tunedFile(key: string, ext: string, parts: readonly TakePart[] | null = null): string {
  return madeCopyFile('tuned', key, ext, parts);
}

/** Why a take can't be tuned, or null when it can: whole, or on `track` only where its clips play it. */
export function tuneRefusal(take: Pick<Take, 'id' | 'name' | 'duration'>, track?: Pick<Track, 'name' | 'clips'>): string | null {
  if (track) return clipTooLong(take, track.clips) ? clipTooLongText(track.name, take.name, 'the most pitch correction can tune') : null;
  return take.duration > MAX_TUNE_SECONDS ? `${take.name} is longer than ${MAX_TUNE_SECONDS / 60} minutes, the longest take pitch correction can tune.` : null;
}

/** Where a take's notes are heard: the file, and for a take too long to follow whole, the parts of it to follow and where each is in that file. */
export interface TakeToHear {
  file: string;
  reads: PartRead[] | null;
}

/** What a track's pitch correction listens to of `take`, and tunes: its cleaned copy while Clean up is on, only where the track's clips play a long one. Null while that's still being cleaned. */
export function takeToHear(track: Track, take: Take): TakeToHear | null {
  const source = cleanedSource(track, take);
  if (!source) return null;
  const parts = playedParts(take, track.clips);
  const reads = parts && partReads(parts, source.parts ?? null);
  return parts && !reads ? null : { file: source.file, reads };
}

/** What a track's notes are drawn and read from: what pitch correction tunes, or the recording itself while that's still being cleaned. */
export function notesToHear(track: Track, take: Take): TakeToHear {
  const parts = playedParts(take, track.clips);
  return takeToHear(track, take) ?? { file: take.file, reads: parts && partReads(parts, null) };
}

/**
 * The tuned copies a track with pitch correction on should play: one for each take its clips play, with
 * the file it's tuned from (the cleaned copy while Clean up is on, `cleanedSource`) and the key it'd be
 * made from. A take still being cleaned isn't listed until it's been cleaned. For a take too long to
 * tune whole, `reads` are the parts of it to tune and where they are in that file, which the copy then
 * holds one after another (src/core/takeParts.ts).
 */
export function tuneWork(song: Pick<Song, 'takes'>, track: Track): { take: Take; file: string; key: string; reads: PartRead[] | null }[] {
  if (!track.tune?.on || !canTune(track)) return [];
  const ids = [...new Set(track.clips.map((c) => c.takeId))];
  return ids.flatMap((id) => {
    const take = song.takes.find((t) => t.id === id);
    const hear = take && isPlayed(take) ? takeToHear(track, take) : null;
    return take && hear ? [{ take, ...hear, key: tuneKey(hear, track.tune!, track.tune!.notes?.[id], hear.reads) }] : [];
  });
}

/**
 * The song with `made` as the tuned copy of `takeId` on the track, and copies of takes its clips no
 * longer play let go. Unchanged when the track's gone or no longer tuned.
 */
export function placeTuned(song: Song, trackId: string, takeId: string, made: MadeCopy, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track || !track.tune?.on) return song;
  const playing = new Set(track.clips.map((c) => c.takeId));
  const tuned: NonNullable<Track['tuned']> = {};
  for (const [id, was] of Object.entries(track.tuned ?? {})) if (playing.has(id)) tuned[id] = was;
  if (playing.has(takeId)) tuned[takeId] = made;
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, tuned } : t)), updatedAt: now.toISOString() };
}

/**
 * Why a mix or a merge of `trackIds` (every track when absent) should wait, or null when it needn't: a
 * track with pitch correction on whose takes aren't all tuned as it's set yet would go out as sung.
 * A clip too long to tune never will be, so it doesn't hold anything up.
 */
export function stillTuning(song: Pick<Song, 'takes' | 'tracks'>, trackIds?: readonly string[]): string | null {
  const first = tracksTuning(song).find((t) => !trackIds || trackIds.includes(t.id));
  return first ? `${first.name} is still being tuned. Try again when it's done.` : null;
}

/**
 * The tracks with pitch correction on that don't play as they're set yet: a take they play isn't tuned
 * that way yet, so it plays its older tuned copy or as sung meanwhile. A clip too long to tune never
 * will be, so it doesn't count.
 */
export function tracksTuning(song: Pick<Song, 'takes' | 'tracks'>): Track[] {
  return song.tracks.filter((t) => tuneWork(song, t).some(({ take, key }) => t.tuned?.[take.id]?.key !== key && !tuneRefusal(take, t)));
}

// ==== A tuned version of a take ====

/** Where a tuned version of a take starts: as a track it plays on is tuned, or from the song's key. */
export function tunedVersionStart(song: Pick<Song, 'key' | 'tracks'>, take: Pick<Take, 'id'>): TuneSettings {
  const tuned = song.tracks.find((t) => t.tune && t.clips.some((c) => c.takeId === take.id));
  if (!tuned?.tune) return tuneStart(song.key);
  // Notes changed by hand belong to the track's own takes, not to a version made of one.
  const { on: _on, notes: _notes, showNotes: _show, ...settings } = tuned.tune;
  return settings;
}

export function tunedTakeName(source: Pick<Take, 'name'>): string {
  return `${source.name} (tuned)`;
}

export function tunedTakeNote(source: Pick<Take, 'name'>, s: Pick<TuneSettings, 'tonic' | 'scale'>): string {
  return `Made from ${source.name}, tuned to ${s.scale === 'chromatic' ? 'all twelve notes' : scaleName(s.tonic, s.scale)}.`;
}

// ==== Reading a song file ====

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const stepOf = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? step(v) : fallback);

/** A track's pitch correction as read from a song file: null when there's none, anything missing or out of range its start. */
export function parseTune(raw: unknown): TrackTune | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = obj(raw);
  const start = tuneStart('');
  return {
    on: r.on === true,
    tonic: typeof r.tonic === 'number' && Number.isFinite(r.tonic) ? pc(r.tonic) : start.tonic,
    scale: TUNE_SCALES.includes(r.scale as TuneScale) ? (r.scale as TuneScale) : start.scale,
    detailed: r.detailed === true,
    strength: stepOf(r.strength, start.strength),
    speed: stepOf(r.speed, start.speed),
    amount: stepOf(r.amount, start.amount),
    ...(parseTakeNotes(r.notes) ? { notes: parseTakeNotes(r.notes)! } : {}),
    ...(r.showNotes === true ? { showNotes: true } : {}),
  };
}

/** A track's tuned copies as read from a song file: only well-formed ones in the tuned folders; null when none. */
export function parseTuned(raw: unknown): Track['tuned'] | null {
  return parseMadeCopies(raw, 'tuned');
}
