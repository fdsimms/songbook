import { isChordMark, lyricTextLines } from './chords';
import { newId } from './id';
import { editSong } from './song';
import type { LineAlternates, Song } from './types';
import { TRAILING_AD_LIB } from './words';

/**
 * Other versions of a line: a lyric that could go two ways is kept both ways, and either can be put in
 * the lyrics at any time. Choosing a version swaps it into the lyrics and keeps the line it replaced as
 * a version, so nothing written is lost by trying another.
 *
 * Versions find their line by its text (`LineAlternates.line`), since the lyrics are plain text with no
 * ids. When a line is edited by hand its versions lose it; `orphanAlternates` lists them so the
 * Lyrics tab can still show them rather than drop them.
 */

function touched(song: Song, now: Date): Song {
  return { ...song, updatedAt: now.toISOString() };
}

function withAlternates(song: Song, alternates: LineAlternates[]): Song {
  const { alternates: _old, ...rest } = song;
  const kept = alternates.filter((a) => a.options.length > 0);
  return kept.length > 0 ? { ...rest, alternates: kept } : rest;
}

/** The text a line's versions are filed under. */
export function lineKey(raw: string): string {
  return raw.trim();
}

/** The other versions of this line, or null when it has none. */
export function alternatesFor(song: Song, raw: string): LineAlternates | null {
  const key = lineKey(raw);
  return key ? song.alternates?.find((a) => a.line === key) ?? null : null;
}

/** Adds another version of a line. Blank text, or the line itself, adds nothing. */
export function addAlternate(song: Song, raw: string, text: string, now: Date): Song {
  const key = lineKey(raw);
  const option = text.trim();
  if (!key || !option || option === key) return song;
  const existing = alternatesFor(song, raw);
  if (existing?.options.includes(option)) return song;
  const list = song.alternates ?? [];
  const next = existing
    ? list.map((a) => (a.id === existing.id ? { ...a, options: [...a.options, option] } : a))
    : [...list, { id: newId(now), line: key, options: [option] }];
  return touched(withAlternates(song, next), now);
}

/** Where the line sits among the versions as listed: `at`, held to the list's length. */
function linePlace(set: LineAlternates): number {
  return Math.min(Math.max(set.at ?? 0, 0), set.options.length);
}

/**
 * Every version in the order they're listed, the line that's in the lyrics included: `option` is its
 * place in `options`, or null for the line itself. The order stays put when another is chosen.
 */
export function versionRows(set: LineAlternates): { text: string; option: number | null }[] {
  const rows = set.options.map((text, option) => ({ text, option: option as number | null }));
  rows.splice(linePlace(set), 0, { text: set.line, option: null });
  return rows;
}

/** `at` with the version at `index` in `options` taken out, so the line stays where it was listed. */
function placeAfterRemoving(set: LineAlternates, index: number): Pick<LineAlternates, 'at'> {
  const at = linePlace(set) - (index < linePlace(set) ? 1 : 0);
  return at > 0 ? { at } : { at: undefined };
}

/** Removes one version (by its place in `options`) from a set of versions. */
export function removeAlternate(song: Song, id: string, index: number, now: Date): Song {
  const list = song.alternates ?? [];
  if (!list.some((a) => a.id === id)) return song;
  return touched(withAlternates(song, list.map((a) => (a.id === id ? { ...a, ...placeAfterRemoving(a, index), options: a.options.filter((_, i) => i !== index) } : a))), now);
}

/**
 * Rewrites one version in place (by its place in `options`), for fixing a typo. Blank text changes
 * nothing. A rewrite that comes out the same as the line itself or another version is that version
 * twice, so it is dropped instead.
 */
export function editAlternate(song: Song, id: string, index: number, text: string, now: Date): Song {
  const set = song.alternates?.find((a) => a.id === id);
  const option = text.trim();
  if (!set || !option || set.options[index] === undefined || set.options[index] === option) return song;
  const duplicate = option === set.line || set.options.some((o, i) => i !== index && o === option);
  const options = duplicate ? set.options.filter((_, i) => i !== index) : set.options.map((o, i) => (i === index ? option : o));
  const place = duplicate ? placeAfterRemoving(set, index) : {};
  return touched(withAlternates(song, (song.alternates ?? []).map((a) => (a.id === id ? { ...a, ...place, options } : a))), now);
}

/**
 * Puts version `index` in the lyrics in place of line `lineIndex` (a line number in the lyrics), and
 * keeps the line it replaces as a version in its place.
 */
export function chooseAlternate(song: Song, lineIndex: number, index: number, now: Date): Song {
  const lines = song.lyrics.split('\n');
  const raw = lines[lineIndex];
  if (raw === undefined) return song;
  const set = alternatesFor(song, raw);
  const option = set?.options[index];
  if (!set || option === undefined) return song;
  const indent = /^\s*/.exec(raw)?.[0] ?? '';
  lines[lineIndex] = indent + option;
  // The listed order is kept: the chosen version's row becomes the line's, and the line it replaces
  // stays in the row it had (the rows themselves never move).
  const rows = versionRows(set);
  const place = rows.findIndex((r) => r.option === index);
  const options = rows.filter((_, i) => i !== place).map((r) => r.text);
  const alternates = (song.alternates ?? []).map((a) => (a.id === set.id ? { ...a, line: option, options, at: place > 0 ? place : undefined } : a));
  // Through editSong, so a title taken from the first line follows when that line is the one swapped.
  return editSong(withAlternates(song, alternates), { lyrics: lines.join('\n') }, now);
}

