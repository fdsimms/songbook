import type { LinePoint, Track, ValueLine } from './types';
import {
  addPoint,
  dbAtHeight,
  dbChangeLabel,
  LEAST_VOLUME_DB,
  lineHeightOf,
  MOST_VOLUME_DB,
  nudgePoint,
  removePoint as removeVolumePoint,
  switchLine as switchVolumeLine,
} from './volume';

/**
 * The lines a track can draw over the song: its volume (src/core/volume.ts), where it sits between
 * left and right, and how much it sends to the song reverb (src/core/songReverb.ts).
 *
 * The volume line is dB on top of the track's volume. A pan or send line is the value itself: while it's
 * on, the track's `pan` or `songReverbSend` waits until it's off. The engine follows each the same way,
 * flat before the first point and after the last and straight between (SongAudioModule.swift's
 * `TrackChain.lineDb` is `lineValueAt`; change one, change the other).
 *
 * Here every kind is points of `{ at, value }`, a volume point's `value` being its dB, so one lane and
 * one point editor serve all three.
 */

export type LineKind = 'volume' | 'pan' | 'send';

export const LINE_KINDS: readonly LineKind[] = ['volume', 'pan', 'send'];

/** What the screens call each line. */
export const LINE_NAME: Record<LineKind, string> = { volume: 'Volume', pan: 'Left and right', send: 'Reverb send' };

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** The range of each kind's value. */
const RANGE: Record<LineKind, [number, number]> = { volume: [LEAST_VOLUME_DB, MOST_VOLUME_DB], pan: [-1, 1], send: [0, 1] };

/** The lines a track can have: no send on a reference track, which never goes into a mix (src/core/cover.ts). */
export function lineKindsOf(track: Pick<Track, 'reference'>): LineKind[] {
  return track.reference ? ['volume', 'pan'] : [...LINE_KINDS];
}

/** The track's line of this kind, as points of `{ at, value }`; undefined when it has none. */
export function lineOf(track: Pick<Track, 'volumeLine' | 'panLine' | 'sendLine'>, kind: LineKind): ValueLine | undefined {
  if (kind === 'volume') {
    const v = track.volumeLine;
    return v ? { on: v.on, points: v.points.map((p) => ({ at: p.at, value: p.db })) } : undefined;
  }
  return kind === 'pan' ? track.panLine : track.sendLine;
}

/** Whether the line is on and has a point, so the track follows it. */
export function lineIsOn(track: Pick<Track, 'volumeLine' | 'panLine' | 'sendLine'>, kind: LineKind): boolean {
  const line = lineOf(track, kind);
  return !!line?.on && line.points.length > 0;
}

/** The change to a track that puts `line` in as its line of this kind (for `editTrack`). */
export function withLine(kind: LineKind, line: ValueLine): Pick<Track, 'volumeLine'> | Pick<Track, 'panLine'> | Pick<Track, 'sendLine'> {
  if (kind === 'volume') return { volumeLine: { on: line.on, points: line.points.map((p) => ({ at: p.at, db: p.value })) } };
  return kind === 'pan' ? { panLine: line } : { sendLine: line };
}

/** The line's value at timeline time `t`: the first point's before it, the last point's after it, and on a straight line between. */
export function lineValueAt(points: readonly LinePoint[], t: number): number {
  if (points.length === 0) return 0;
  if (t <= points[0].at) return points[0].value;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (t < b.at) {
      const a = points[i - 1];
      return a.value + ((b.value - a.value) * (t - a.at)) / (b.at - a.at);
    }
  }
  return points[points.length - 1].value;
}

const tidy = (kind: LineKind, p: LinePoint): LinePoint => ({
  at: Math.max(0, Math.round(p.at * 100) / 100),
  value: Math.round(clamp(p.value, ...RANGE[kind]) * 100) / 100,
});

function inOrder(points: LinePoint[]): LinePoint[] {
  return points.map((p, i) => ({ p, i })).sort((a, b) => a.p.at - b.p.at || a.i - b.i).map((e) => e.p);
}

const asDb = (points: readonly LinePoint[]) => points.map((p) => ({ at: p.at, db: p.value }));
const asValue = (r: { points: { at: number; db: number }[]; index: number }) => ({ points: r.points.map((p) => ({ at: p.at, value: p.db })), index: r.index });

/** Adds a point, returning the line and where the new point is in it: -1, and the line as it was, for a point that isn't a number. */
export function addLinePoint(kind: LineKind, points: readonly LinePoint[], point: LinePoint): { points: LinePoint[]; index: number } {
  if (kind === 'volume') return asValue(addPoint(asDb(points), { at: point.at, db: point.value }));
  if (!Number.isFinite(point.at) || !Number.isFinite(point.value)) return { points: [...points], index: -1 };
  const added = tidy(kind, point);
  const next = inOrder([...points, added]);
  return { points: next, index: next.indexOf(added) };
}

/** Moves point `index` by `at` seconds and `value`, returning the line and where that point is now. */
export function nudgeLinePoint(kind: LineKind, points: readonly LinePoint[], index: number, by: { at?: number; value?: number }): { points: LinePoint[]; index: number } {
  if (kind === 'volume') return asValue(nudgePoint(asDb(points), index, { at: by.at, db: by.value }));
  const p = points[index];
  if (!p) return { points: [...points], index };
  const moved = tidy(kind, { at: p.at + (by.at ?? 0), value: p.value + (by.value ?? 0) });
  const next = inOrder(points.map((q, i) => (i === index ? moved : q)));
  return { points: next, index: next.indexOf(moved) };
}

