import { dbLabel, fromDb, toDb } from './loudness';
import { groupOf } from './groups';
import type { Track, VolumeLine, VolumePoint } from './types';

/**
 * A track's volume, and how it changes over the song.
 *
 * `Track.volume` is a gain: 1 is the take as recorded, and it goes past 1 up to `MOST_VOLUME` (+12 dB),
 * so a quiet take can be brought up to sit with the rest. The screens show it in dB on a slider laid
 * out like a mixing desk's fader (`faderOf`).
 *
 * The volume line is points on the timeline, each some dB up or down from the track's volume, joined
 * by straight lines in dB. The engine follows it about every 10 ms, in playback and in every mix
 * (SongAudioModule.swift's `TrackChain.lineDb` is `lineDbAt`; change one, change the other).
 */

/** The loudest a track's volume goes, in dB over the take as recorded. */
export const MOST_VOLUME_DB = 12;
/**
 * The quietest a track's volume goes before Silent, in dB: the bottom of the volume slider, and the
 * bottom of the volume line, where the line is silent (`heardLinePoints`), so a fade drawn to the
 * bottom ends in silence.
 */
export const LEAST_VOLUME_DB = -60;
/**
 * Where the slider and the lane bend (`taperOf`): above this they're even in dB, 0 dB three quarters
 * of the way along, as the slider always was; below it the last quarter covers down to `LEAST_VOLUME_DB`,
 * the way a mixing desk's fader squeezes the quiet end.
 */
const KNEE_DB = -24;
const KNEE_AT = 0.25;
/** A level no one hears, in dB: where the volume line is silent, and a fade played after the effects starts and ends (src/core/fades.ts). */
export const SILENT_LINE_DB = -120;
/** `MOST_VOLUME_DB` as a gain: a track's `volume` is never more. */
export const MOST_VOLUME = fromDb(MOST_VOLUME_DB);
/** Within this of 0 dB, the slider lands on 0 dB, so the take as recorded is easy to get back to. */
const SNAP_DB = 0.4;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Where `db` sits along the slider or up a lane, 0 (`LEAST_VOLUME_DB`) to 1 (`MOST_VOLUME_DB`). */
function taperOf(db: number): number {
  if (db >= KNEE_DB) return clamp(KNEE_AT + ((db - KNEE_DB) / (MOST_VOLUME_DB - KNEE_DB)) * (1 - KNEE_AT), 0, 1);
  return clamp((KNEE_AT * (db - LEAST_VOLUME_DB)) / (KNEE_DB - LEAST_VOLUME_DB), 0, 1);
}

/** The dB at `position` along the slider or up a lane (`taperOf` the other way). */
function dbOfTaper(position: number): number {
  const p = clamp(position, 0, 1);
  if (p >= KNEE_AT) return KNEE_DB + ((p - KNEE_AT) / (1 - KNEE_AT)) * (MOST_VOLUME_DB - KNEE_DB);
  return LEAST_VOLUME_DB + (p / KNEE_AT) * (KNEE_DB - LEAST_VOLUME_DB);
}

/**
 * Where a volume sits on the slider, 0 (silent) to 1 (+12 dB): even in dB from -24 dB up, so 0 dB is
 * three quarters of the way along, and the bottom quarter going down to -60 dB. A volume at or below
 * that sits at 0.
 */
export function faderOf(gain: number): number {
  if (!(gain > 0)) return 0;
  return taperOf(toDb(gain));
}

/** The volume at a slider position (`faderOf` the other way): silent at 0, to a tenth of a dB above it. */
export function volumeOfFader(position: number): number {
  if (!(position > 0)) return 0;
  const db = Math.round(dbOfTaper(position) * 10) / 10;
  return Math.abs(db) < SNAP_DB ? 1 : fromDb(db);
}

/** The bottom of the song reverb's and song echo's slider, in dB, just above silent. */
const RETURN_LEAST_DB = -36;

/**
 * The song reverb's or song echo's volume as a slider position (src/core/songReverb.ts `songReverbLevelOf`):
 * as `faderOf`, from just above silent at 0, but with 0 dB at the top, which a return can't go past.
 */
export function returnFaderOf(gain: number): number {
  if (!(gain > 0)) return 0;
  return clamp((toDb(gain) - RETURN_LEAST_DB) / -RETURN_LEAST_DB, 0, 1);
}

/** The return's volume at a slider position (`returnFaderOf` the other way), landing on 0 dB near the top. */
export function returnOfFader(position: number): number {
  if (!(position > 0)) return 0;
  const db = Math.round(RETURN_LEAST_DB * (1 - clamp(position, 0, 1)) * 10) / 10;
  return Math.abs(db) < SNAP_DB ? 1 : fromDb(db);
}

/** A change in dB as the screens show it: "+3.0 dB", "0.0 dB", "−6.0 dB". */
export function dbChangeLabel(db: number): string {
  const text = dbLabel(db);
  return `${Math.round(db * 10) > 0 ? '+' : ''}${text} dB`;
}

/** A track's volume as the screens show it: "Silent", or its dB from the take as recorded. */
export function volumeLabel(gain: number): string {
  return gain > 0 ? dbChangeLabel(toDb(gain)) : 'Silent';
}

