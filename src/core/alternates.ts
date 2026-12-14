import { newId } from './id';
import type { LineAlternates, Song } from './types';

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

/** Removes one version (by its place in `options`) from a set of versions. */
export function removeAlternate(song: Song, id: string, index: number, now: Date): Song {
  const list = song.alternates ?? [];
  if (!list.some((a) => a.id === id)) return song;
  return touched(withAlternates(song, list.map((a) => (a.id === id ? { ...a, options: a.options.filter((_, i) => i !== index) } : a))), now);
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
  const options = set.options.map((o, i) => (i === index ? lineKey(raw) : o));
  const alternates = (song.alternates ?? []).map((a) => (a.id === set.id ? { ...a, line: option, options } : a));
  return touched(withAlternates({ ...song, lyrics: lines.join('\n') }, alternates), now);
}

/**
 * The song with `change` made to every line that has versions and to each of its versions, for a
 * change made to all the lyrics at once (transposing). The versions are filed under their line's text,
 * so one made to the lyrics alone leaves every set filed under a line that's no longer there, and each
 * version in the old key. Sets whose lines come out the same are put together.
 */
export function withAlternateLines(song: Song, change: (text: string) => string): Song {
  if (!song.alternates?.length) return song;
  const byLine = new Map<string, LineAlternates>();
  for (const a of song.alternates) {
    const line = lineKey(change(a.line));
    const options = a.options.map((o) => change(o).trim());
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
