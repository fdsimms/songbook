import type { EffectLineKind, LinePoint, Track, ValueLine } from './types';
import {
  addPoint,
  dbAtHeight,
  LEAST_VOLUME_DB,
  lineHeightOf,
  linePointLabel,
  drawnLinePoints,
  MOST_VOLUME_DB,
  nudgePoint,
  removePoint as removeVolumePoint,
  switchLine as switchVolumeLine,
} from './volume';
import { filterFrequency, frequencyLabel } from './frequency';

/**
 * The lines a track can draw over the song: its volume (src/core/volume.ts), where it sits between
 * left and right, how much it sends to the song reverb (src/core/songReverb.ts) and to the song echo
 * (src/core/songEcho.ts), and the settings of its effects that a line can move: the amount of its
 * reverb, echo, distortion, saturation, chorus, doubler, tremolo and phaser, and its filter's brightness (`EffectLineKind`).
 *
 * The volume line is dB on top of the track's volume. Every other line is the value itself: while it's
 * on, the track's `pan`, send or effect setting waits until it's off. An effect's line is heard only
 * while that effect is on. The engine follows each the same way, flat before the first point and after
 * the last and straight between (SongAudioModule.swift's `TrackChain.lineDb` is `lineValueAt`; change
 * one, change the other).
 *
 * Here every kind is points of `{ at, value }`, a volume point's `value` being its dB, so one lane and
 * one point editor serve them all.
 */

export type LineKind = 'volume' | 'pan' | 'send' | 'echoSend' | EffectLineKind;

/** The lines of the mix itself, which every track but a reference has. */
const MIX_KINDS: readonly LineKind[] = ['volume', 'pan', 'send', 'echoSend'];

/** The effects a line can move, in the order their panels come (`EFFECT_STEPS`, src/core/effectOrder.ts). */
export const EFFECT_LINE_KINDS: readonly EffectLineKind[] = ['reverb', 'echo', 'distortion', 'saturation', 'chorus', 'doubler', 'tremolo', 'phaser', 'filter'];

/** What the screens call each line. */
export const LINE_NAME: Record<LineKind, string> = {
  volume: 'Volume',
  pan: 'Left and right',
  send: 'Song reverb send',
  echoSend: 'Song echo send',
  reverb: 'Reverb amount',
  echo: 'Echo amount',
  distortion: 'Distortion amount',
  saturation: 'Saturation amount',
  chorus: 'Chorus amount',
  doubler: 'Doubler amount',
  tremolo: 'Tremolo amount',
  phaser: 'Phaser amount',
  filter: 'Filter brightness',
};

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** The range of each kind's value: every kind but volume and pan is 0 to 1. */
function rangeOf(kind: LineKind): [number, number] {
  return kind === 'volume' ? [LEAST_VOLUME_DB, MOST_VOLUME_DB] : kind === 'pan' ? [-1, 1] : [0, 1];
}

type Lined = Pick<Track, 'volumeLine' | 'panLine' | 'sendLine' | 'echoSendLine' | 'effectLines'>;

/**
 * The lines a track can have: volume and pan on a reference track, which never goes into a mix
 * (src/core/cover.ts); the sends as well on any other; and a line for each effect of `EFFECT_LINE_KINDS`
 * that's on, since an effect's line is heard only while it is.
 */
export function lineKindsOf(track: Pick<Track, 'reference' | 'effects'>): LineKind[] {
  if (track.reference) return ['volume', 'pan'];
  const effects = track.effects;
  return [...MIX_KINDS, ...EFFECT_LINE_KINDS.filter((k) => !!effects?.[k].on)];
}

/**
 * The kind of line shown and edited for a track when `kind` is the one picked. The pick is kept from track to
 * track, and a reference has no send and an effect that's off has no line: those show the volume line instead.
 * The panel and the lane both ask this, so a tap on the lane edits the line the panel is showing.
 */
export function shownLineKind(track: Pick<Track, 'reference' | 'effects'>, kind: LineKind): LineKind {
  return lineKindsOf(track).includes(kind) ? kind : 'volume';
}

