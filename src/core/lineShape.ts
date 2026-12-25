import { barsLength, barStartAt } from './arrange';
import { caretPlace, samePart, sungLines } from './caretPlace';
import { sound, type Sound } from './ear';
import { lyricBlocks } from './follow';
import type { Section, Song } from './types';
import { lineStresses, lyricWords, wordStresses, type Stress } from './words';
import { LONGEST_BOUNCE, wordsRow } from './wordsRow';

/**
 * The shape of a line, for writing another to the same tune (src/ui/song/ShapeBar.tsx): a block for each syllable of
 * the line it should match, which fill up as the new one is typed. The line to match is the same line of the last
 * section with the same name, so line 2 of Verse 2 goes with line 2 of Verse 1. Where that line was heard in a take
 * (Write down the words), the blocks are as long as its syllables were sung. A rhythm can be tapped instead.
 *
 * It only measures: it never offers a word.
 */

export interface ShapeBlock {
  /** Seconds from the start of the line, or how many syllables in when the shape isn't timed. */
  at: number;
  length: number;
  /** Whether it's a stressed syllable. A tapped one isn't known. */
  stress: Stress;
}

export interface LineShape {
  blocks: ShapeBlock[];
  /** From the start of the first block to the end of the last, in the blocks' own units. */
  span: number;
  /** Whether the blocks are as long as they were sung or tapped, so there's a rhythm to play. */
  timed: boolean;
  /** Song time the line was sung at; null for one nobody was heard singing, and for a tapped rhythm. */
  from: number | null;
}

/** What Shape has for the caret's line. */
export type ShapeFor =
  /** The shape of line `line` (1 first) of the section called `name`. */
  | { kind: 'shape'; name: string; line: number; shape: LineShape }
  /** The section to match has only `lines` lines, and this one is past them. */
  | { kind: 'past'; name: string; lines: number }
  /** No other section of this name has words yet. */
  | { kind: 'only'; name: string }
  /** Not on a line of a section. */
  | { kind: 'none' };

/** The shortest a block is drawn and played, for two words heard at the same moment. */
const LEAST_BLOCK = 0.05;

export function shapeFor(song: Pick<Song, 'lyrics' | 'key' | 'sections' | 'tracks' | 'takes'>, cursor: number): ShapeFor {
  const place = caretPlace(song.lyrics, cursor);
  if (place.block === null || place.nth === null) return { kind: 'none' };
  const blocks = lyricBlocks(song.lyrics);
  const own = blocks[place.block];
  const written = blocks.map((b, i) => ({ b, i, lines: sungLines(song.lyrics, b.heading + 1, b.end) })).filter(({ b, i, lines }) => i !== place.block && lines.length > 0 && samePart(b, own));
  // The nearest one above, as a second verse follows the first, or else the first one below.
  const like = written.filter(({ i }) => i < place.block!).pop() ?? written[0];
  if (!like) return { kind: 'only', name: own.name };
  const index = like.lines[place.nth];
  if (index === undefined) return { kind: 'past', name: like.b.name, lines: like.lines.length };
  return { kind: 'shape', name: like.b.name, line: place.nth + 1, shape: shapeOf(song, index) };
}

/** The shape of line `index` of the lyrics: as it was sung when it was heard, else a block a syllable. */
export function shapeOf(song: Pick<Song, 'lyrics' | 'key' | 'sections' | 'tracks' | 'takes'>, index: number): LineShape {
  const heard = wordsRow(song).find((l) => l.index === index && l.heard);
  if (heard) {
    const from = heard.words[0].at;
    const blocks = heard.words.flatMap((w) => {
      const stresses = lineStresses(w.text);
      const each = Math.max(LEAST_BLOCK, (w.end - w.at) / Math.max(1, stresses.length));
      return stresses.map((stress, i) => ({ at: w.at - from + i * each, length: each, stress }));
    });
    if (blocks.length > 0) return { blocks, span: endOf(blocks), timed: true, from };
  }
  const blocks = lineStresses(song.lyrics.split('\n')[index]).map((stress, at) => ({ at, length: 1, stress }));
  return { blocks, span: Math.max(1, blocks.length), timed: false, from: null };
}

const endOf = (blocks: readonly ShapeBlock[]) => Math.max(...blocks.map((b) => b.at + b.length));

// ==== Tapping one ====

/** The fewest taps that make a rhythm. */
const LEAST_TAPS = 2;
/** Two touches closer than this are one tap. */
const ONE_TAP_MS = 60;
/** How long after the last tap the line is taken to be finished. */
export const TAPPED_AFTER_MS = 1500;

