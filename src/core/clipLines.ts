import { EFFECT_LINE_KINDS, lineOf, valueNow, withLine, type LineKind } from './lines';
import { simplified, valueAt, valueBefore, versionsMoved, withLinesMoved, type Lines, type Point } from './lineMoves';
import { isMadeTrack } from './madeClips';
import type { Clip, EffectLineKind, Song, Track } from './types';

/**
 * Lines that go with a clip (Lines move with clips, in the Snap menu; `Settings.linesFollowClips`): a clip moved
 * takes what its track's lines do over it along (volume, pan, the sends and the effects' settings), and a copy
 * of it gets the same. Where a moved clip was, the lines hold what they came in with and go on from after it as
 * they were, so nothing around it changes. The mix versions' lines go too, so switching versions keeps them in
 * step. A Drums or Keys clip is a window onto a sound that stays where it is, so its track's lines stay as well.
 */

/** A clip's stretch of its track, from `from` to `to`, that now plays from `at`. */
interface Stretch {
  from: number;
  to: number;
  at: number;
}

/** What a line does over a stretch: its points from the stretch's start, with one at each end. */
function shapeOf(points: readonly Point[], from: number, to: number): Point[] {
  return [{ at: 0, value: valueAt(points, from) }, ...points.filter((p) => p.at > from && p.at < to).map((p) => ({ at: p.at - from, value: p.value })), { at: to - from, value: valueBefore(points, to) }];
}

/** The line with what it did from `from` to `to` taken out: it holds what it came in with there, and goes on after as it did. */
function cleared(points: readonly Point[], from: number, to: number): Point[] {
  const into = valueBefore(points, from);
  return [...points.filter((p) => p.at < from), { at: from, value: into }, { at: to, value: into }, { at: to, value: valueAt(points, to) }, ...points.filter((p) => p.at > to)];
}

/** The line doing `shape` from `at`, and what it did anyway before and after it. */
function overlaid(points: readonly Point[], shape: readonly Point[], at: number): Point[] {
  const end = at + shape[shape.length - 1].at;
  return [
    ...points.filter((p) => p.at < at),
    { at, value: valueBefore(points, at) },
    ...shape.map((p) => ({ at: p.at + at, value: p.value })),
    { at: end, value: valueAt(points, end) },
    ...points.filter((p) => p.at > end),
  ];
}

/** `next` without points that repeat what's flat at either end, unless the line (`was`) had them: a clip moved along a flat line leaves it as it was. */
function trimmed(next: Point[], was: readonly Point[]): Point[] {
  const had = (p: Point) => was.some((q) => Math.abs(q.at - p.at) < 0.005 && q.value === p.value);
  const out = simplified(next);
  while (out.length > 1 && out[out.length - 1].value === out[out.length - 2].value && !had(out[out.length - 1])) out.pop();
  while (out.length > 1 && out[0].value === out[1].value && !had(out[0])) out.shift();
  return out;
}

/** A line's points with what it did over the stretches taken out, for clips that went to another track. */
const pointsWithout = (stretches: readonly Pick<Stretch, 'from' | 'to'>[]) => (points: Point[]): Point[] => trimmed(stretches.reduce<Point[]>((p, s) => cleared(p, s.from, s.to), points), points);

/** A line's points after the stretches moved (or, `copied`, were copied) together: all of them read as the line was before any did. */
function pointsAfter(stretches: readonly Stretch[], copied: boolean) {
  return (points: Point[]): Point[] => {
    let next: Point[] = points;
    if (!copied) for (const s of stretches) next = cleared(next, s.from, s.to);
    for (const s of stretches) next = overlaid(next, shapeOf(points, s.from, s.to), s.at);
    return trimmed(next, points);
  };
}

/**
 * The song with its lines gone with clips that moved: `moved` says where each clip was, by its track, and where
 * it starts now. With `copied`, each is a copy, and the lines over the clip it's from stay too.
 */
export function linesWithClips(song: Song, moved: readonly { trackId: string; clip: Clip; at: number }[], copied: boolean): Song {
  const byTrack = new Map<string, Stretch[]>();
  for (const { trackId, clip, at } of moved) {
    const track = song.tracks.find((t) => t.id === trackId);
    if (!track || isMadeTrack(track) || (!copied && at === clip.start)) continue;
    byTrack.set(trackId, [...(byTrack.get(trackId) ?? []), { from: clip.start, to: clip.start + clip.length, at }]);
  }
  if (byTrack.size === 0) return song;
  return withPoints(song, new Map([...byTrack].map(([id, stretches]) => [id, pointsAfter(stretches, copied)])));
}