/** The track's line of this kind, as points of `{ at, value }`; undefined when it has none. */
export function lineOf(track: Lined, kind: LineKind): ValueLine | undefined {
  if (kind === 'volume') {
    const v = track.volumeLine;
    return v ? { on: v.on, points: v.points.map((p) => ({ at: p.at, value: p.db })) } : undefined;
  }
  if (kind === 'pan') return track.panLine;
  if (kind === 'send') return track.sendLine;
  if (kind === 'echoSend') return track.echoSendLine;
  return track.effectLines?.[kind];
}

/** Whether the line is on and has a point, so the track follows it. */
export function lineIsOn(track: Lined, kind: LineKind): boolean {
  const line = lineOf(track, kind);
  return !!line?.on && line.points.length > 0;
}

/** Whether an effect's line is heard: the line is on and so is the effect. */
export function effectLineHeard(track: Lined & Pick<Track, 'effects'>, kind: EffectLineKind): boolean {
  return !!track.effects?.[kind].on && lineIsOn(track, kind);
}

/** The change to a track that puts `line` in as its line of this kind (for `editTrack`). */
export function withLine(track: Pick<Track, 'effectLines'>, kind: LineKind, line: ValueLine): Partial<Pick<Track, 'volumeLine' | 'panLine' | 'sendLine' | 'echoSendLine' | 'effectLines'>> {
  if (kind === 'volume') return { volumeLine: { on: line.on, points: line.points.map((p) => ({ at: p.at, db: p.value })) } };
  if (kind === 'pan') return { panLine: line };
  if (kind === 'send') return { sendLine: line };
  if (kind === 'echoSend') return { echoSendLine: line };
  return { effectLines: { ...track.effectLines, [kind]: line } };
}

/**
 * The line's points as the lane draws them, straight between each: for the volume line with a point
 * where a stretch crosses the bend in the lane (`drawnLinePoints`), so what's drawn is what's heard.
 */
export function drawnPoints(kind: LineKind, points: readonly LinePoint[]): LinePoint[] {
  if (kind !== 'volume') return [...points];
  return drawnLinePoints(points.map((p) => ({ at: p.at, db: p.value }))).map((p) => ({ at: p.at, value: p.db }));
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
  value: Math.round(clamp(p.value, ...rangeOf(kind)) * 100) / 100,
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

/** Where the track is now on a kind of line, without one: its pan, a send, or an effect's setting. */
export function valueNow(track: Pick<Track, 'pan' | 'songReverbSend' | 'songEchoSend' | 'effects'>, kind: Exclude<LineKind, 'volume'>): number {
  if (kind === 'pan') return track.pan;
  if (kind === 'send') return track.songReverbSend ?? 0;
  if (kind === 'echoSend') return track.songEchoSend ?? 0;
  const e = track.effects;
  if (!e) return 0;
  return kind === 'filter' ? e.filter.brightness : e[kind].amount;
}

/**
 * Turns the line on or off. Turned on with no points, it gets one at `at` (the playhead) where the
 * track is now (0 dB for volume, its pan, its send, its effect's setting), so there's a line to see and
 * tap and the track sounds as it did.
 */
export function switchValueLine(
  track: Lined & Pick<Track, 'pan' | 'songReverbSend' | 'songEchoSend' | 'effects'>,
  kind: LineKind,
  on: boolean,
  at: number,
): ValueLine {
  if (kind === 'volume') return lineOf({ volumeLine: switchVolumeLine(track.volumeLine, on, at) }, 'volume')!;
  const line = lineOf(track, kind);
  const points = line?.points ?? [];
  return { on, points: on && points.length === 0 ? [tidy(kind, { at, value: valueNow(track, kind) })] : points };
}

/** Where a value sits up a lane, 0 at the bottom to 1 at the top. Left is up, so a part moving left goes up. */
export function lineHeight(kind: LineKind, value: number): number {
  if (kind === 'volume') return lineHeightOf(value);
  if (kind === 'pan') return clamp((1 - value) / 2, 0, 1);
  return clamp(value, 0, 1);
}

/**
 * The value of a tap `height` up a lane (`lineHeight` the other way): for every kind but volume to 5%,
 * the pan landing on center within 10% of it, since a finger is too wide to hit it exactly.
 */
export function valueAtHeight(kind: LineKind, height: number): number {
  const h = clamp(height, 0, 1);
  if (kind === 'volume') return dbAtHeight(h);
  if (kind !== 'pan') return Math.round(h * 20) / 20;
  const pan = 1 - 2 * h;
  return Math.abs(pan) < 0.1 ? 0 : Math.round(pan * 20) / 20;
}

/** The value the lane's dashed line marks: 0 dB, center; none for the rest. */
export function lineRest(kind: LineKind): number | null {
  return kind === 'volume' || kind === 'pan' ? 0 : null;
}

/** A pan from a slider or fader as it's kept: close to the middle is the middle, since a finger can't hit it exactly. */
export function snapPan(pan: number): number {
  return Math.abs(pan) < 0.05 ? 0 : pan;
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
  if (kind === 'volume') return linePointLabel(value);
  if (kind === 'pan') return panLabel(value);
  if (kind === 'send' || kind === 'echoSend') return sendLabel(value);
  if (kind === 'filter') return frequencyLabel(filterFrequency(value));
  return `${Math.round(value * 100)}%`;
}

/** Reads a saved line other than volume, dropping points that aren't numbers; undefined when there's nothing to keep. */
export function parseValueLine(raw: unknown, kind: Exclude<LineKind, 'volume'>): ValueLine | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { on?: unknown; points?: unknown };
  const points = (Array.isArray(r.points) ? r.points : [])
    .map((v) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {}))
    .filter((v) => typeof v.at === 'number' && Number.isFinite(v.at) && typeof v.value === 'number' && Number.isFinite(v.value))
    .map((v) => tidy(kind, { at: v.at as number, value: v.value as number }));
  if (points.length === 0 && r.on !== true) return undefined;
  return { on: r.on === true, points: inOrder(points) };
}

