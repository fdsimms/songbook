import { withAlternateLines } from './alternates';
import { letteredSections, lyricsHaveChords, parseLine, stripChords, transposeKey, transposeLyrics } from './chords';
import type { LineRecall, Song } from './types';

/**
 * Learning a song by heart before playing it out: the Lyrics tab's Learn.
 *
 * - **Read through** shows the song with words taken away a step at a time (`HideLevel`): all of
 *   them, then some, then only first letters, then none. A hidden word or chord shows when tapped.
 * - **Line by line** asks for each line in turn: the line before it is the cue, the line is hidden
 *   until asked for, and the singer says whether they had it. A missed line comes round again a few
 *   lines later (`answerDrill`), and what was got right is kept on the song (`Song.recall`), so the
 *   next run can go over just the lines still missed and Learn can say how much is known.
 *
 * What is tested is the words, the chords, or both (`DrillWhat`); each is kept apart, since knowing a
 * verse's words says nothing about its changes.
 */

export type HideLevel = 'none' | 'some' | 'initials' | 'all';

/** A word of a lyric line as Read through shows it. `hint` is what shows while it's hidden. */
export interface ShownWord {
  text: string;
  hidden: boolean;
  hint: string;
}

/** A small, stable hash of a string. */
function hash(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h;
}

