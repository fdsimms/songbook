import { lineKindsOf, lineValueAt, switchValueLine } from './lines';
import type { EffectLineKind, LinePoint, Track, TrackEffects, ValueLine } from './types';

/**
 * The XY pad on a track's panel (src/ui/song/PerformPad.tsx): one finger sets two effect settings at once,
 * and while the song plays with Record on, what it does is written into both effects' lines
 * (src/core/lines.ts). This holds which pairs the pad offers and how a touch becomes points on a line.
 */

export interface PadPair {
  id: string;
  /** The effect the pad's left to right sets, and the one its bottom to top sets. */
  x: EffectLineKind;
  y: EffectLineKind;
  /** What the screens call the pair, and the short name of its left and right effect for a button. */
  name: string;
  short: string;
  /** The words at the pad's left and right edges and at its top. */
  xLow: string;
  xHigh: string;
  yHigh: string;
}

/** Only effects with a line can be written, so the pad pairs those (the filter's resonance has none). */
export const PAD_PAIRS: readonly PadPair[] = [
  { id: 'filter-reverb', x: 'filter', y: 'reverb', name: 'Filter and reverb', short: 'Filter', xLow: 'Dark', xHigh: 'Open', yHigh: 'More reverb' },
  { id: 'distortion-reverb', x: 'distortion', y: 'reverb', name: 'Distortion and reverb', short: 'Distortion', xLow: 'Clean', xHigh: 'Driven', yHigh: 'More reverb' },
  { id: 'echo-reverb', x: 'echo', y: 'reverb', name: 'Echo and reverb', short: 'Echo', xLow: 'Less echo', xHigh: 'More echo', yHigh: 'More reverb' },
];

/** What the screens call an effect on the pad. */
export const PAD_EFFECT_NAME: Partial<Record<EffectLineKind, string>> = { filter: 'Filter', reverb: 'Reverb', distortion: 'Distortion', echo: 'Echo' };

/** The effects of a pair that are off, which have to be on before the pad does anything: their lines are heard only while they are. */
export function padNeeds(track: Pick<Track, 'reference' | 'effects'>, pair: PadPair): EffectLineKind[] {
  const kinds = lineKindsOf(track);
  return [pair.x, pair.y].filter((k) => !kinds.includes(k));
}

/** The change to a track's effects that switches on the ones `padNeeds` names, so the pad can be played without a trip to Effects. */
export function withPadNeedsOn(effects: TrackEffects, needs: readonly EffectLineKind[]): TrackEffects {
  return needs.reduce((e, k) => ({ ...e, [k]: { ...e[k], on: true } }), effects);
}

/** The change to a track's effect lines that switches off the pair's lines (their points are kept), so the pad's own setting is heard. */
export function withPadLinesOff(track: Pick<Track, 'effectLines'>, pair: PadPair): Pick<Track, 'effectLines'> {
  const off = (k: EffectLineKind) => (track.effectLines?.[k] ? { [k]: { ...track.effectLines[k], on: false } } : {});
  return { effectLines: { ...track.effectLines, ...off(pair.x), ...off(pair.y) } };
}

/** Where a touch at `position` of the pad (0 to 1 across, 0 to 1 up) sets the two effects. */
export const padValue = (n: number): number => Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;

/** The change to a track's effects that sets `kind` to `value`: the filter's brightness, or the effect's amount. */
export function withAmount(effects: TrackEffects, kind: EffectLineKind, value: number): TrackEffects {
  if (kind === 'filter') return { ...effects, filter: { ...effects.filter, brightness: value } };
  return { ...effects, [kind]: { ...effects[kind], amount: value } };
}

/** An effect's setting as the pad sets it: the filter's brightness, or the effect's amount. */
export function amountOf(effects: TrackEffects, kind: EffectLineKind): number {
  return kind === 'filter' ? effects.filter.brightness : effects[kind].amount;
}

/** The line to write into, with the track's own line kept, or a new one at the track's setting. */
export function padBase(track: Parameters<typeof switchValueLine>[0], kind: EffectLineKind): ValueLine {
  return switchValueLine(track, kind, true, 0);
}

/** How far a point may be from the straight line between its neighbors and still be left out. */
export const THIN_TOLERANCE = 0.03;

/** The few points that keep the curve of `points` (Ramer-Douglas-Peucker on the value), ends included. */
export function thinned(points: readonly LinePoint[], tolerance = THIN_TOLERANCE): LinePoint[] {
  if (points.length < 3) return [...points];
  const a = points[0];
  const b = points[points.length - 1];
  let worst = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const t = b.at === a.at ? 0 : (points[i].at - a.at) / (b.at - a.at);
    const d = Math.abs(points[i].value - (a.value + (b.value - a.value) * t));
    if (d > worst) {
      worst = d;
      at = i;
    }
  }
  if (worst <= tolerance) return [a, b];
  return [...thinned(points.slice(0, at + 1), tolerance).slice(0, -1), ...thinned(points.slice(at), tolerance)];
}

/** How long a line takes to come back to where it was when the finger lifts, in seconds. */
export const RETURN_SECONDS = 0.5;

const tidy = (p: LinePoint): LinePoint => ({ at: Math.max(0, Math.round(p.at * 100) / 100), value: Math.round(p.value * 100) / 100 });

/**
 * `old` with `written` (what the finger did, in time order) put over the span it covers. `hold`: the line
 * stays where the finger left it, so what was after the span is gone. `return`: the line comes back over
 * `RETURN_SECONDS` to what it was, and what was after the span stays.
 */
export function writeSpan(old: readonly LinePoint[], written: readonly LinePoint[], mode: 'hold' | 'return'): LinePoint[] {
  if (written.length === 0) return [...old];
  const from = written[0].at;
  const last = written[written.length - 1];
  const before = old.filter((p) => p.at < from);
  const start = { at: from, value: lineValueAt(old, from) };
  const kept = [...before, ...(old.length > 0 ? [start] : []), ...written];
  if (mode === 'hold') return dedupe(kept.map(tidy));
  const to = last.at + RETURN_SECONDS;
  return dedupe([...kept, { at: to, value: lineValueAt(old, to) }, ...old.filter((p) => p.at > to)].map(tidy));
}

/** The points with any that repeat the one before it taken out. */
function dedupe(points: LinePoint[]): LinePoint[] {
  return points.filter((p, i) => i === 0 || p.at !== points[i - 1].at || p.value !== points[i - 1].value);
}