/** The song with what `trackId`'s lines did over these clips taken out, once they've gone to another track (src/core/clipToTrack.ts). */
export function linesTaken(song: Song, trackId: string, clips: readonly Clip[]): Song {
  return withPoints(song, new Map([[trackId, pointsWithout(clips.map((c) => ({ from: c.start, to: c.start + c.length })))]]));
}

/** The song with each of these tracks' lines, and the mix versions' for it, put through its function. */
function withPoints(song: Song, moves: ReadonlyMap<string, (points: Point[]) => Point[]>): Song {
  return {
    ...song,
    tracks: song.tracks.map((t) => (moves.has(t.id) ? withLinesMoved(t, moves.get(t.id)!) : t)),
    ...(song.mixVersions ? { mixVersions: versionsMoved(song.mixVersions, (id) => moves.get(id) ?? null) } : {}),
  };
}

// ==== Pasted clips ====

/** The lines a clip was copied with, for the clipboard: its track's as they were, and each mix version's of that track. */
export interface CopiedLines {
  track: Lines & Pick<Track, 'effects'>;
  versions: Record<string, Lines>;
}

export function copiedLines(song: Pick<Song, 'mixVersions'>, track: Track): CopiedLines {
  const linesOf = ({ volumeLine, panLine, sendLine, echoSendLine, effectLines }: Lines): Lines => ({ volumeLine, panLine, sendLine, echoSendLine, effectLines });
  return {
    track: { ...linesOf(track), effects: track.effects },
    versions: Object.fromEntries((song.mixVersions ?? []).filter((v) => v.tracks[track.id]).map((v) => [v.id, linesOf(v.tracks[track.id])])),
  };
}

const KINDS: readonly LineKind[] = ['volume', 'pan', 'send', 'echoSend', ...EFFECT_LINE_KINDS];

/**
 * `onto` with what `lines` did over `clip` laid over its own lines from `at`. A line it hasn't got yet is made,
 * flat where the track is now (`rest`), when the clip's was on; null from `rest` leaves that kind out.
 */
function laidLines<T extends Lines>(onto: T, lines: Lines, clip: Clip, at: number, rest: (kind: LineKind) => number | null): T {
  let out = onto;
  for (const kind of KINDS) {
    const from = lineOf(lines, kind);
    if (!from || from.points.length === 0) continue;
    const own = lineOf(out, kind);
    const has = !!own && own.points.length > 0;
    const flat = has ? null : from.on ? rest(kind) : null;
    if (!has && flat === null) continue;
    const was = has ? own.points : [{ at: 0, value: flat! }];
    const points = trimmed(overlaid(was, shapeOf(from.points, clip.start, clip.start + clip.length), at), was);
    if (!has && points.every((p) => p.value === flat)) continue;
    out = { ...out, ...withLine(out, kind, { on: own ? own.on : from.on, points }) };
  }
  return out;
}

/**
 * The song with a pasted clip's lines (`lines`, from the clipboard) laid on the track it went onto, from `at`.
 * On its own track (or one made for it in another song) every line comes along, in each mix version too. On
 * another track, the volume, pan and sends do, and an effect's when that effect is on there: with it off the
 * line wouldn't be heard.
 */
export function linesPasted(song: Song, trackId: string, own: boolean, clip: Clip, lines: CopiedLines, at: number): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track || isMadeTrack(track) || track.isGroup) return song;
  const isEffect = (kind: LineKind): kind is EffectLineKind => (EFFECT_LINE_KINDS as readonly LineKind[]).includes(kind);
  const rest = (kind: LineKind) => (kind === 'volume' ? 0 : isEffect(kind) && !(track.effects?.[kind].on && lines.track.effects?.[kind].on) ? null : valueNow(track, kind));
  const tracks = song.tracks.map((t) => (t.id === trackId ? laidLines(t, lines.track, clip, at, rest) : t));
  const mixVersions = own
    ? song.mixVersions?.map((v) => (v.tracks[trackId] && lines.versions[v.id] ? { ...v, tracks: { ...v.tracks, [trackId]: laidLines(v.tracks[trackId], lines.versions[v.id], clip, at, () => null) } } : v))
    : song.mixVersions;
  return { ...song, tracks, ...(mixVersions ? { mixVersions } : {}) };
}