/** A blank as long as the word, so the line keeps its shape. */
function blank(word: string): string {
  return '_'.repeat(Math.max(2, Math.min(12, word.replace(/[^\p{L}\p{N}']/gu, '').length)));
}

/**
 * The words of a line with some hidden for `level`. With `some`, about half the words are hidden,
 * which half chosen by `seed` (so "Mix up" can hide others) and never the first word, which is the cue
 * to the rest. Punctuation stays as it is.
 */
export function hideWords(text: string, level: HideLevel, seed: number): ShownWord[] {
  const words = text.split(/\s+/).filter(Boolean);
  return words.map((word, i) => {
    const hidden = level === 'all' || level === 'initials' || (level === 'some' && i > 0 && hash(`${seed}:${i}:${word}`) % 2 === 0);
    if (!hidden || !/[\p{L}\p{N}]/u.test(word)) return { text: word, hidden: false, hint: word };
    if (level === 'initials') {
      const m = /^([^\p{L}\p{N}]*)([\p{L}\p{N}])(.*?)([^\p{L}\p{N}']*)$/u.exec(word);
      if (m) return { text: word, hidden: true, hint: m[1] + m[2] + '_'.repeat(m[3].length) + m[4] };
    }
    return { text: word, hidden: true, hint: blank(word) };
  });
}

// ==== Line by line ====

export type DrillWhat = 'words' | 'chords' | 'both';

/** One line to ask for: its line number in the lyrics, the line, and what comes before it as a cue. */
export interface DrillLine {
  index: number;
  raw: string;
  /** The section it's in ("Chorus"), if any. */
  section: string | null;
  /** The sung line before it in the same section, or null when it starts one. */
  cue: string | null;
}

/**
 * Every line there is to learn, in order, with its cue. With `what` 'chords', only lines that have
 * chords; with 'words', only lines that have words (a line of chords alone, for an intro, has nothing
 * to sing back).
 */
export function drillLines(lyrics: string, what: DrillWhat): DrillLine[] {
  const out: DrillLine[] = [];
  let section: string | null = null;
  let cue: string | null = null;
  const lettered = letteredSections(lyrics);
  lyrics.split('\n').forEach((raw, index) => {
    const line = parseLine(raw, lettered);
    if (line.kind === 'section') {
      section = line.name;
      cue = null;
      return;
    }
    if (line.kind !== 'lyric') return;
    const hasChords = line.segments.some((s) => s.chord);
    const hasWords = line.segments.some((s) => s.text.trim());
    if (what === 'chords' ? hasChords : what === 'words' ? hasWords : true) out.push({ index, raw, section, cue });
    cue = raw;
  });
  return out;
}

/** The id a line's results are kept under: what was tested and the line's text. */
export function recallId(raw: string, what: DrillWhat): string {
  return `${what}:${hash(raw.trim()).toString(36)}`;
}

/** A run through the lines: which are still to come (positions in the line list), and how it's gone. */
export interface Drill {
  queue: number[];
  /** Lines answered, in order, with whether they were got. A line asked again appears again. */
  answers: { line: number; right: boolean }[];
}

/** How many lines later a missed line comes round again. */
export const ASK_AGAIN_AFTER = 3;
/** A line missed this many times in one run isn't asked again in it. */
const MOST_TRIES = 3;

/** A run through `count` lines in order, or just the ones listed in `only`. */
export function startDrill(count: number, only?: readonly number[]): Drill {
  const queue = only ? [...only] : Array.from({ length: count }, (_, i) => i);
  return { queue, answers: [] };
}

/** Answers the line at the front: a missed line goes back in a few lines on, up to a few times. */
export function answerDrill(d: Drill, right: boolean): Drill {
  const [line, ...rest] = d.queue;
  if (line === undefined) return d;
  const answers = [...d.answers, { line, right }];
  const tries = answers.filter((a) => a.line === line).length;
  if (right || tries >= MOST_TRIES) return { queue: rest, answers };
  const at = Math.min(ASK_AGAIN_AFTER - 1, rest.length);
  return { queue: [...rest.slice(0, at), line, ...rest.slice(at)], answers };
}

/** The lines missed in a run and never got afterward in it, in song order. */
export function stillMissed(d: Drill): number[] {
  const last = new Map<number, boolean>();
  for (const a of d.answers) last.set(a.line, a.right);
  return [...last].filter(([, right]) => !right).map(([line]) => line).sort((a, b) => a - b);
}

/** How a run went: lines got on the first try, and lines asked. */
export function drillScore(d: Drill): { firstTry: number; asked: number } {
  const first = new Map<number, boolean>();
  for (const a of d.answers) if (!first.has(a.line)) first.set(a.line, a.right);
  return { firstTry: [...first.values()].filter(Boolean).length, asked: first.size };
}

// ==== What's known, kept on the song ====

function touched(song: Song, now: Date): Song {
  return { ...song, updatedAt: now.toISOString() };
}

/** Records an answer: right adds to the line's run of right answers, missed starts it again. */
export function recordRecall(song: Song, raw: string, what: DrillWhat, right: boolean, now: Date): Song {
  const id = recallId(raw, what);
  const list = song.recall ?? [];
  const old = list.find((r) => r.id === id);
  const entry: LineRecall = { id, streak: right ? (old?.streak ?? 0) + 1 : 0, at: now.toISOString() };
  return touched({ ...song, recall: [...list.filter((r) => r.id !== id), entry] }, now);
}

/** Lines got right the last time they were asked, out of the lines there are to know. */
export function readiness(song: Song, what: DrillWhat): { known: number; total: number } {
  const lines = drillLines(song.lyrics, what);
  const byId = new Map((song.recall ?? []).map((r) => [r.id, r]));
  const known = lines.filter((l) => (byId.get(recallId(l.raw, what))?.streak ?? 0) > 0).length;
  return { known, total: lines.length };
}

/** Positions (in `drillLines`) of the lines not got right the last time, or never asked. */
export function linesToGoOver(song: Song, what: DrillWhat): number[] {
  const byId = new Map((song.recall ?? []).map((r) => [r.id, r]));
  return drillLines(song.lyrics, what)
    .map((l, i) => ((byId.get(recallId(l.raw, what))?.streak ?? 0) > 0 ? -1 : i))
    .filter((i) => i >= 0);
}

/**
 * What's known, carried over to the lines as they read now: `before` and `after` are the lyrics'
 * lines, one for one. A line's results are kept under its text (`recallId`), chords included, so
 * changing every chord at once would otherwise leave them all behind for `pruneRecall` to forget.
 */
function recallCarried(recall: readonly LineRecall[], before: readonly string[], after: readonly string[]): LineRecall[] {
  const moved = new Map<string, string>();
  before.forEach((raw, i) => {
    if (after[i] === undefined || raw.trim() === after[i].trim()) return;
    for (const what of ['words', 'chords', 'both'] as const) moved.set(recallId(raw, what), recallId(after[i], what));
  });
  const byId = new Map<string, LineRecall>();
  for (const r of recall) {
    const id = moved.get(r.id) ?? r.id;
    const other = byId.get(id);
    // Two lines that now read the same share one result: the later of the two.
    if (!other || r.at > other.at) byId.set(id, { ...r, id });
  }
  return [...byId.values()];
}

/**
 * The song moved by `steps` semitones (negative is down): every chord in the lyrics and the key
 * (`transposeLyrics`, `transposeKey`), and with them everything filed under a line's text, which
 * changes with its chords: the other versions of lines (`withAlternateLines`), themselves moved too,
 * and what's been learned (`Song.recall`). The drafts of the lyrics move too, so using one later
 * doesn't bring back the old key. The copies in History and the versions saved under a name stay as
 * they were: each is a record of the lyrics at a time, never edited. The same song when there is
 * nothing to move.
 */
export function transposeSong(song: Song, steps: number, now: Date): Song {
  const key = transposeKey(song.key, steps);
  // Everything is spelled as the lyrics are, so a line's versions still match it; a draft goes by its own chords when the lyrics have none.
  const move = (text: string, near = text) => transposeLyrics(text, steps, key, lyricsHaveChords(song.lyrics) ? song.lyrics : text, near);
  const lyrics = move(song.lyrics);
  const at = now.toISOString();
  const drafts = song.drafts?.map((d) => {
    const moved = move(d.lyrics);
    return moved === d.lyrics ? d : { ...d, lyrics: moved, updatedAt: at };
  });
  const draftsMoved = !!drafts && drafts.some((d, i) => d !== song.drafts![i]);
  if (lyrics === song.lyrics && key === song.key && !draftsMoved) return song;
  const next = withAlternateLines({ ...song, lyrics, key, ...(draftsMoved ? { drafts } : {}) }, move);
  const recall = song.recall?.length ? recallCarried(song.recall, song.lyrics.split('\n'), lyrics.split('\n')) : null;
  return touched(recall ? { ...next, recall } : next, now);
}

/** Forgets what's known for the lines no longer in the lyrics, so `recall` doesn't grow forever. */
export function pruneRecall(song: Song, now: Date): Song {
  if (!song.recall?.length) return song;
  const live = new Set<string>();
  for (const what of ['words', 'chords', 'both'] as const) for (const l of drillLines(song.lyrics, what)) live.add(recallId(l.raw, what));
  const kept = song.recall.filter((r) => live.has(r.id));
  if (kept.length === song.recall.length) return song;
  const { recall: _old, ...rest } = song;
  return touched(kept.length > 0 ? { ...rest, recall: kept } : rest, now);
}

/** A line's words with chords out, for showing as a cue or the answer. */
export function lineWords(raw: string): string {
  return stripChords(raw).replace(/\s+/g, ' ').trim();
}

/** A piece of a lyric line as Learn lays it out: one word (with the space after it) and the chords over it. */
export interface LearnPiece {
  chords: string[];
  text: string;
  /** Which word of the line this is, counted as `hideWords` counts them, or null for chords between words. */
  word: number | null;
}

/**
 * A lyric line cut into words, each carrying the chords that fall on it, so a hidden word hides as a
 * whole even when a chord sits in its middle ("beau[G]tiful"). Chords that fall between words, after the
 * last one, or on a line with no words, are pieces of their own.
 */
export function learnPieces(raw: string, lettered: boolean): LearnPiece[] {
  const line = parseLine(raw, lettered);
  if (line.kind !== 'lyric') return [];
  let text = '';
  const marks: { at: number; chord: string }[] = [];
  for (const seg of line.segments) {
    if (seg.chord) marks.push({ at: text.length, chord: seg.chord });
    text += seg.text;
  }
  const out: LearnPiece[] = [];
  const words = [...text.matchAll(/(\S+)\s*/g)];
  let m = 0;
  const loose = (before: number) => {
    const chords: string[] = [];
    while (m < marks.length && marks[m].at < before) chords.push(marks[m++].chord);
    if (chords.length > 0) out.push({ chords, text: '', word: null });
  };
  words.forEach((w, n) => {
    const start = w.index ?? 0;
    // A chord in the gap before a word (past the first) falls between words, on its own.
    if (n > 0) loose(start);
    const chords: string[] = [];
    while (m < marks.length && marks[m].at < start + w[1].length) chords.push(marks[m++].chord);
    out.push({ chords, text: w[0], word: n });
  });
  loose(Infinity);
  return out;
}
