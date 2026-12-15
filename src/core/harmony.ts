import { isMinorKey, keyTonic } from './chords';
import { stepNote } from './notes';
import { MAX_TUNE_SECONDS, TUNE_ANALYSIS_RATE, TUNE_HOP, TUNE_SCALES, nearestNote, part, scaleName, scaleNoteNames, scaleNotes, shiftPitch } from './tune';
import type { Song, Take, TuneScale } from './types';

/**
 * A harmony made from a sung take: each note moved to the note of the key a third or a fifth above or
 * below it, or an octave away, as a new take (src/state/harmony.ts makes it, src/ui/song/HarmonyForm.tsx
 * asks for it).
 *
 * It's pitch correction's machinery pointed somewhere else: the pitch is followed the same way
 * (`trackPitch`), each frame is read as the note of the key it's nearest (`nearestNote`, with the same
 * hold so a note sung between two doesn't flip), and the whole frame is moved by the distance from that
 * note to its harmony note (`harmonyShifts`) with the same PSOLA (`shiftPitch`). The harmony isn't
 * tuned: it moves with the voice, slides, vibrato and all, so it stays in tune with the take it sings
 * along with.
 */

export type HarmonyInterval = 'third' | 'fifth' | 'octave';
export type HarmonyDirection = 'above' | 'below';

export interface HarmonySettings {
  /** The key's first note, 0 for C. */
  tonic: number;
  /** One of `HARMONY_SCALES`: a third or a fifth is counted in the scale's notes, so it needs seven of them. */
  scale: TuneScale;
  interval: HarmonyInterval;
  direction: HarmonyDirection;
}

/** The scales a harmony can be in: those with seven notes, where two steps is a third and four a fifth. */
export const HARMONY_SCALES: readonly TuneScale[] = TUNE_SCALES.filter((s) => scaleNotes(0, s).length === 7);

/** The six harmonies offered, in the order the chips show them. */
export const HARMONY_CHOICES: readonly { interval: HarmonyInterval; direction: HarmonyDirection; label: string }[] = [
  { interval: 'third', direction: 'above', label: 'Third above' },
  { interval: 'third', direction: 'below', label: 'Third below' },
  { interval: 'fifth', direction: 'above', label: 'Fifth above' },
  { interval: 'fifth', direction: 'below', label: 'Fifth below' },
  { interval: 'octave', direction: 'above', label: 'Octave above' },
  { interval: 'octave', direction: 'below', label: 'Octave below' },
];

/** Steps through the scale's notes for each interval. */
const SCALE_STEPS: Record<Exclude<HarmonyInterval, 'octave'>, number> = { third: 2, fifth: 4 };
const NAMED: Record<HarmonyInterval, string> = { third: 'a third', fifth: 'a fifth', octave: 'an octave' };

/** The seven-note scale whose notes a five- or six-note one is drawn from: a pentatonic's major or minor. */
const PARENT: Partial<Record<TuneScale, TuneScale>> = { majorPentatonic: 'major', minorPentatonic: 'minor', blues: 'minor' };

/**
 * Where the form starts: a third above, in the key a track that plays the take is tuned to (a
 * pentatonic or blues read as its major or minor), else the song's key, else C major.
 */
export function harmonyStart(song: Pick<Song, 'key' | 'tracks'>, take: Pick<Take, 'id'>): HarmonySettings {
  const tuned = song.tracks.find((t) => t.tune && t.tune.scale !== 'chromatic' && t.clips.some((c) => c.takeId === take.id))?.tune;
  const base = { interval: 'third', direction: 'above' } as const;
  if (tuned) return { ...base, tonic: tuned.tonic, scale: PARENT[tuned.scale] ?? tuned.scale };
  const tonic = keyTonic(song.key);
  return { ...base, tonic: tonic ?? 0, scale: tonic !== null && isMinorKey(song.key) ? 'minor' : 'major' };
}

/** Whether the song has a key the form can start from: without one, the key is asked for. */
export function songHasKey(songKey: string): boolean {
  return keyTonic(songKey) !== null;
}

/** The line beside Change key: "In G major, the song's key", or "In E minor" when it isn't the song's. */
export function harmonyKeyLine(s: Pick<HarmonySettings, 'tonic' | 'scale'>, songKey: string): string {
  const name = scaleName(s.tonic, s.scale);
  const tonic = keyTonic(songKey);
  const songs = tonic !== null && tonic === s.tonic && s.scale === (isMinorKey(songKey) ? 'minor' : 'major');
  return songs ? `In ${name}, the song's key` : `In ${name}`;
}