export function removeLinePoint(points: readonly LinePoint[], index: number): LinePoint[] {
  return asValue({ points: removeVolumePoint(asDb(points), index), index }).points;
}

/**
 * Turns the line on or off. Turned on with no points, it gets one at `at` (the playhead) where the
 * track is now (0 dB for volume, its pan, its send), so there's a line to see and tap and the track
 * sounds as it did.
 */
export function switchValueLine(track: Pick<Track, 'volumeLine' | 'panLine' | 'sendLine' | 'pan' | 'songReverbSend'>, kind: LineKind, on: boolean, at: number): ValueLine {
  if (kind === 'volume') return lineOf({ volumeLine: switchVolumeLine(track.volumeLine, on, at) }, 'volume')!;
  const line = lineOf(track, kind);
  const points = line?.points ?? [];
  const now = kind === 'pan' ? track.pan : track.songReverbSend ?? 0;
  return { on, points: on && points.length === 0 ? [tidy(kind, { at, value: now })] : points };
}

/** Where a value sits up a lane, 0 at the bottom to 1 at the top. Left is up, so a part moving left goes up. */
export function lineHeight(kind: LineKind, value: number): number {
  if (kind === 'volume') return lineHeightOf(value);
  if (kind === 'pan') return clamp((1 - value) / 2, 0, 1);
  return clamp(value, 0, 1);
}

/**
 * The value of a tap `height` up a lane (`lineHeight` the other way): for pan and send to 5%, the pan
 * landing on center within 10% of it, since a finger is too wide to hit it exactly.
 */
export function valueAtHeight(kind: LineKind, height: number): number {
  const h = clamp(height, 0, 1);
  if (kind === 'volume') return dbAtHeight(h);
  if (kind === 'send') return Math.round(h * 20) / 20;
  const pan = 1 - 2 * h;
  return Math.abs(pan) < 0.1 ? 0 : Math.round(pan * 20) / 20;
}

/** The value the lane's dashed line marks: 0 dB, center; none for a send. */
export function lineRest(kind: LineKind): number | null {
  return kind === 'send' ? null : 0;
}

/** Where a track sits between left and right as the screens show it: "Center", "60% left", "20% right". */
export function panLabel(pan: number): string {
  if (Math.abs(pan) < 0.05) return 'Center';
  return pan < 0 ? `${Math.round(-pan * 100)}% left` : `${Math.round(pan * 100)}% right`;
}

/** A send as the screens show it: "Off", or a percent. */
export function sendLabel(send: number): string {
  return send < 0.005 ? 'Off' : `${Math.round(send * 100)}%`;
}

/** A point's value as the screens show it. */
export function lineValueLabel(kind: LineKind, value: number): string {
  return kind === 'volume' ? dbChangeLabel(value) : kind === 'pan' ? panLabel(value) : sendLabel(value);
}

/** Reads a saved pan or send line, dropping points that aren't numbers; undefined when there's nothing to keep. */
export function parseValueLine(raw: unknown, kind: 'pan' | 'send'): ValueLine | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { on?: unknown; points?: unknown };
  const points = (Array.isArray(r.points) ? r.points : [])
    .map((v) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {}))
    .filter((v) => typeof v.at === 'number' && Number.isFinite(v.at) && typeof v.value === 'number' && Number.isFinite(v.value))
    .map((v) => tidy(kind, { at: v.at as number, value: v.value as number }));
  if (points.length === 0 && r.on !== true) return undefined;
  return { on: r.on === true, points: inOrder(points) };
}

/** A track's saved pan and send lines, for a song file or a mix version: only those there are. */
export function parseLines(raw: { panLine?: unknown; sendLine?: unknown }): Pick<Track, 'panLine' | 'sendLine'> {
  const panLine = parseValueLine(raw.panLine, 'pan');
  const sendLine = parseValueLine(raw.sendLine, 'send');
  return { ...(panLine ? { panLine } : {}), ...(sendLine ? { sendLine } : {}) };
}

/** A line as the engine takes it: time and value, point after point; empty when it's off. */
function nativeLine(track: Pick<Track, 'panLine' | 'sendLine'>, kind: 'pan' | 'send'): number[] {
  return lineIsOn(track, kind) ? lineOf(track, kind)!.points.flatMap((p) => [p.at, p.value]) : [];
}

/** The track's pan line for the engine (`MixEntry.panLine`). */
export function panLineOf(track: Pick<Track, 'panLine'>): number[] {
  return nativeLine(track, 'pan');
}

/** The track's send line for the engine (`MixEntry.sendLine`). */
export function sendLineOf(track: Pick<Track, 'sendLine'>): number[] {
  return nativeLine(track, 'send');
}

/** Whether a track sends anything to the song reverb: its send, or its send line while that's on. */
export function sendHeard(track: Pick<Track, 'songReverbSend' | 'sendLine'>): boolean {
  if (lineIsOn(track, 'send')) return track.sendLine!.points.some((p) => p.value > 0);
  return (track.songReverbSend ?? 0) > 0;
}
