import { degreeOffset, HOME_EACH, resolution, semitonesOf, type EarMode, type Scale } from './ear';

/**
 * Ear training's answers drawn as a staircase: each step of the key is a bar, taller the higher it sounds, so how far
 * apart two are is something to see (src/ui/ear/Stairs.tsx draws it). What doesn't have a bar of its own (a note or chord
 * outside the key, a second chord on the same number) floats over the stairs where it belongs.
 */

export interface Stair {
  /** The answer it is. */
  label: string;
  /** Semitones above the lower 1; the 1 at the top of the scale is 12. */
  semitones: number;
  /** Whether it's one of the answers now. The others hold their place, faint. */
  asked: boolean;
  /** A tile over the stairs rather than a bar standing on the floor. */
  floating: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Stairs {
  steps: Stair[];
  height: number;
}

/** Between two bars, and between a floating tile and what's under it. */
const GAP = 6;
/** The lower 1's height, and how much taller each half step is. */
const FIRST = 74;
const HALF_STEP = 11;
/** A floating tile. */
export const TILE = { width: 38, height: 44 };
/** The least height, which has room over the upper 1 for the ball. */
const LEAST = 232;
/** Kept over the highest step for the ball that walks home (notes only). */
const BALL_ROOM = 20;
/** How far outside a step a tap still counts as on it: the bars are narrow, and the gaps between them aren't misses. */
const REACH = 22;

/** The key's own notes and chords, which have a bar each. */
export const COLUMNS: Record<EarMode, Record<Scale, readonly string[]>> = {
  notes: { major: ['1', '2', '3', '4', '5', '6', '7'], minor: ['1', '2', 'b3', '4', '5', 'b6', 'b7'] },
  chords: { major: ['1', '2m', '3m', '4', '5', '6m', '7dim'], minor: ['1m', '2dim', 'b3', '4m', '5m', 'b6', 'b7'] },
};

const barTop = (semitones: number, height: number) => height - FIRST - semitones * HALF_STEP;

/**
 * The staircase for `choices`, `width` points across. Its height doesn't depend on the width, so nothing moves when that's
 * measured. `snug` leaves out the empty space over the highest step, for a run of chords, whose own row over the stairs
 * keeps room for the ones missed (`Slots`, src/ui/ear/parts.tsx). Notes keep it: the ball hops there.
 */
export function stairsFor(mode: EarMode, scale: Scale, choices: readonly string[], width: number, snug: boolean): Stairs {
  const bars = COLUMNS[mode][scale].map((label) => ({ label, semitones: semitonesOf(label), asked: choices.includes(label) }));
  // Notes have the 1 at the top too, where a tune going up comes home. Either one answers "1".
  if (mode === 'notes') bars.push({ label: '1', semitones: 12, asked: choices.includes('1') });
  const pitch = (width + GAP) / bars.length;
  const tileW = Math.max(0, Math.min(TILE.width, pitch - 4));

  /** Each tile's middle, in bars from the left, and how high its bottom is over the floor. */
  const tiles: { label: string; semitones: number; at: number; bottom: number }[] = [];
  const over = choices.filter((l) => !bars.some((b) => b.label === l)).sort((a, b) => semitonesOf(a) - semitonesOf(b));
  for (const label of over) {
    const semitones = semitonesOf(label);
    const own = bars.findIndex((b) => b.semitones === semitones);
    const above = bars.findIndex((b) => b.semitones > semitones);
    // Over the bar with its number, or between the two it sounds between; past the last bar, at the right edge.
    const at = own >= 0 ? own : above > 0 ? above - 0.5 : bars.length - 1;
    const under = bars.filter((_, i) => Math.abs(i - at) < 1);
    let bottom = Math.max(...under.map((b) => FIRST + b.semitones * HALF_STEP)) + GAP;
    // Clear of the tiles already there: over the lowest one it would touch, and again until there's none.
    for (;;) {
      const hit = tiles.find((t) => Math.abs(t.at - at) < 1 && bottom < t.bottom + TILE.height + GAP && t.bottom < bottom + TILE.height + GAP);
      if (!hit) break;
      bottom = hit.bottom + TILE.height + GAP;
    }
    tiles.push({ label, semitones, at, bottom });
  }
  const tallest = Math.max(FIRST + bars[bars.length - 1].semitones * HALF_STEP, ...tiles.map((t) => t.bottom + TILE.height));
  const height = Math.max(snug ? 0 : LEAST, tallest + (mode === 'notes' ? BALL_ROOM : 0));
  return {
    height,
    steps: [
      ...bars.map((b, i) => ({ ...b, floating: false, x: i * pitch, y: barTop(b.semitones, height), width: Math.max(0, pitch - GAP), height: FIRST + b.semitones * HALF_STEP })),
      ...tiles.map((t) => ({ label: t.label, semitones: t.semitones, asked: true, floating: true, x: Math.max(0, Math.min(width - tileW, (t.at + 0.5) * pitch - GAP / 2 - tileW / 2)), y: height - t.bottom - TILE.height, width: tileW, height: TILE.height })),
    ],
  };
}

/** How tall the staircase of steps is: its last bar, with the ball standing on it. Less than the key's ever is, which leaves room for the words under it. */
export const STEP_BARS_HEIGHT = FIRST + 12 * HALF_STEP + 16;

/** How many of the steps that staircase shows: all of them would be too narrow for their numbers on a phone. */
export const STEPS_SHOWN = 8;

/** Which steps (from 0) it shows when step `done` of `count` is finished: a few before it, the next one, and what's coming. */
export function stepsShown(count: number, done: number): number[] {
  const n = Math.min(STEPS_SHOWN, count);
  const first = Math.max(0, Math.min(count - n, done - 3));
  return Array.from({ length: n }, (_, i) => first + i);
}

/** The steps of ear training itself as a staircase, for when one is finished: `count` bars rising evenly, as wide and about as tall as the key's (`stairsFor`), whose place they take. */
export function stepBars(count: number, width: number): { x: number; y: number; width: number; height: number }[] {
  const pitch = (width + GAP) / count;
  return Array.from({ length: count }, (_, i) => {
    const tall = FIRST + (count > 1 ? i / (count - 1) : 0) * 12 * HALF_STEP;
    return { x: i * pitch, y: STEP_BARS_HEIGHT - tall, width: Math.max(0, pitch - GAP), height: tall };
  });
}

/** The number, 1 to 7, whose color a step of ear training has (`index` from 0): an eighth is 1 again, as it is in the scale. */
export function numberOfStep(index: number): string {
  return String((index % 7) + 1);
}

/** The step a tap at `x`, `y` means: the nearest, within `REACH`. Null when that one isn't an answer now, or none is near. */
export function stairAt(stairs: Stairs, x: number, y: number): Stair | null {
  let best: Stair | null = null;
  let bestAway = REACH;
  for (const s of stairs.steps) {
    const away = Math.hypot(Math.max(s.x - x, 0, x - (s.x + s.width)), Math.max(s.y - y, 0, y - (s.y + s.height)));
    if (away <= bestAway && (best === null || away < bestAway)) {
      best = s;
      bestAway = away;
    }
  }
  return best?.asked ? best : null;
}

/** The middle of the top of each step the note `label` walks over on its way home (`resolution`), itself first. */
export function wayHome(stairs: Stairs, label: string, scale: Scale): { x: number; y: number }[] {
  const base = 60;
  return resolution(label, base + (degreeOffset(label) ?? 0), scale).midis.flatMap((m) => {
    const s = stairs.steps.find((step) => step.semitones === m - base);
    return s ? [{ x: s.x + s.width / 2, y: s.y }] : [];
  });
}

/** How much of each note's time on the way home the ball rests on its step before it hops to the next. */
const REST = 0.45;
/** How high it rises between two steps. */
const RISE = 22;

/** Where the ball is `at` seconds into the walk home (`resolutionSound`): on each step as its note sounds, with a hop to the next. `still` (Reduce Motion) goes from step to step without the hop. */
export function ballAt(way: readonly { x: number; y: number }[], at: number, still: boolean): { x: number; y: number } {
  'worklet';
  if (way.length === 0) return { x: 0, y: 0 };
  const u = Math.max(0, at / HOME_EACH);
  const i = Math.min(way.length - 1, Math.floor(u));
  const from = way[i];
  const to = way[Math.min(way.length - 1, i + 1)];
  const f = still || i === way.length - 1 ? 0 : Math.max(0, (u - i - REST) / (1 - REST));
  return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f - Math.sin(Math.PI * f) * RISE };
}

