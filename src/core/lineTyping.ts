import { alternatesFor, lineKey } from './alternates';
import { brackets, isChordMark, letteredSections, parseLine } from './chords';
import { lyricBlocks, normal, withoutNumber } from './follow';
import { keyChangeLine } from './keyChanges';
import { caretAfter } from './mergeText';
import { distance, fieldChange } from './textEdit';
import type { SoundMark } from './soundMarks';
import type { Song } from './types';

/**
 * Typing on the lyrics page itself (src/ui/song/useLineTyping.ts): a line is typed as its words alone, with its chords
 * still drawn over them, while the lyrics go on holding the chords in brackets ("[G]Leave the porch light"). This
 * takes a line apart into its words and where its chords fall, works out what an edit to the words does to the
 * chords, and puts it back together. A place in a line is always `at`, a number of characters of its words.
 */

export interface PlacedChord {
  /** How many of the line's words' characters come before it. */
  at: number;
  /** As written, brackets included. */
  mark: string;
}

export interface LineParts {
  kind: 'section' | 'key' | 'lyric' | 'blank';
  /** What's typed: a line's words, or a section's name. Empty for a key change, which isn't typed in. */
  words: string;
  chords: PlacedChord[];
}

/** Where the caret is: a line of the lyrics, and a place in its words. */
export interface LineCaret {
  line: number;
  at: number;
}

/** What an edit made of the lyrics, and where the caret goes. `kept` is the line that goes on from the one that was typed in. */
export interface LineEdit extends LineCaret {
  lyrics: string;
  kept: number;
}

/** A line taken apart. `lettered` is `letteredSections` of the lyrics it's in. */
export function lineParts(raw: string, lettered: boolean): LineParts {
  const line = parseLine(raw, lettered);
  if (line.kind === 'section') return { kind: 'section', words: line.name, chords: [] };
  if (line.kind === 'key') return { kind: 'key', words: '', chords: [] };
  const chords: PlacedChord[] = [];
  let words = '';
  let last = 0;
  const re = brackets();
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    if (!isChordMark(m[1])) continue;
    words += raw.slice(last, m.index);
    chords.push({ at: words.length, mark: m[0] });
    last = m.index + m[0].length;
  }
  return { kind: line.kind, words: words + raw.slice(last), chords };
}

/** A line of words with its chords put back in front of what they fall on. */
export function lineOf(words: string, chords: readonly PlacedChord[]): string {
  let out = '';
  let last = 0;
  for (const c of chords) {
    out += words.slice(last, c.at) + c.mark;
    last = c.at;
  }
  return out + words.slice(last);
}

const isSpace = (ch: string | undefined) => ch === undefined || /\s/.test(ch);
const hasWord = (words: string) => /\S/.test(words);

// ==== the caret ====

/** Where a character of the lyrics (`cursor`) is, as a line and a place in its words. Inside a chord's brackets it's where the chord is. */
export function caretIn(lyrics: string, cursor: number): LineCaret {
  const at = Math.max(0, Math.min(cursor, lyrics.length));
  const start = lyrics.lastIndexOf('\n', at - 1) + 1;
  const line = lyrics.slice(0, start).split('\n').length - 1;
  const raw = lyrics.split('\n')[line];
  const parts = lineParts(raw, letteredSections(lyrics));
  const col = at - start;
  if (parts.kind === 'section') return { line, at: Math.max(0, Math.min(col - raw.indexOf(parts.words), parts.words.length)) };
  if (parts.kind === 'key') return { line, at: 0 };
  return { line, at: inWords(parts, col) };
}

/** Where a character of a line as it's written is in its words. */
function inWords(parts: LineParts, col: number): number {
  let gone = 0;
  for (const c of parts.chords) {
    const from = c.at + gone;
    if (col <= from) break;
    gone += Math.min(col - from, c.mark.length);
  }
  return col - gone;
}

/** A line's marks (src/core/soundMarks.ts, which finds them in the line as it's written) as places in its words. */
export function marksInWords(raw: string, marks: readonly SoundMark[], lettered: boolean): SoundMark[] {
  const parts = lineParts(raw, lettered);
  return marks.map((m) => ({ ...m, pieces: m.pieces.map((p) => ({ from: inWords(parts, p.from), to: inWords(parts, p.to) })) }));
}