/** The range of the slider, for a typed volume held to it (src/core/typedValue.ts). */
export function volumeOfTypedDb(db: number): number {
  return volumeOfFader(taperOf(clamp(db, LEAST_VOLUME_DB, MOST_VOLUME_DB)));
}

/**
 * Where a point's dB sits up a lane, 0 at the bottom (`LEAST_VOLUME_DB`, silent) to 1 at the top
 * (+12 dB), laid out as the slider is (`faderOf`).
 */
export function lineHeightOf(db: number): number {
  return taperOf(db);
}

/**
 * The dB of a tap `height` up a lane (`lineHeightOf` the other way), to half a dB, landing on 0 dB
 * within a dB of it, since a finger is too wide to hit it exactly.
 */
export function dbAtHeight(height: number): number {
  const db = Math.round(dbOfTaper(height) * 2) / 2;
  return Math.abs(db) < 1 ? 0 : db;
}

/** A point on the volume line as the screens show it: "Silent" at the bottom, else its dB. */
export function linePointLabel(db: number): string {
  return db <= LEAST_VOLUME_DB ? 'Silent' : dbChangeLabel(db);
}

/**
 * The volume line's points as they're drawn: with a point added where a stretch crosses the bend in the
 * lane (`KNEE_DB`), so the line drawn straight between points is where the dB heard is all along it.
 */
export function drawnLinePoints(points: readonly VolumePoint[]): VolumePoint[] {
  const out: VolumePoint[] = [];
  points.forEach((b, i) => {
    const a = points[i - 1];
    if (a && b.at > a.at && (a.db - KNEE_DB) * (b.db - KNEE_DB) < 0) out.push({ at: a.at + ((KNEE_DB - a.db) / (b.db - a.db)) * (b.at - a.at), db: KNEE_DB });
    out.push(b);
  });
  return out;
}

/**
 * The volume line's points as the engine follows them: wherever the line rests at the bottom (two
 * points there, or the first or last point there) it's silent rather than `LEAST_VOLUME_DB`, so a fade
 * drawn to the bottom ends in silence. A stretch from the bottom up or down to it stays straight in dB.
 */
export function heardLinePoints(points: readonly VolumePoint[]): VolumePoint[] {
  const bottom = (p: VolumePoint | undefined) => !!p && p.db <= LEAST_VOLUME_DB;
  const out: VolumePoint[] = [];
  points.forEach((p, i) => {
    if (!bottom(p)) {
      out.push(p);
      return;
    }
    const before = i === 0 || bottom(points[i - 1]);
    const after = i === points.length - 1 || bottom(points[i + 1]);
    // A jump at the point itself: from the stretch before to the stretch after.
    out.push({ at: p.at, db: before ? SILENT_LINE_DB : LEAST_VOLUME_DB });
    if (before !== after) out.push({ at: p.at, db: after ? SILENT_LINE_DB : LEAST_VOLUME_DB });
  });
  return out;
}

/** Whether a track's volume changes over the song: its line is on and has a point. */
export function lineOn(track: Pick<Track, 'volumeLine'>): boolean {
  return !!track.volumeLine?.on && track.volumeLine.points.length > 0;
}

/**
 * The line's dB at timeline time `t`: the first point's before it, the last point's after it, and on
 * a straight line between the two points either side. 0 with no points.
 */
export function lineDbAt(points: readonly VolumePoint[], t: number): number {
  if (points.length === 0) return 0;
  if (t <= points[0].at) return points[0].db;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (t < b.at) {
      const a = points[i - 1];
      return a.db + ((b.db - a.db) * (t - a.at)) / (b.at - a.at);
    }
  }
  return points[points.length - 1].db;
}

const tidy = (p: VolumePoint): VolumePoint => ({
  at: Math.max(0, Math.round(p.at * 100) / 100),
  db: Math.round(clamp(p.db, LEAST_VOLUME_DB, MOST_VOLUME_DB) * 10) / 10,
});

/** Puts points in time order; points at the same time keep the order they were in. */
function inOrder(points: VolumePoint[]): VolumePoint[] {
  return points.map((p, i) => ({ p, i })).sort((a, b) => a.p.at - b.p.at || a.i - b.i).map((e) => e.p);
}

/** Adds a point, returning the line and where the new point is in it: -1, and the line as it was, for a point that isn't a number. */
export function addPoint(points: readonly VolumePoint[], point: VolumePoint): { points: VolumePoint[]; index: number } {
  if (!Number.isFinite(point.at) || !Number.isFinite(point.db)) return { points: [...points], index: -1 };
  const added = tidy(point);
  const next = inOrder([...points, added]);
  return { points: next, index: next.indexOf(added) };
}

/** Moves point `index` by `by` seconds and `db`, returning the line and where that point is now. */
export function nudgePoint(points: readonly VolumePoint[], index: number, by: { at?: number; db?: number }): { points: VolumePoint[]; index: number } {
  const p = points[index];
  if (!p) return { points: [...points], index };
  const moved = tidy({ at: p.at + (by.at ?? 0), db: p.db + (by.db ?? 0) });
  const next = inOrder(points.map((q, i) => (i === index ? moved : q)));
  return { points: next, index: next.indexOf(moved) };
}

