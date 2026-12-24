import type { LinePoint, MixVersion, Track, TrackMix, ValueLine, VolumeLine } from './types';

/**
 * Moving the lines a track draws over the song (src/core/lines.ts) in time: every line of a track or a mix
 * version (src/core/mixVersions.ts) at once, each as points of `{ at, value }` whatever its kind. An arrangement
 * edit (src/core/arrange.ts), a tempo change (src/core/gridChange.ts) and a clip moved or copied with its lines
 * (src/core/clipLines.ts) each say what happens to the points, and this puts them back.
 */

/** A line's point, a volume line's `value` being its dB. */
export type Point = { at: number; value: number };

/** The line's value coming up to `t`: what it was before a jump there, where `valueAt` is what it jumps to. */
export function valueBefore(points: readonly Point[], t: number): number {
  const i = points.findIndex((p) => p.at >= t);
  if (i < 0) return points[points.length - 1].value;
  return points[i].at === t || i === 0 ? points[i].value : valueAt(points, t);
}

/** The line's value at `t`, as the engine follows it (`lineValueAt`, `lineDbAt`): flat before the first point and after the last, and what a jump there goes to. */
export function valueAt(points: readonly Point[], t: number): number {
  if (t < points[0].at) return points[0].value;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (t < b.at) {
      const a = points[i - 1];
      return a.value + ((b.value - a.value) * (t - a.at)) / (b.at - a.at);
    }
  }
  return points[points.length - 1].value;
}

/** Points with the ones that change nothing taken out: a repeat, the middle of a flat run, and the middle of three at one time. */
export function simplified(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const q = { at: Math.max(0, Math.round(p.at * 100) / 100), value: p.value };
    const last = out[out.length - 1];
    if (last && last.at === q.at && last.value === q.value) continue;
    out.push(q);
  }
  return out.filter((p, i) => {
    const a = out[i - 1];
    const b = out[i + 1];
    if (!a || !b) return true;
    return !(a.value === p.value && b.value === p.value) && !(a.at === p.at && b.at === p.at);
  });
}

/** A line's points moved by `fn`, which takes and gives them as `{ at, value }`. */
function movedLine<L extends ValueLine | VolumeLine>(line: L | undefined, fn: PointsMove): L | undefined {
  if (!line || line.points.length === 0) return line;
  if ('db' in line.points[0]) {
    const points = fn((line as VolumeLine).points.map((p) => ({ at: p.at, value: p.db })));
    return { ...line, points: points.map((p) => ({ at: p.at, db: p.value })) } as L;
  }
  return { ...line, points: fn((line as ValueLine).points.map((p: LinePoint) => ({ ...p }))) } as L;
}

export type Lines = Pick<Track, 'volumeLine' | 'panLine' | 'sendLine' | 'echoSendLine' | 'effectLines'>;

/** Every line of a track or a mix version's track, each moved by `fn`. */
export function withLinesMoved<T extends Lines>(t: T, fn: PointsMove): T {
  const out = { ...t };
  if (t.volumeLine) out.volumeLine = movedLine(t.volumeLine, fn);
  if (t.panLine) out.panLine = movedLine(t.panLine, fn);
  if (t.sendLine) out.sendLine = movedLine(t.sendLine, fn);
  if (t.echoSendLine) out.echoSendLine = movedLine(t.echoSendLine, fn);
  if (t.effectLines) {
    const lines: NonNullable<Track['effectLines']> = {};
    for (const [kind, line] of Object.entries(t.effectLines) as [keyof NonNullable<Track['effectLines']>, ValueLine][]) lines[kind] = movedLine(line, fn);
    out.effectLines = lines;
  }
  return out;
}

/** What happens to a line's points: takes them in order and gives them back in order. */
export type PointsMove = (points: Point[]) => Point[];

/**
 * Every line of every mix version moved by what `moveFor` gives for its track (null leaves that track's as they
 * are), so switching versions keeps them in step with the tracks.
 */
export function versionsMoved(versions: MixVersion[] | undefined, moveFor: (trackId: string) => PointsMove | null): MixVersion[] | undefined {
  if (!versions) return versions;
  return versions.map((v) => {
    const tracks: Record<string, TrackMix> = {};
    for (const [id, mix] of Object.entries(v.tracks)) {
      const move = moveFor(id);
      tracks[id] = move ? withLinesMoved(mix, move) : mix;
    }
    return { ...v, tracks };
  });
}