/** `taps` with one made at `now` (both in milliseconds), unless it's the last one landing twice. */
export function withTap(taps: readonly number[], now: number): number[] {
  return taps.length > 0 && now - taps[taps.length - 1] < ONE_TAP_MS ? [...taps] : [...taps, now];
}

/** The rhythm tapped, a block a tap; the last is as long as the middle one of the others. Null for fewer than two taps. */
export function tappedShape(taps: readonly number[]): LineShape | null {
  if (taps.length < LEAST_TAPS) return null;
  const gaps = taps.slice(1).map((t, i) => (t - taps[i]) / 1000);
  const middle = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  const blocks = taps.map((t, i): ShapeBlock => ({ at: (t - taps[0]) / 1000, length: gaps[i] ?? middle, stress: 'unknown' }));
  return { blocks, span: endOf(blocks), timed: true, from: null };
}

// ==== Filling it ====

export interface Filled {
  /** How many of the blocks the line's syllables fill. */
  filled: number;
  /** The blocks under a word stressed on another syllable than the shape is. */
  off: number[];
  /** What it comes to, in words. */
  text: string;
}

/** The line being written over the shape: which blocks it fills, and which words fall wrong on it. */
export function fillShape(shape: LineShape, raw: string): Filled {
  const size = shape.blocks.length;
  const off: number[] = [];
  let wrong = '';
  let at = 0;
  for (const word of lyricWords(raw)) {
    const said = wordStresses(word);
    const under = shape.blocks.slice(at, at + said.length).map((b) => b.stress);
    // Both ways round: a word that's only one syllable, or stressed all through, can be sung either way.
    if (said.some((s, i) => s === 'strong' && under[i] === 'weak') && said.some((s, i) => s === 'weak' && under[i] === 'strong')) {
      under.forEach((_, i) => off.push(at + i));
      wrong ||= word;
    }
    at += said.length;
  }
  const left = size - at;
  const text = wrong
    ? `The stress in "${wrong}" doesn't line up.`
    : at === 0
      ? `${size} ${size === 1 ? 'syllable' : 'syllables'} to fill.`
      : left > 0
        ? `${left} to go.`
        : left < 0
          ? `${-left} too many.`
          : 'It fits.';
  return { filled: Math.min(at, size), off, text };
}

// ==== Hearing it ====

/** What plays on each side of a line in a song with no tempo, in seconds. */
const ROUND_LINE = 0.5;
/** A line ending this close after a bar starts doesn't take that bar in. */
const BAR_SLACK = 0.05;

/** What goes round while Shape plays the line it matches: the whole bars it was sung in, or it and a little each side without a tempo. Null when nobody was heard singing it. */
export function lineLoop(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, shape: LineShape, name: string): Section | null {
  if (shape.from === null) return null;
  const end = shape.from + shape.span;
  const bar = barsLength(song, 1);
  const from = barStartAt(song, shape.from);
  const range = bar === null ? { start: Math.max(0, shape.from - ROUND_LINE), end: end + ROUND_LINE } : { start: from, end: barStartAt(song, Math.max(shape.from, end - BAR_SLACK)) + bar };
  return { id: LINE_LOOP, name, ...range };
}

/** The id of the section a line's loop goes round, so Shape can tell its own from one the page's Loop started. */
export const LINE_LOOP = 'shape-line';

/** One pitch, in the middle of a voice: it's the rhythm that was tapped, not a tune. */
const TAPPED_MIDI = 64;

/** A tapped rhythm on the synth, a note a block. */
export function shapeSound(shape: LineShape): Sound {
  // A little short of the next, so two together are heard as two.
  return sound(shape.blocks.map((b) => ({ midi: TAPPED_MIDI, at: b.at, length: b.length * 0.85, level: 0.7 })));
}

// ==== The ball ====

/**
 * Where the ball is `t` into a timed shape: across it as a share of its span, and how high, 0 on a block and 1 at the
 * top of a hop. It lands on the middle of each block as that syllable starts. Null before the first and after the last.
 */
export function ballOver(shape: LineShape, t: number): { x: number; lift: number; block: number } | null {
  if (!shape.timed || t < 0 || t >= shape.span) return null;
  let i = 0;
  while (i + 1 < shape.blocks.length && shape.blocks[i + 1].at <= t) i++;
  const middle = (b: ShapeBlock) => (b.at + b.length / 2) / shape.span;
  const here = shape.blocks[i];
  const next = shape.blocks[i + 1];
  if (!next) return { x: middle(here), lift: 0, block: i };
  const from = Math.max(here.at, next.at - LONGEST_BOUNCE);
  const u = t <= from ? 0 : (t - from) / (next.at - from);
  return { x: middle(here) + (middle(next) - middle(here)) * u, lift: 4 * u * (1 - u), block: i };
}