/** A track's saved lines other than volume, for a song file or a mix version: only those there are. */
export function parseLines(raw: { panLine?: unknown; sendLine?: unknown; echoSendLine?: unknown; effectLines?: unknown }): Pick<Track, 'panLine' | 'sendLine' | 'echoSendLine' | 'effectLines'> {
  const panLine = parseValueLine(raw.panLine, 'pan');
  const sendLine = parseValueLine(raw.sendLine, 'send');
  const echoSendLine = parseValueLine(raw.echoSendLine, 'echoSend');
  const saved = raw.effectLines && typeof raw.effectLines === 'object' ? (raw.effectLines as Record<string, unknown>) : {};
  const effectLines: Partial<Record<EffectLineKind, ValueLine>> = {};
  for (const kind of EFFECT_LINE_KINDS) {
    const line = parseValueLine(saved[kind], kind);
    if (line) effectLines[kind] = line;
  }
  return {
    ...(panLine ? { panLine } : {}),
    ...(sendLine ? { sendLine } : {}),
    ...(echoSendLine ? { echoSendLine } : {}),
    ...(Object.keys(effectLines).length > 0 ? { effectLines } : {}),
  };
}

/** A line as the engine takes it: time and value, point after point; empty when it's off. */
export function nativeLine(track: Lined, kind: Exclude<LineKind, 'volume'>, scale: (value: number) => number = (v) => v): number[] {
  return lineIsOn(track, kind) ? lineOf(track, kind)!.points.flatMap((p) => [p.at, scale(p.value)]) : [];
}

/** The track's pan line for the engine (`MixEntry.panLine`). */
export function panLineOf(track: Pick<Track, 'panLine'>): number[] {
  return nativeLine(track, 'pan');
}

/** The track's send line for the engine (`MixEntry.sendLine`). */
export function sendLineOf(track: Pick<Track, 'sendLine'>): number[] {
  return nativeLine(track, 'send');
}

/** The track's echo send line for the engine (`MixEntry.echoSendLine`). */
export function echoSendLineOf(track: Pick<Track, 'echoSendLine'>): number[] {
  return nativeLine(track, 'echoSend');
}

/** Whether a track sends anything to the song reverb: its send, or its send line while that's on. */
export function sendHeard(track: Pick<Track, 'songReverbSend' | 'sendLine'>): boolean {
  if (lineIsOn(track, 'send')) return track.sendLine!.points.some((p) => p.value > 0);
  return (track.songReverbSend ?? 0) > 0;
}

/** Whether a track sends anything to the song echo: its send, or its echo send line while that's on. */
export function echoSendHeard(track: Pick<Track, 'songEchoSend' | 'echoSendLine'>): boolean {
  if (lineIsOn(track, 'echoSend')) return track.echoSendLine!.points.some((p) => p.value > 0);
  return (track.songEchoSend ?? 0) > 0;
}