/**
 * The character of the lyrics a caret is at, for what goes in there. In front of a chord that's over a word, so the
 * chord stays with its word; after one with no word under it yet, so what's typed goes under the chord.
 */
export function cursorOf(lyrics: string, caret: LineCaret): number {
  const lines = lyrics.split('\n');
  const line = Math.max(0, Math.min(caret.line, lines.length - 1));
  const start = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
  const parts = lineParts(lines[line], letteredSections(lyrics));
  if (parts.kind === 'section') return start + lines[line].indexOf(parts.words) + Math.max(0, Math.min(caret.at, parts.words.length));
  if (parts.kind === 'key') return start + lines[line].length;
  const at = Math.max(0, Math.min(caret.at, parts.words.length));
  const stays = isSpace(parts.words[at]);
  return start + at + parts.chords.reduce((n, c) => n + (c.at < at || (c.at === at && stays) ? c.mark.length : 0), 0);
}

/** The lines the caret can be on, in order: not a key change, nor the blank lines that end a section, which are drawn as the gap after it. */
export function typedLines(lyrics: string): number[] {
  const lettered = letteredSections(lyrics);
  const kinds = lyrics.split('\n').map((raw) => parseLine(raw, lettered).kind);
  const out: number[] = [];
  let ends = true;
  for (let i = kinds.length - 1; i >= 0; i--) {
    if (kinds[i] === 'section') ends = true;
    else if (kinds[i] !== 'blank') ends = false;
    if (kinds[i] !== 'key' && !(kinds[i] === 'blank' && ends)) out.push(i);
  }
  return out.reverse();
}

/** The caret on the next line up or down (`by` -1 or 1), as far along as it was, or null at the first or last. */
export function caretBeside(lyrics: string, caret: LineCaret, by: -1 | 1, at = caret.at): LineCaret | null {
  const lines = typedLines(lyrics);
  const line = by < 0 ? lines.filter((l) => l < caret.line).pop() : lines.find((l) => l > caret.line);
  if (line === undefined) return null;
  return { line, at: Math.min(at, lineParts(lyrics.split('\n')[line], letteredSections(lyrics)).words.length) };
}

/** The caret after something other than typing changed the lyrics (Undo, a tool, another device): in the same line, wherever that went. */
export function caretKept(from: string, to: string, caret: LineCaret): LineCaret {
  return from === to ? caret : caretIn(to, caretAfter(from, to, cursorOf(from, caret)));
}

// ==== typing ====

/** What the field held: the words of `count` lines from `line` on, a line break between them. It holds one, until a line break is typed. */
export interface FieldBase {
  line: number;
  text: string;
}

/**
 * Which of `bases` a field reporting `next` was typed into, newest first. Moving to another line gives the field that
 * line's words, but a key pressed meanwhile reports the words it held before.
 */
export function baseOf(bases: readonly FieldBase[], next: string): number {
  let best = 0;
  bases.forEach((b, i) => {
    if (distance(b.text, next) < distance(bases[best].text, next)) best = i;
  });
  return best;
}

/**
 * The chords after the words between `from` and `to` became `insert`. A chord goes with the word it's over: words
 * typed in front of that word push it along, and a letter added to the word's own start doesn't. `run` is where
 * this stretch of typing began, which tells the two apart once a space ends the new word. A chord goes when its word does,
 * and the caret goes back past where it was.
 */
export function chordsAfter(old: string, chords: readonly PlacedChord[], change: { from: number; to: number; insert: string }, run: number): PlacedChord[] {
  const { from, to, insert } = change;
  const by = insert.length - (to - from);
  const beforeWord = !isSpace(old[to]);
  const ended = insert !== '' && isSpace(insert[insert.length - 1]);
  const out: PlacedChord[] = [];
  const left = (c: PlacedChord) => c.at <= from;
  for (const c of chords) {
    if (c.at > to) out.push({ ...c, at: c.at + by });
    else if (from === to) {
      // Typed at the chord, or just after a word typed in front of it.
      const pushed = beforeWord && ended && (c.at === from || (c.at === run && c.at < from && hasNoSpace(old.slice(c.at, from))));
      out.push(pushed ? { ...c, at: from + insert.length } : c);
    } else if (left(c)) {
      // The word after it has a chord of its own, which moves up to where this one's word was.
      const taken = c.at === from && insert === '' && beforeWord && chords.some((o) => o.at === to);
      if (!taken) out.push(c);
    } else if (insert !== '') {
      let at = c.at === to ? from + insert.length : Math.min(c.at, from + insert.length);
      if (c.at < to) while (at > from && !isSpace(insert[at - from - 1])) at--;
      out.push({ ...c, at });
    } else if (c.at === to && beforeWord) out.push({ ...c, at: from });
  }
  return out;
}

