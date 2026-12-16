/**
 * A guitar's tuning, for the chord diagrams and the song's details. A tuning is the six open strings as
 * pitch classes (C is 0), lowest string first, the same as `OPEN_STRINGS` in standard tuning. A song
 * with no tuning is in standard tuning, so a song in it carries no field at all (`editSong`).
 */
export type Tuning = number[];

/** Standard tuning: E A D G B E. */
export const STANDARD_TUNING: Tuning = [4, 9, 2, 7, 11, 4];

/** The tunings offered by name, in the order the picker lists them. */
export const TUNING_PRESETS: { name: string; tuning: Tuning }[] = [
  { name: 'Standard', tuning: STANDARD_TUNING },
  { name: 'Drop D', tuning: [2, 9, 2, 7, 11, 4] },
  { name: 'DADGAD', tuning: [2, 9, 2, 7, 9, 2] },
  { name: 'Open G', tuning: [2, 7, 2, 7, 11, 2] },
  { name: 'Half step down', tuning: [3, 8, 1, 6, 10, 3] },
];

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export const STRING_COUNT = 6;

/** A pitch class by name, wherever it sits on the keyboard. */
export function noteName(pitch: number, flats = false): string {
  return (flats ? FLAT_NAMES : SHARP_NAMES)[((Math.round(pitch) % 12) + 12) % 12];
}

/**
 * The tuning a song is in. Absent, or anything that isn't six notes, is standard, so a song file edited
 * by hand or written by a newer version can't leave a chord diagram with the wrong number of strings.
 */
export function tuningOf(raw: unknown): Tuning {
  if (!Array.isArray(raw) || raw.length !== STRING_COUNT || !raw.every((n) => typeof n === 'number' && Number.isFinite(n))) return STANDARD_TUNING;
  return raw.map((n: number) => ((Math.round(n) % 12) + 12) % 12);
}

export function sameTuning(a: Tuning, b: Tuning): boolean {
  return a.length === b.length && a.every((n, i) => n === b[i]);
}

export function isStandardTuning(raw: unknown): boolean {
  return sameTuning(tuningOf(raw), STANDARD_TUNING);
}

/** The preset a tuning is, or null for one set string by string. */
export function presetOf(raw: unknown): { name: string; tuning: Tuning } | null {
  const tuning = tuningOf(raw);
  return TUNING_PRESETS.find((p) => sameTuning(p.tuning, tuning)) ?? null;
}

/** The strings written out, lowest first ("D A D G B E"); a flat tuning is spelled in flats. */
export function tuningNotes(raw: unknown): string {
  const tuning = tuningOf(raw);
  const flats = presetOf(tuning)?.name === 'Half step down';
  return tuning.map((n) => noteName(n, flats)).join(' ');
}

/** What the song's tuning is called: the preset's name, or the six strings when it's set by hand. */
export function tuningName(raw: unknown): string {
  return presetOf(raw)?.name ?? tuningNotes(raw);
}

/** The tuning as a short phrase for a badge or a printed sheet: "Drop D tuning", "Tuned a half step down", "Tuned D A D F# A D". */
export function tuningLabel(raw: unknown): string {
  const preset = presetOf(raw);
  if (!preset) return `Tuned ${tuningNotes(raw)}`;
  return preset.name === 'Half step down' ? 'Tuned a half step down' : `${preset.name} tuning`;
}

/** The tuning as the song stores it: absent for standard. */
export function storedTuning(raw: unknown): Tuning | undefined {
  return isStandardTuning(raw) ? undefined : tuningOf(raw);
}

/** One string moved by `steps` half steps, wrapping around the octave. */
export function nudgeString(raw: unknown, string: number, steps: number): Tuning {
  const tuning = [...tuningOf(raw)];
  if (string >= 0 && string < STRING_COUNT) tuning[string] = (((tuning[string] + steps) % 12) + 12) % 12;
  return tuning;
}

/**
 * How far every string is from standard when they all moved the same way (a half step down is -1), or
 * null when the strings moved by different amounts (Drop D, DADGAD). Such a tuning plays the standard
 * shapes, so a chord's diagram is the standard one for the chord moved by this much.
 */
export function uniformShift(raw: unknown): number | null {
  const tuning = tuningOf(raw);
  const shifts = tuning.map((n, i) => (((n - STANDARD_TUNING[i] + 6) % 12) + 12) % 12 - 6);
  return shifts.every((s) => s === shifts[0]) ? shifts[0] : null;
}