/**
 * The song with `change` made to every line that has versions and to each of its versions, for a
 * change made to all the lyrics at once (transposing). The versions are filed under their line's text,
 * so one made to the lyrics alone leaves every set filed under a line that's no longer there, and each
 * version in the old key. Sets whose lines come out the same are put together.
 */
export function withAlternateLines(song: Song, change: (text: string, line: string) => string): Song {
  if (!song.alternates?.length) return song;
  const byLine = new Map<string, LineAlternates>();
  for (const a of song.alternates) {
    const line = lineKey(change(a.line, a.line));
    const options = a.options.map((o) => change(o, a.line).trim());
    const into = byLine.get(line);
    byLine.set(line, into ? { ...into, options: [...into.options, ...options] } : { ...a, line, options });
  }
  return withAlternates(song, [...byLine.values()].map((a) => ({ ...a, options: [...new Set(a.options)].filter((o) => o && o !== a.line) })));
}

/** Versions whose line isn't in the lyrics anymore (it was edited by hand). */
export function orphanAlternates(song: Song): LineAlternates[] {
  const lines = new Set(song.lyrics.split('\n').map(lineKey));
  return (song.alternates ?? []).filter((a) => !lines.has(a.line));
}

/** Files a set of versions under another line, for versions whose own line was edited away. */
export function moveAlternates(song: Song, id: string, raw: string, now: Date): Song {
  const key = lineKey(raw);
  const list = song.alternates ?? [];
  const moving = list.find((a) => a.id === id);
  if (!key || !moving) return song;
  const target = list.find((a) => a.line === key && a.id !== id);
  const next = target
    ? list.filter((a) => a.id !== id).map((a) => (a.id === target.id ? { ...a, options: [...new Set([...a.options, ...moving.options])].filter((o) => o !== key) } : a))
    : list.map((a) => (a.id === id ? { ...a, line: key, options: a.options.filter((o) => o !== key) } : a));
  return touched(withAlternates(song, next), now);
}

/**
 * The line with its last word replaced by `word`, chords and punctuation kept ("[G]Leave the porch
 * [Em]light," with "night" is "[G]Leave the porch [Em]night,"). The line is returned as it was when it
 * has no word to replace.
 */
export function endWith(raw: string, word: string): string {
  const w = word.trim();
  if (!w || /^\s*\[[^\]]+\]\s*$/.test(raw)) return raw;
  // Chords are blanked out, same length, so a chord's letters are never taken for the last word.
  let masked = raw.replace(/\[([^\]]*)\]/g, (whole, inner: string) => (isChordMark(inner) ? ' '.repeat(whole.length) : whole));
  // An ad-lib in brackets at the end is passed over for the word before it, as `lastWord` does.
  const adLib = TRAILING_AD_LIB.exec(masked);
  if (adLib && /[\p{L}\p{N}]/u.test(masked.slice(0, adLib.index))) masked = masked.slice(0, adLib.index) + ' '.repeat(adLib[0].length);
  const words = [...masked.matchAll(/[\p{L}\p{N}'\u2019]+/gu)];
  const last = words[words.length - 1];
  if (!last || last.index === undefined) return raw;
  return raw.slice(0, last.index) + w + raw.slice(last.index + last[0].length);
}

/**
 * The word a line most likely has to rhyme with: the last word of the sung line before it, section
 * headings and blank lines skipped. Empty when it is the first line.
 */
export function rhymeTarget(lyrics: string, lineIndex: number): string {
  const before = lyrics.split('\n').slice(0, lineIndex).join('\n');
  const prev = lyricTextLines(before).pop() ?? '';
  return prev.match(/[\p{L}\p{N}'\u2019]+(?=[^\p{L}\p{N}'\u2019]*$)/u)?.[0] ?? '';
}

/**
 * Adds a version of the line that ends with `word`, or takes it away again when that version is
 * already there, so a rhyme chip can be tapped on and off.
 */
export function toggleEndingVersion(song: Song, raw: string, word: string, now: Date): Song {
  const version = lineKey(endWith(raw, word));
  const set = alternatesFor(song, raw);
  const at = set ? set.options.indexOf(version) : -1;
  return set && at >= 0 ? removeAlternate(song, set.id, at, now) : addAlternate(song, raw, version, now);
}

/** Whether a version of the line ending with `word` is already kept. */
export function hasEndingVersion(song: Song, raw: string, word: string): boolean {
  return alternatesFor(song, raw)?.options.includes(lineKey(endWith(raw, word))) ?? false;
}