const hasNoSpace = (text: string) => !/\s/.test(text);

/**
 * The lyrics after the field, which held `base`, reported `next`. `selectionEnd` is where its selection ended before
 * that, and `run` where this stretch of typing began, both counted in what it held. A line break makes a line of its own, and what's typed as
 * a chord ("[G]") or a heading ("[Verse]") becomes one. For a section's name, see `renameSection`.
 */
export function typeInto(lyrics: string, base: FieldBase, next: string, selectionEnd: number, run: number): LineEdit {
  const lines = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  const held = base.text.split('\n');
  const old = lines.slice(base.line, base.line + held.length).map((raw, i) => asHeld(lineParts(raw, lettered), held[i]));
  const words = old.map((p) => p.words).join('\n');
  const change = fieldChange(words, next, Math.min(selectionEnd, words.length));
  let from = 0;
  const chords = old.flatMap((p) => {
    const start = from;
    from += p.words.length + 1;
    return p.chords.map((c) => ({ ...c, at: c.at + start }));
  });
  const after = chordsAfter(words, chords, change, run);
  const caret = change.from + change.insert.length;
  let start = 0;
  let to: LineCaret = { line: base.line, at: caret };
  const made = next.split('\n').map((text, i, all) => {
    const end = start + text.length;
    const mine = after.filter((c) => c.at >= start && c.at <= end).map((c) => ({ ...c, at: c.at - start }));
    // Return between two words: the space that was between them isn't left at a line's end or start.
    const split = (change.insert === '\n' || held.length > 1) && hasWord(text);
    const lead = split && i > 0 ? text.length - text.trimStart().length : 0;
    const line = split && i + 1 < all.length ? text.trimEnd().slice(lead) : text.slice(lead);
    const within = (at: number) => Math.max(0, Math.min(at - lead, line.length));
    if (caret >= start && caret <= end) to = { line: base.line + i, at: within(caret - start) };
    start = end + 1;
    return { text: line, raw: lineOf(line, mine.map((c) => ({ ...c, at: within(c.at) }))) };
  });
  const out = [...lines.slice(0, base.line), ...made.map((m) => m.raw), ...lines.slice(base.line + held.length)].join('\n');
  // A chord or a heading typed in brackets is read as one from here on, so the caret is counted again.
  const { text, raw } = made[to.line - base.line];
  return { lyrics: out, line: to.line, at: caretAgain(text, lineParts(raw, letteredSections(out)), to.at), kept: base.line };
}

/** The line as the field holds it (`text`): with the space Return took off it, until the field is given the line without. Any other difference is another device's, whose words stand. */
function asHeld(parts: LineParts, text: string): LineParts {
  if (text === parts.words || text.trim() !== parts.words.trim()) return parts;
  const lead = text.length - text.trimStart().length - (parts.words.length - parts.words.trimStart().length);
  return { ...parts, words: text, chords: parts.chords.map((c) => ({ ...c, at: Math.max(0, c.at + lead) })) };
}

/** Where a caret at `at` in `text` is once `text` is read as `parts`: chords and a heading's brackets no longer count. */
function caretAgain(text: string, parts: LineParts, at: number): number {
  if (text === parts.words) return at;
  if (parts.kind === 'section') return parts.words.length;
  let gone = 0;
  const re = brackets();
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (isChordMark(m[1]) && m.index < at) gone += Math.min(at - m.index, m[0].length);
  }
  return Math.max(0, Math.min(at - gone, parts.words.length));
}

/**
 * Delete pressed with the caret at the start of `line`: the line joins the one above, a space between them, and their
 * chords stay over their words. An empty line, or a key change or blank line above, is taken out, and a line with chords and
 * no words loses its last chord first. Null when there's nothing to join: the first line, one under a section's name, or the
 * name itself.
 */