export function removePoint(points: readonly VolumePoint[], index: number): VolumePoint[] {
  return points.filter((_, i) => i !== index);
}

/**
 * Turns the line on or off. Turned on with no points, it gets one at `at` (the playhead) at 0 dB, so
 * there's a line to see and tap, and the track sounds as it did.
 */
export function switchLine(line: VolumeLine | undefined, on: boolean, at: number): VolumeLine {
  const points = line?.points ?? [];
  return { on, points: on && points.length === 0 ? [tidy({ at, db: 0 })] : points };
}

/** Reads a saved line, dropping points that aren't numbers; undefined when there's nothing to keep. */
export function parseVolumeLine(raw: unknown): VolumeLine | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { on?: unknown; points?: unknown };
  const points = (Array.isArray(r.points) ? r.points : [])
    .map((v) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {}))
    .filter((v) => typeof v.at === 'number' && Number.isFinite(v.at) && typeof v.db === 'number' && Number.isFinite(v.db))
    .map((v) => tidy({ at: v.at as number, db: v.db as number }));
  if (points.length === 0 && r.on !== true) return undefined;
  return { on: r.on === true, points: inOrder(points) };
}

/**
 * How loud a track plays: silent when it or its group (src/core/groups.ts) is muted, or when another
 * track is soloed and this one isn't. Soloing a group lets its tracks play; soloing a track in a group
 * lets the group play, so the track is heard through it.
 */
export function trackGain(track: Track, tracks: readonly Track[]): number {
  const group = groupOf(tracks, track);
  if (track.muted || group?.muted) return 0;
  if (tracks.some((t) => t.solo) && !soloed(track, group, tracks)) return 0;
  return track.volume;
}

/** Whether mute or solo, its own or its group's, keeps a track from being heard: what the timeline draws faded. */
export function isSilenced(track: Track, tracks: readonly Track[]): boolean {
  return trackGain({ ...track, volume: 1 }, tracks) === 0;
}

/**
 * The tracks with only `trackId` heard: soloed, and it and the group it plays through unmuted, every
 * other solo let go. What a note's loop in the Notes editor plays when it's on its own; nothing is saved.
 */
export function aloneTracks(tracks: readonly Track[], trackId: string): Track[] {
  const track = tracks.find((t) => t.id === trackId);
  const group = track ? groupOf(tracks, track) : null;
  return tracks.map((t) => ({ ...t, solo: t.id === trackId, muted: t.id === trackId || t.id === group?.id ? false : t.muted }));
}

/** The song as it's heard with only `trackId` playing (`aloneTracks`), or as it is when no track plays alone. */
export function heardAlone<S extends { tracks: Track[] }>(song: S, trackId: string | null | undefined): S {
  return trackId ? { ...song, tracks: aloneTracks(song.tracks, trackId) } : song;
}

/**
 * The tracks with `trackId` heard alongside the rest: it and the group it plays through unmuted, and soloed
 * when another track is, every other track as it was. A Keys track while its keyboard is open
 * (src/ui/song/PlayKeys.tsx), so a key always sounds; nothing is saved.
 */
export function keysTracks(tracks: readonly Track[], trackId: string): Track[] {
  const track = tracks.find((t) => t.id === trackId);
  if (!track) return [...tracks];
  const group = groupOf(tracks, track);
  const solo = tracks.some((t) => t.solo) && !soloed(track, group, tracks);
  return tracks.map((t) =>
    t.id === trackId ? { ...t, muted: false, solo: t.solo || solo } : t.id === group?.id ? { ...t, muted: false } : t,
  );
}

/** The song as it's heard with `trackId`'s keyboard open (`keysTracks`), or as it is when none is. */
export function heardWithKeys<S extends { tracks: Track[] }>(song: S, trackId: string | null | undefined): S {
  return trackId ? { ...song, tracks: keysTracks(song.tracks, trackId) } : song;
}

/**
 * The tracks as they're heard while a recording goes on one: `trackId`'s, or `start`, the new track it's making
 * (src/core/newTrackSound.ts). That track is heard whatever is muted or soloed (`keysTracks`), since the microphone goes to
 * wired headphones through it and the singer would otherwise not hear themselves. What was silent stays silent: a track
 * this unmutes plays none of what it already has.
 */
export function recordingTracks(tracks: readonly Track[], trackId: string | null, start: Track | null): Track[] {
  if (trackId === null) return start ? [...tracks, { ...start, solo: tracks.some((t) => t.solo) }] : [...tracks];
  const heard = keysTracks(tracks, trackId);
  return heard.map((t, i) => (isSilenced(tracks[i], tracks) && !isSilenced(t, heard) ? { ...t, clips: [] } : t));
}

function soloed(track: Track, group: Track | null, tracks: readonly Track[]): boolean {
  if (track.solo || group?.solo) return true;
  return !!track.isGroup && tracks.some((t) => t.solo && groupOf(tracks, t)?.id === track.id);
}