/** The note a harmony sings against `note` (a whole MIDI note of the scale), in the scale `notes` (pitch classes). */
export function harmonyNote(note: number, notes: readonly number[], s: Pick<HarmonySettings, 'interval' | 'direction'>): number {
  const dir = s.direction === 'above' ? 1 : -1;
  if (s.interval === 'octave') return note + 12 * dir;
  let m = note;
  for (let k = 0; k < SCALE_STEPS[s.interval]; k++) m = stepNote(m, dir, notes);
  return m;
}

/** What the picked harmony does, for under the chips: "Each note moves to the note of G major a third above it: G to B, A to C, ...". */
export function harmonyHint(s: HarmonySettings): string {
  if (s.interval === 'octave') return `Each note moves an octave ${s.direction === 'above' ? 'up' : 'down'}.`;
  const names = scaleNoteNames(s.tonic, s.scale);
  const steps = SCALE_STEPS[s.interval] * (s.direction === 'above' ? 1 : -1);
  const pairs = names.map((n, i) => `${n} to ${names[(((i + steps) % 7) + 7) % 7]}`);
  return `Each note moves to the note of ${scaleName(s.tonic, s.scale)} ${NAMED[s.interval]} ${s.direction} it: ${pairs.join(', ')}.`;
}

/** How long a change of harmony note takes to settle (20 ms): quick, but not a click. */
const SETTLE_SECONDS = 0.02;

/**
 * How far to move each frame, in semitones (up is positive): from the note of the key it's nearest to
 * that note's harmony. What the voice does around its note (a slide, vibrato, a note sung a little
 * flat) moves with it. Nothing where nothing is sung; a note starts at its full move, and a change of
 * move between notes (a third above is three semitones on some notes and four on others) is eased
 * over `SETTLE_SECONDS`.
 */
export function harmonyShifts(pitch: Float32Array, s: HarmonySettings, frameSeconds = TUNE_HOP / TUNE_ANALYSIS_RATE): Float32Array {
  const notes = scaleNotes(s.tonic, s.scale);
  const follow = 1 - Math.exp(-frameSeconds / SETTLE_SECONDS);
  const out = new Float32Array(pitch.length);
  let held: number | null = null;
  let shift = 0;
  for (let j = 0; j < pitch.length; j++) {
    const m = pitch[j];
    if (Number.isNaN(m)) {
      held = null;
      continue;
    }
    const starting = held === null;
    held = nearestNote(m, notes, held);
    const target = harmonyNote(held, notes, s) - held;
    shift = starting ? target : shift + (target - shift) * follow;
    out[j] = shift;
  }
  return out;
}

/**
 * A take sung as a harmony: its pitch, already followed in the recording read at `lowRate`
 * (`trackPitch`), moved in each of `full`'s channels (at `rate`) by `harmonyShifts`. Every channel is
 * moved at the same moments, so a stereo recording keeps its left and right. Yields how far along it is.
 */
export function* harmonyWithPitch(pitch: Float32Array, lowRate: number, full: readonly Float32Array[], rate: number, s: HarmonySettings): Generator<number, Float32Array[]> {
  const frameSeconds = TUNE_HOP / lowRate;
  const shift = harmonyShifts(pitch, s, frameSeconds);
  const share = 1 / Math.max(1, full.length);
  const out: Float32Array[] = [];
  for (const [i, channel] of full.entries()) out.push(yield* part(shiftPitch(channel, rate, pitch, shift, frameSeconds), share * i, share * (i + 1)));
  return out;
}

/** Why a harmony can't be made from a take, or null when it can. */
export function harmonyRefusal(take: Pick<Take, 'name' | 'duration'>): string | null {
  return take.duration > MAX_TUNE_SECONDS ? `${take.name} is longer than ${MAX_TUNE_SECONDS / 60} minutes, the longest take a harmony can be made from.` : null;
}

const choiceOf = (s: Pick<HarmonySettings, 'interval' | 'direction'>) => HARMONY_CHOICES.find((c) => c.interval === s.interval && c.direction === s.direction)!;

/** "Verse 1 (third above)". */
export function harmonyTakeName(source: Pick<Take, 'name'>, s: Pick<HarmonySettings, 'interval' | 'direction'>): string {
  return `${source.name} (${choiceOf(s).label.toLowerCase()})`;
}

/** "Made from Verse 1, a third above in G major." */
export function harmonyTakeNote(source: Pick<Take, 'name'>, s: HarmonySettings): string {
  const where = `${NAMED[s.interval]} ${s.direction}`;
  return s.interval === 'octave' ? `Made from ${source.name}, ${where}.` : `Made from ${source.name}, ${where} in ${scaleName(s.tonic, s.scale)}.`;
}
