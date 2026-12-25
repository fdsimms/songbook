import { letteredSections, parseLine } from './chords';
import { lyricBlocks, normal } from './follow';

/**
 * A repeated section: a heading with no lines under it ("[Chorus]" on its own) repeats the section of the same
 * name that is written out, the last one above it, or else the first one below. So a chorus is written once,
 * and a change to it shows wherever it's repeated. The file only ever holds the bare heading; the Lyrics tab,
 * Perform, Learn and the printed sheet write the lines out under it (`sheetLines`), and the lyrics being typed say
 * what it repeats beside it. Names are matched as lyrics follow playback matches them (`normal` in follow.ts):
 * case, spacing and a trailing colon don't matter, but "Chorus 2" is not "Chorus".
 */

export interface Repeat {
  /** The written section's heading, as written ("Chorus"). */
  name: string;
  /** Whether it's written out above the bare heading (else below). */
  above: boolean;
  /** Its lines, by index into the lyrics: from the first line after its heading to the last that isn't blank. */
  lines: number[];
}

/** Every bare heading that repeats a section, by its line index. A bare heading with no written section of its name is left out. */
export function repeatsIn(lyrics: string): Map<number, Repeat> {
  const raw = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  const blocks = lyricBlocks(lyrics).map((b) => {
    const filled: number[] = [];
    for (let i = b.heading + 1; i < b.end; i++) if (!['blank', 'key'].includes(parseLine(raw[i], lettered).kind)) filled.push(i);
    const lines = filled.length > 0 ? range(filled[0], filled[filled.length - 1] + 1) : [];
    return { ...b, key: normal(b.name), lines };
  });
  const out = new Map<number, Repeat>();
  blocks.forEach((b, n) => {
    if (b.lines.length > 0) return;
    const before = blocks.slice(0, n).reverse().find((o) => o.key === b.key && o.lines.length > 0);
    const after = before ? undefined : blocks.slice(n + 1).find((o) => o.key === b.key && o.lines.length > 0);
    const from = before ?? after;
    if (from) out.set(b.heading, { name: from.name, above: !!before, lines: from.lines });
  });
  return out;
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, i) => from + i);
}

/** One line as a sheet shows it: its text, its index in the lyrics, and the bare heading it's repeated under (null for a line where it's written). */
export interface SheetLine {
  raw: string;
  index: number;
  under: number | null;
}

/** The lyrics line by line as they're read, with each repeated section's lines written out right after its bare heading. */
export function sheetLines(lyrics: string): SheetLine[] {
  const raw = lyrics.split('\n');
  const repeats = repeatsIn(lyrics);
  const out: SheetLine[] = [];
  raw.forEach((line, index) => {
    out.push({ raw: line, index, under: null });
    for (const i of repeats.get(index)?.lines ?? []) out.push({ raw: raw[i], index: i, under: index });
  });
  return out;
}

/** The sections that can be repeated: each written-out section's name once, as first written, in order. */
export function repeatableSections(lyrics: string): string[] {
  const raw = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const b of lyricBlocks(lyrics)) {
    const key = normal(b.name);
    if (seen.has(key) || !raw.slice(b.heading + 1, b.end).some((l) => !['blank', 'key'].includes(parseLine(l, lettered).kind))) continue;
    seen.add(key);
    out.push(b.name);
  }
  return out;
}

/** What a bare heading says beside it while the lyrics are typed: "Repeats the Chorus above". */
export function repeatHint(repeat: Repeat): string {
  return `Repeats the ${repeat.name.replace(/[:.]+$/, '')} ${repeat.above ? 'above' : 'below'}`;
}