export function joinAbove(lyrics: string, line: number): LineEdit | null {
  const lines = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  const mine = lineParts(lines[line] ?? '', lettered);
  if (mine.kind === 'lyric' && !hasWord(mine.words) && mine.chords.length > 0) {
    const chords = mine.chords.slice(0, -1);
    const words = mine.words.slice(0, chords.length > 0 ? chords[chords.length - 1].at : 0);
    lines[line] = lineOf(words, chords);
    return { lyrics: lines.join('\n'), line, at: words.length, kept: line };
  }
  if (line <= 0 || line >= lines.length || mine.kind === 'section') return null;
  const above = lineParts(lines[line - 1], lettered);
  const without = (i: number) => [...lines.slice(0, i), ...lines.slice(i + 1)].join('\n');
  if (above.kind === 'blank' || above.kind === 'key') return { lyrics: without(line - 1), line: line - 1, at: 0, kept: line - 1 };
  if (!hasWord(mine.words)) return { lyrics: without(line), line: line - 1, at: above.words.length, kept: line - 1 };
  if (above.kind === 'section') return null;
  const gap = /\s$/.test(above.words) || above.words === '' ? '' : ' ';
  const from = above.words.length + gap.length;
  lines[line - 1] = lineOf(above.words + gap + mine.words, [...above.chords, ...mine.chords.map((c) => ({ ...c, at: c.at + from }))]);
  lines.splice(line, 1);
  return { lyrics: lines.join('\n'), line: line - 1, at: from, kept: line - 1 };
}

/** An empty line under a section's name (or any line) with the caret on it; the one already there is used. */
export function lineBelow(lyrics: string, line: number): LineEdit {
  const lines = lyrics.split('\n');
  if (lines[line + 1] !== '') lines.splice(line + 1, 0, '');
  return { lyrics: lines.join('\n'), line: line + 1, at: 0, kept: line };
}

/**
 * The section on `line` renamed, or its heading taken out when the name is empty. A name that reads as a chord ("C") gets a colon, or its
 * heading would turn into that chord.
 */