/** Seconds from the first note of the walk home to the ball landing on 1. */
export function wayHomeTime(way: readonly unknown[]): number {
  return Math.max(0, way.length - 1) * HOME_EACH;
}

/** The step's number, 1 to 7, whose color a note or a chord has: "b3" and "3m" are 3. */
export function numberOf(label: string): number {
  return Number(/[1-7]/.exec(label)?.[0] ?? 1);
}

/** The note at the bottom of an inversion: "3" for "1/3". Null for a chord on its own root, and for a note. */
export function bassOf(label: string): string | null {
  return label.split('/')[1] ?? null;
}

/**
 * How it's written on a tile: its number, then under it the kind of 7th or sus chord it is ("4" and "maj7", "2m" and "7"),
 * which would be too small to read beside it. Null for the kind of anything else, which goes on one line.
 */
export function tileLines(label: string): { number: string; kind: string | null } {
  const m = /^(b?\d)(⁷|maj7|sus\d)$/.exec(label) ?? /^(b?\dm)(7)$/.exec(label);
  return m ? { number: m[1], kind: m[2] === '⁷' ? '7' : m[2] } : { number: label, kind: null };
}

/** Whether a note or a chord's root is flat, drawn as an outline in its number's color, so it's never taken for the plain one. */
export function isFlat(label: string): boolean {
  return label.startsWith('b');
}
