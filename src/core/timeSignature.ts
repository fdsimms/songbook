// The time signature: how many beats a bar holds (`Song.beatsPerBar`), which note a beat is
// (`Song.beatUnit`) and how the beats of a bar group (`Song.grouping`).
//
// The tempo counts the bottom note: 4/4 at 120 is 120 quarter notes a minute, 6/8 at 120 is 120
// eighth notes. So a beat is always 60 / bpm seconds and a bar is `beatsPerBar` of them, whatever the
// bottom number is; the unit only changes what a beat is called and how long a note value is.

import type { Song } from './types';

export const UNITS = [2, 4, 8, 16] as const;
export const MIN_BEATS = 1;
export const MAX_BEATS = 16;

/**
 * The bottom number. A song saved before it existed has none: 6 beats a bar was always played and
 * labeled as 6/8, everything else as quarters.
 */
export function beatUnitOf(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): number {
  if (song.beatUnit && (UNITS as readonly number[]).includes(song.beatUnit)) return song.beatUnit;
  return song.beatsPerBar === 6 ? 8 : 4;
}

/** The beats a group of the default grouping holds: threes in 6/8, 9/8 and 12/8, twos with a last three otherwise. */
export function defaultGrouping(beatsPerBar: number, unit: number): number[] {
  const n = Math.max(1, Math.round(beatsPerBar));
  if (n <= 4) return Array(n).fill(1);
  if (unit >= 8 && n % 3 === 0) return Array(n / 3).fill(3);
  const groups: number[] = Array(n % 2 ? (n - 3) / 2 : n / 2).fill(2);
  if (n % 2) groups.push(3);
  return groups;
}

/** Whether `grouping` is a way to split `beatsPerBar` beats into groups of 1 or more. */
function validGrouping(grouping: readonly number[] | undefined, beatsPerBar: number): grouping is number[] {
  return !!grouping && grouping.length > 0 && grouping.every((g) => Number.isInteger(g) && g >= 1) && grouping.reduce((a, b) => a + b, 0) === beatsPerBar;
}

/** The groups the song's bars are counted in: its own pick when it still adds up, else the default. */
export function groupsOf(song: Pick<Song, 'beatsPerBar' | 'beatUnit' | 'grouping'>): number[] {
  return validGrouping(song.grouping, song.beatsPerBar) ? song.grouping : defaultGrouping(song.beatsPerBar, beatUnitOf(song));
}

/** Every way to split `beats` into twos and threes (2+2+3, 2+3+2, 3+2+2...), the fewest groups first, at most `limit`. */
function splits(beats: number, limit: number): number[][] {
  const out: number[][] = [];
  const walk = (left: number, so: number[]) => {
    if (left === 0) return void out.push(so);
    for (const g of [3, 2]) if (left >= g) walk(left - g, [...so, g]);
  };
  walk(beats, []);
  out.sort((a, b) => a.length - b.length || b.join().localeCompare(a.join()));
  return out.slice(0, limit);
}

/**
 * The groupings offered for a signature, or none when there is nothing to choose: up to 4 beats are
 * single beats, and 6/8, 9/8 and 12/8 are always threes. The one in use is always among them.
 */
export function groupingOptions(song: Pick<Song, 'beatsPerBar' | 'beatUnit' | 'grouping'>, limit = 5): number[][] {
  const unit = beatUnitOf(song);
  const n = song.beatsPerBar;
  if (n <= 4 || (unit >= 8 && n % 3 === 0)) return [];
  const options = splits(n, limit);
  const current = groupsOf(song);
  return options.some((o) => o.join() === current.join()) ? options : [current, ...options.slice(0, limit - 1)];
}

/** "7/8". */
export function signatureLabel(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): string {
  return `${song.beatsPerBar}/${beatUnitOf(song)}`;
}

/** "2+2+3". */
export function groupingLabel(grouping: readonly number[]): string {
  return grouping.join('+');
}

/** The note a beat is, e.g. "eighth". Plural when `plural`. */
export function unitName(unit: number, plural = false): string {
  const name = ({ 2: 'half', 4: 'quarter', 8: 'eighth', 16: 'sixteenth' } as Record<number, string>)[unit] ?? `1/${unit}`;
  return plural ? `${name} notes` : `${name} note`;
}

/** The change to make when the bottom number moves up or down one step, kept to what `UNITS` offers. */
export function steppedUnit(unit: number, by: 1 | -1): number {
  const at = (UNITS as readonly number[]).indexOf(unit);
  return UNITS[Math.min(UNITS.length - 1, Math.max(0, (at < 0 ? 1 : at) + by))];
}

export function steppedBeats(beats: number, by: 1 | -1): number {
  return Math.min(MAX_BEATS, Math.max(MIN_BEATS, Math.round(beats) + by));
}

/**
 * How the metronome clicks beat `n` of the song (counted from 0, a bar starting where it is a
 * multiple of `beatsPerBar`): the first beat of a bar is the strong click, the first beat of any
 * other group of 2 or more is the medium one, the rest are the plain beat.
 */
export function clickFor(n: number, beatsPerBar: number, groups: readonly number[]): { accent: boolean; medium?: true } {
  const inBar = ((n % beatsPerBar) + beatsPerBar) % beatsPerBar;
  if (inBar === 0) return { accent: true };
  let start = 0;
  for (const g of groups) {
    if (start === inBar) return g > 1 ? { accent: false, medium: true } : { accent: false };
    start += g;
    if (start > inBar) break;
  }
  return { accent: false };
}

// ==== Compound meters ====

/**
 * Whether the song is in a compound meter (6/8, 9/8, 12/8, and the same over 16): beats of an eighth or
 * shorter in threes, felt as dotted quarters. Its tempo is still stored counting the beat note (`Song.bpm`),
 * but it's typed and tapped in the felt beat (`feltTempo`).
 */
export function isCompound(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): boolean {
  return beatUnitOf(song) >= 8 && song.beatsPerBar >= 6 && song.beatsPerBar % 3 === 0;
}

/** How many stored beats one felt beat is: 3 in a compound meter (an eighth note's three in a dotted quarter), else 1. */
export function feltBeats(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): number {
  return isCompound(song) ? 3 : 1;
}

/** The felt beat's name in a compound meter, "dotted quarter" (or "dotted eighth" over 16); null in any other. */
export function feltName(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): string | null {
  if (!isCompound(song)) return null;
  return beatUnitOf(song) === 16 ? 'dotted eighth' : 'dotted quarter';
}