export function renameSection(lyrics: string, line: number, name: string): string {
  const lines = lyrics.split('\n');
  if (lines[line] === undefined || lineParts(lines[line], letteredSections(lyrics)).kind !== 'section') return lyrics;
  const clean = name.replace(/[\[\]\n]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return [...lines.slice(0, line), ...lines.slice(line + 1)].join('\n');
  lines[line] = `[${clean}]`;
  const next = lines.join('\n');
  if (parseLine(lines[line], letteredSections(next)).kind === 'section') return next;
  lines[line] = `[${clean}:]`;
  return lines.join('\n');
}

/**
 * What a section added from the bar is called: its name, or its next number ("Verse 2") when there's one already. A second heading of
 * the same name with nothing under it repeats the first (src/core/repeats.ts), which the bar has buttons of its own for.
 */
export function newSectionName(lyrics: string, name: string): string {
  const same = lyricBlocks(lyrics).filter((b) => withoutNumber(b.name) === withoutNumber(name));
  if (same.length === 0) return name;
  return `${name} ${Math.max(...same.map((b) => Number(/\d+$/.exec(normal(b.name))?.[0] ?? 1))) + 1}`;
}

/**
 * A section added from the bar, with an empty line under it for the caret. It goes after the section the caret is in, or on the caret's own line
 * when that's empty. With the caret at the start of a line of words, or on the empty line above some, it's put over them, which is how
 * lyrics with no headings yet get them. One that `repeats` another (src/core/repeats.ts) has nothing under it, so the caret is left on its name.
 */
export function addSection(lyrics: string, caret: LineCaret, name: string, repeats = false): LineEdit {
  const lines = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  const kindOf = (i: number) => (lines[i] === undefined ? 'none' : lineParts(lines[i], lettered).kind);
  const heading = `[${name}]`;
  const under = repeats ? [] : [''];
  const made = (all: string[], line: number): LineEdit => ({ lyrics: all.join('\n'), ...(repeats ? { line, at: name.length } : { line: line + 1, at: 0 }), kept: caret.line });
  const over = kindOf(caret.line + 1) === 'lyric';
  if (kindOf(caret.line) === 'blank' && !(repeats && over)) return made([...lines.slice(0, caret.line), heading, ...(over ? [] : under), ...lines.slice(caret.line + 1)], caret.line);
  if (kindOf(caret.line) === 'lyric' && caret.at === 0 && !repeats) return made([...lines.slice(0, caret.line), heading, ...lines.slice(caret.line)], caret.line);
  const blocks = lyricBlocks(lyrics);
  const end = blocks.find((b) => b.heading > caret.line)?.heading ?? lines.length;
  let last = end;
  while (last > 0 && kindOf(last - 1) === 'blank') last--;
  // Sections are kept as far apart as they are: with a blank line between them, or none.
  const spaced = blocks.some((b) => b.heading > 0 && kindOf(b.heading - 1) === 'blank');
  const gap = end < lines.length ? lines.slice(last, end) : spaced ? [''] : [];
  return made([...lines.slice(0, last), ...gap, heading, ...under, ...(end < lines.length ? [...gap, ...lines.slice(end)] : [])], last + gap.length);
}

/** A key change from the caret's line on: over the line, or under it when it's a section's name, whose key its lines start in. */
export function addKeyChange(lyrics: string, caret: LineCaret, key: string): LineEdit {
  const lines = lyrics.split('\n');
  const named = lineParts(lines[caret.line], letteredSections(lyrics)).kind === 'section';
  lines.splice(caret.line + (named ? 1 : 0), 0, keyChangeLine(key));
  return { lyrics: lines.join('\n'), line: caret.line + (named ? 0 : 1), at: caret.at, kept: caret.line + (named ? 0 : 1) };
}

// ==== chords ====

/**
 * Where a chord tapped in the bar goes for a caret at `at`: over the word the caret is in or just after. After a space, or on an
 * empty line, it goes at the caret, for the word typed next.
 */
export function chordPlace(words: string, at: number): number {
  let place = Math.max(0, Math.min(at, words.length));
  while (place > 0 && !isSpace(words[place - 1])) place--;
  return place;
}

/** The chord over the word at the caret, as written without its brackets, or null. */
export function chordOver(lyrics: string, caret: LineCaret): string | null {
  const parts = lineParts(lyrics.split('\n')[caret.line] ?? '', letteredSections(lyrics));
  const place = chordPlace(parts.words, caret.at);
  return parts.chords.find((c) => c.at === place)?.mark.slice(1, -1).trim() ?? null;
}

/**
 * A chord put over the word at the caret, in place of one already there; null takes it off. On a line of only chords it goes after
 * the last of them. The caret stays on its word. A section's name or a key change takes none.
 */
export function chordAtCaret(lyrics: string, caret: LineCaret, chord: string | null): LineEdit {
  const lines = lyrics.split('\n');
  const parts = lineParts(lines[caret.line] ?? '', letteredSections(lyrics));
  const same = { lyrics, ...caret, kept: caret.line };
  if (parts.kind === 'section' || parts.kind === 'key') return same;
  const mark = chord === null ? null : `[${chord.trim()}]`;
  if (mark && !hasWord(parts.words) && parts.chords.length > 0) {
    const words = `${parts.words.slice(0, parts.chords[parts.chords.length - 1].at)} `;
    lines[caret.line] = lineOf(words, [...parts.chords, { at: words.length, mark }]);
    return { ...same, lyrics: lines.join('\n'), at: words.length };
  }
  const place = chordPlace(parts.words, caret.at);
  const chords = parts.chords.filter((c) => c.at !== place);
  if (mark) chords.push({ at: place, mark });
  lines[caret.line] = lineOf(parts.words, chords.sort((a, b) => a.at - b.at));
  return { ...same, lyrics: lines.join('\n') };
}

// ==== the line's other versions ====

/**
 * The versions of a line (src/core/alternates.ts) kept with it while it's typed in: they find their line by its text, so
 * each letter would leave them behind. `id` is the versions the line had when the caret came to it. They stay where they are while
 * another line still has the old text, while the line is empty, or when the new text has versions of its own.
 */
export function withVersionsOf(song: Song, id: string | null, line: number): Song {
  const set = id === null ? undefined : song.alternates?.find((a) => a.id === id);
  const lines = song.lyrics.split('\n');
  const key = lineKey(lines[line] ?? '');
  if (!set || !key || set.line === key || lines.some((l) => lineKey(l) === set.line) || alternatesFor(song, key)) return song;
  return { ...song, alternates: song.alternates!.map((a) => (a.id === id ? { ...a, line: key } : a)) };
}
