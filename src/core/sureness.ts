import { letteredSections, parseLine, stripChords } from './chords';
import type { Song, SurenessLevel } from './types';

/**
 * How sure the writer is of each line of the lyrics: a stand-in kept for its rhythm, a line that's
 * unsure, one that's nearly there, and one that's settled. A line with no mark hasn't been judged yet,
 * which is not the same as any of these.
 *
 * A mark finds its line by the line's words (`surenessKey`), not its place, so it follows the line when
 * lines above it change, survives a transpose, and stops applying when the line is reworded. That text
 * is also its id, so two devices marking the same line meet in one entry when merged. Two lines with the
 * same words (a repeated chorus line) therefore share one mark.
 */

/** From least to most finished: the order the picker lists them and the dot fills in. */
export const SURENESS_LEVELS: readonly SurenessLevel[] = ['placeholder', 'unsure', 'mostly', 'done'];

export const SURENESS_LABEL: Record<SurenessLevel, string> = {
  placeholder: 'Placeholder',
  unsure: 'Unsure',
  mostly: 'Mostly there',
  done: 'Done',
};

/** What a line's mark is filed under: its words without chords, trimmed. */
export function surenessKey(raw: string): string {
  return stripChords(raw).trim();
}

/** The mark on this line, or null when it has none. */
export function surenessFor(song: Pick<Song, 'sureness'>, raw: string): SurenessLevel | null {
  const key = surenessKey(raw);
  return key ? song.sureness?.find((m) => m.line === key)?.level ?? null : null;
}

/** Whether the lyrics' line at this number is a sung line, the only kind that can be marked. */
export function isSung(lines: readonly string[], lettered: boolean, i: number): boolean {
  return !!lines[i] && parseLine(lines[i], lettered).kind === 'lyric' && !!surenessKey(lines[i]);
}

/**
 * Sets line `lineIndex`'s mark, or takes it off with null. A line that isn't sung (a heading, a chord
 * line, a blank one) changes nothing. Marks for lines that are no longer in the lyrics are dropped on
 * the way.
 */
export function setSureness(song: Song, lineIndex: number, level: SurenessLevel | null, now: Date): Song {
  const lines = song.lyrics.split('\n');
  if (!isSung(lines, letteredSections(song.lyrics), lineIndex)) return song;
  const key = surenessKey(lines[lineIndex]);
  if (surenessFor(song, lines[lineIndex]) === level) return song;
  const present = new Set(lines.map(surenessKey));
  const kept = (song.sureness ?? []).filter((m) => m.line !== key && present.has(m.line));
  const next = level === null ? kept : [...kept, { id: key, line: key, level }];
  const { sureness: _old, ...rest } = song;
  return { ...rest, ...(next.length > 0 ? { sureness: next } : {}), updatedAt: now.toISOString() };
}

/** Whether a line is one the writer is still working on: a stand-in or unsure. Unmarked lines aren't. */
export function isNotSureYet(level: SurenessLevel | null): boolean {
  return level === 'placeholder' || level === 'unsure';
}

/** Every sung line's mark, in the order the lines come (null for one with none). */
export function surenessLevels(song: Pick<Song, 'lyrics' | 'sureness'>): (SurenessLevel | null)[] {
  const lines = song.lyrics.split('\n');
  const lettered = letteredSections(song.lyrics);
  return lines.flatMap((raw, i) => (isSung(lines, lettered, i) ? [surenessFor(song, raw)] : []));
}

/** The line numbers of the sung lines that are placeholder or unsure: what the "not sure yet" filter shows. */
export function notSureYetLines(song: Pick<Song, 'lyrics' | 'sureness'>): Set<number> {
  const lines = song.lyrics.split('\n');
  const lettered = letteredSections(song.lyrics);
  const out = new Set<number>();
  lines.forEach((raw, i) => {
    if (isSung(lines, lettered, i) && isNotSureYet(surenessFor(song, raw))) out.add(i);
  });
  return out;
}
