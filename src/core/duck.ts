import type { ScheduledClip } from './timeline';
import type { DrumSound, KitSound, Song, Track, TrackDuck, VolumePoint } from './types';
import { drumPlan } from './drums';
import { isDrumSound, soundLabel } from './drumRows';
import { echoTime, echoTimeLabel } from './effects';
import { MIN_NOTE_GAP, noteOnsets, ONSET_BUCKET } from './tighten';
import { beatUnitOf } from './timeSignature';
import { heardLinePoints, lineDbAt, lineOn, trackGain } from './volume';
import { groupOf, membersOf } from './groups';
import { lateFadePoints } from './fades';

/**
 * Turning a track down under another (ducking): while the track it's under sounds, it goes down by
 * `db`, and it comes back up in the gaps. The dips are worked out here, from how loud the other
 * track's recordings are, and added to the track's own volume line, which the engine already follows
 * as the song plays and in a mixdown. So nothing listens live: the dips follow the other track's
 * recordings as they were recorded, before its own volume and effects.
 *
 * Or it goes down on each hit of the other track (`TrackDuck.onHits`) and is back up a note later, the
 * pump of dance music. A kick every beat never stops sounding by the rule above, so this follows where
 * hits start (`hitTimes`) rather than how long they last.
 */

/** Seconds of a recording per level read (`Levels`), the same as a waveform's. */
export const LEVEL_BUCKET = 0.05;

/** The loudest sample in each `LEVEL_BUCKET` of a recording, 0 to 1, by file as `Take.file` names it. */
export type Levels = Readonly<Record<string, readonly number[]>>;

/** How far a track can be turned down, in dB. */
export const DUCK_LEAST = 2;
export const DUCK_MOST = 12;
export const DEFAULT_DUCK_DB = 6;

/** How far under the loudest moment of the other track's takes it still counts as sounding: below this is breath and room. */
export const DUCK_BELOW_LOUDEST = 24;
/** Quieter than this (dB below full scale) never counts, so a take of near silence doesn't. */
export const DUCK_FLOOR_DB = -50;
/** Seconds to go down once the other track sounds: fast, so its first word isn't covered. */
export const DUCK_ATTACK = 0.05;
/** Gaps shorter than this stay down, so the track doesn't flutter between words. */
export const DUCK_HOLD = 0.3;
/** Seconds to come back up after the other track stops. */
export const DUCK_RELEASE = 0.5;

/** How long a track can take to come back up after a hit, in beats: an eighth note, a dotted eighth and a quarter (in 4/4). */
export const DUCK_BACK_BEATS: readonly number[] = [0.5, 0.75, 1];
export const DEFAULT_DUCK_BACK = 0.75;
export const DEFAULT_DUCK_SOUND: KitSound = 'kick';
/** Seconds to go down before a hit, all the way by the hit itself. The engine moves a line about every 10 ms, so this is two of its steps. */
export const HIT_ATTACK = 0.02;
/** The way back up after a hit, as [share of the time, share still down]: slow to leave the bottom, so the hit has room, then quickly up. */
const HIT_BACK: readonly (readonly [number, number])[] = [
  [0, 1],
  [1 / 3, 0.7],
  [7 / 9, 0.12],
  [1, 0],
];

/**
 * The tracks and groups `track` can go under: every other one, except the group it's in and, for a
 * group, the tracks in it, since it would be going under itself (src/core/groups.ts).
 */
export function duckChoices(tracks: readonly Track[], track: Track): Track[] {
  const own = groupOf(tracks, track)?.id;
  return tracks.filter((t) => t.id !== track.id && t.id !== own && !(track.isGroup && groupOf(tracks, t)?.id === track.id));
}

/** The track's ducking when it's on and under another track or group it can go under (`duckChoices`), or null. */
export function duckOf(track: Track, tracks: readonly Track[]): TrackDuck | null {
  const d = track.duck;
  if (!d?.on || !duckChoices(tracks, track).some((t) => t.id === d.under)) return null;
  return d;
}

/** The tracks whose recordings sound when `trackId` does: a group's tracks, or the track itself. */
export function soundingTracks(tracks: readonly Track[], trackId: string): string[] {
  const t = tracks.find((x) => x.id === trackId);
  return t?.isGroup ? membersOf(tracks, t.id).map((m) => m.id) : [trackId];
}

/** The recordings whose levels the dips need: what plays on each track or group some track is under while it sounds, and is heard. */
export function duckFiles(song: Song, schedule: readonly ScheduledClip[]): string[] {
  const under = song.tracks.map((t) => duckOf(t, song.tracks)).flatMap((d) => (d && !d.onHits && isHeard(song, d.under) ? [d.under] : []));
  const keys = new Set(under.flatMap((id) => soundingTracks(song.tracks, id)));
  return [...new Set(schedule.filter((c) => keys.has(c.trackId)).map((c) => c.file))];
}

/** Whether `trackId` can be heard now: not muted, and not left out by another track's solo. */
export function isHeard(song: Song, trackId: string): boolean {
  const t = song.tracks.find((x) => x.id === trackId);
  return !!t && trackGain(t, song.tracks) > 0;
}

/**
 * The spans of song time (start, end) when any of `trackIds` sounds (a group's tracks together): its recordings' levels within
 * `DUCK_BELOW_LOUDEST` of the loudest in its takes and above `DUCK_FLOOR_DB`, with gaps shorter than `DUCK_HOLD` filled in. A recording
 * whose levels aren't read yet counts as silent.
 */
export function soundingSpans(trackIds: readonly string[], schedule: readonly ScheduledClip[], levels: Levels): [number, number][] {
  const clips = schedule.filter((c) => trackIds.includes(c.trackId) && levels[c.file]);
  const buckets: { at: number; level: number }[] = [];
  for (const c of clips) {
    const read = levels[c.file];
    const first = Math.floor(c.offset / LEVEL_BUCKET);
    const last = Math.ceil((c.offset + c.length) / LEVEL_BUCKET);
    for (let i = Math.max(0, first); i < Math.min(read.length, last); i++) {
      const from = Math.max(c.offset, i * LEVEL_BUCKET);
      const to = Math.min(c.offset + c.length, (i + 1) * LEVEL_BUCKET);
      if (to > from) buckets.push({ at: c.start + from - c.offset, level: read[i] * (c.gain ?? 1) });
    }
  }
  // Against the whole of each take, not only the part a clip plays: a quiet stretch of a loud take isn't singing.
  // Each at the clip's own volume, as it's heard.
  const loudest = clips.reduce((m, c) => levels[c.file].reduce((n, v) => Math.max(n, v * (c.gain ?? 1)), m), 0);
  const floor = Math.max(loudest * Math.pow(10, -DUCK_BELOW_LOUDEST / 20), Math.pow(10, DUCK_FLOOR_DB / 20));
  const loud = buckets.filter((b) => b.level >= floor).sort((a, b) => a.at - b.at);
  const spans: [number, number][] = [];
  for (const b of loud) {
    const end = b.at + LEVEL_BUCKET;
    const prev = spans[spans.length - 1];
    if (prev && b.at - prev[1] < DUCK_HOLD) prev[1] = Math.max(prev[1], end);
    else spans.push([b.at, end]);
  }
  return spans.map(([a, b]) => [round(a), round(b)]);
}

const round = (t: number) => Math.round(t * 1000) / 1000;

/** What the panel says a track's ducking does: under `under` by `db`, as `d` has it. */
export function duckHint(song: Song, under: Track | null, d: TrackDuck | undefined, db: number): string {
  if (!under) return 'Pick a track for this one to go under.';
  const name = under.name;
  if (!isHeard(song, under.id)) return `You can't hear the ${name} right now, so this track stays where it is.`;
  const by = `${Math.round(db)} dB`;
  if (!d?.onHits) return `While the ${name} sounds, this track goes down ${by}. It comes back up when the ${name} stops.`;
  const time = echoTimeLabel(duckBack(d), song.bpm, beatUnitOf(song));
  const back = `It comes back up over ${song.bpm ? `a ${time.replace(/^D/, 'd')} note` : time}.`;
  const parts = soundingTracks(song.tracks, under.id).flatMap((id) => song.tracks.find((t) => t.id === id) ?? []);
  if (hasDrumHits(song.tracks, under.id)) {
    // A row of the person's own is named by the track that has it.
    const named = parts.find((t) => t.drums?.rows?.[duckSound(d)])?.drums ?? {};
    const drum = soundLabel(named, duckSound(d)).toLowerCase();
    // Only when every track in it is Drums: a group's recordings and Keys hit too.
    const silent = parts.every((t) => t.drums && !drumPlan(song, t)?.hits.some((h) => h.sound === duckSound(d)));
    if (silent) return `There are no ${drum} hits on the ${name}, so this track stays where it is.`;
    return `Each time the ${drum} hits on the ${name}, this track goes down ${by}. ${back}`;
  }
  const recorded = parts.some((t) => !t.notes);
  return `Each time a note starts on the ${name}, this track goes down ${by}. ${back}${recorded ? ' It works best under drums or anything plucked: a smooth part may have no clear hits.' : ''}`;
}

/** Which drum a track going down on each hit follows, on a Drums track. */
export function duckSound(d: Pick<TrackDuck, 'sound'> | undefined): DrumSound {
  return d?.sound ?? DEFAULT_DUCK_SOUND;
}

/** How many beats a track going down on each hit takes to come back up. */
export function duckBack(d: Pick<TrackDuck, 'back'> | undefined): number {
  return d?.back ?? DEFAULT_DUCK_BACK;
}

/** Whether `trackId` is a Drums track or a group with one in it, so which of its drums counts as a hit is a choice. */
export function hasDrumHits(tracks: readonly Track[], trackId: string): boolean {
  const ids = soundingTracks(tracks, trackId);
  return tracks.some((t) => ids.includes(t.id) && !!t.drums);
}

/** The name in `Levels` of a recording's levels read finely enough to find hits (`ONSET_BUCKET`), beside the ones by `LEVEL_BUCKET` under the file itself. */
export function hitLevelsKey(file: string): string {
  return `${file}#hits`;
}

/** The recordings whose hits the dips need, to be read by `ONSET_BUCKET`. None for a Drums or Keys track, whose hits are known from its beats or notes. */
export function hitFiles(song: Song, schedule: readonly ScheduledClip[]): string[] {
  const under = song.tracks.map((t) => duckOf(t, song.tracks)).filter((d): d is TrackDuck => !!d?.onHits && isHeard(song, d.under));
  const ids = new Set(under.flatMap((d) => soundingTracks(song.tracks, d.under)));
  const recorded = new Set(song.tracks.filter((t) => ids.has(t.id) && !t.drums && !t.notes).map((t) => t.id));
  return [...new Set(schedule.filter((c) => recorded.has(c.trackId)).map((c) => c.file))];
}

/**
 * When `trackId` (a group's tracks together) hits, in song time: each `sound` of a Drums track, each note
 * of a Keys track, and where notes start in a recording (`noteOnsets`). Only what its clips play. Hits
 * closer than `MIN_NOTE_GAP` are one: a chord's notes, a roll, two tracks played together.
 */
export function hitTimes(song: Song, trackId: string, sound: DrumSound, schedule: readonly ScheduledClip[], levels: Levels): number[] {
  const all: number[] = [];
  for (const id of soundingTracks(song.tracks, trackId)) {
    const t = song.tracks.find((x) => x.id === id);
    if (!t) continue;
    // A made track's file starts where the song does, so its beats and notes are in file time as they are.
    const known = t.drums ? (drumPlan(song, t)?.hits.filter((h) => h.sound === sound).map((h) => h.at) ?? []) : t.notes ? t.notes.notes.map((n) => n.start) : null;
    for (const c of schedule) {
      if (c.trackId !== id) continue;
      const end = c.offset + c.length;
      const hits = known ? known.filter((h) => h >= c.offset - 1e-6 && h < end) : noteOnsets(levels[hitLevelsKey(c.file)] ?? [], ONSET_BUCKET, c.offset, end);
      for (const h of hits) all.push(c.start + h - c.offset);
    }
  }
  const out: number[] = [];
  for (const h of all.sort((a, b) => a - b)) if (out.length === 0 || h - out[out.length - 1] >= MIN_NOTE_GAP) out.push(h);
  return out;
}

/** Dips of `depth` dB at each of `hits` (in order), back up over `back` seconds, or as far as they get before the next hit. */
export function hitDips(hits: readonly number[], depth: number, back: number): VolumePoint[] {
  const out: VolumePoint[] = [];
  const push = (at: number, down: number) => out.push({ at: round(at), db: Math.round(-depth * down * 10) / 10 + 0 });
  const downAt = (share: number) => {
    for (let i = 1; i < HIT_BACK.length; i++) {
      const [a, x] = HIT_BACK[i - 1];
      const [b, y] = HIT_BACK[i];
      if (share < b) return x + ((y - x) * (share - a)) / (b - a);
    }
    return 0;
  };
  hits.forEach((hit, i) => {
    const down = hit - HIT_ATTACK;
    if (down >= 0) push(down, i > 0 ? downAt((down - hits[i - 1]) / back) : 0);
    const next = i + 1 < hits.length ? hits[i + 1] - HIT_ATTACK : Infinity;
    for (const [share, still] of HIT_BACK) if (hit + share * back < next) push(hit + share * back, still);
  });
  return out;
}

/**
 * The track's dips, as volume points (dB, 0 or below): down over `DUCK_ATTACK` before each span the
 * track it's under sounds, and back up over `DUCK_RELEASE` after. Where one span's way back up meets
 * the next one's way down, the lower of the two holds. On each hit instead, `hitDips`. Empty when it isn't ducking.
 */
export function duckDips(song: Song, track: Track, schedule: readonly ScheduledClip[], levels: Levels): VolumePoint[] {
  const d = duckOf(track, song.tracks);
  if (!d || !isHeard(song, d.under)) return [];
  const depth = Math.min(DUCK_MOST, Math.max(DUCK_LEAST, d.db));
  if (d.onHits) return hitDips(hitTimes(song, d.under, duckSound(d), schedule, levels), depth, echoTime(duckBack(d), song.bpm));
  const spans = soundingSpans(soundingTracks(song.tracks, d.under), schedule, levels);
  if (spans.length === 0) return [];
  // How far down at t: the deepest of every span's shape there.
  const down = (t: number) => {
    let most = 0;
    for (const [a, b] of spans) {
      const share = t < a - DUCK_ATTACK || t > b + DUCK_RELEASE ? 0 : t < a ? 1 - (a - t) / DUCK_ATTACK : t <= b ? 1 : 1 - (t - b) / DUCK_RELEASE;
      most = Math.max(most, share);
    }
    return most;
  };
  const times = [...new Set(spans.flatMap(([a, b]) => [a - DUCK_ATTACK, a, b, b + DUCK_RELEASE]).map((t) => round(Math.max(0, t))))].sort((x, y) => x - y);
  return times.map((at) => ({ at, db: Math.round(-depth * down(at) * 10) / 10 + 0 }));
}

/**
 * Each track's volume line as the engine takes it (time, dB, time, dB...): its own line, if it's on, silent
 * where it rests at the bottom (`heardLinePoints`), with its dips and any fades played after its effects (src/core/fades.ts) added. Empty for a track with none of them.
 */
export function trackLines(song: Song, schedule: readonly ScheduledClip[], levels: Levels): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const t of song.tracks) {
    const own = lineOn(t) ? heardLinePoints(t.volumeLine!.points) : [];
    const dips = duckDips(song, t, schedule, levels);
    out[t.id] = withDips(withDips(own, dips), lateFadePoints(schedule, t.id)).flatMap((p) => [p.at, p.db]);
  }
  return out;
}

/**
 * A line with dips added, read at every point either has. The own line's points are all kept, so two at
 * the same time (a jump) still jump.
 */
export function withDips(own: readonly VolumePoint[], dips: readonly VolumePoint[]): VolumePoint[] {
  if (dips.length === 0) return [...own];
  if (own.length === 0) return [...dips];
  const owned = new Set(own.map((p) => p.at));
  const all = [
    ...own.map((p) => ({ at: p.at, db: p.db + lineDbAt(dips, p.at) })),
    ...dips.filter((p) => !owned.has(p.at)).map((p) => ({ at: p.at, db: lineDbAt(own, p.at) + p.db })),
  ];
  // Stable, so a jump's two points keep their order.
  return all.map((p, i) => ({ p, i })).sort((x, y) => x.p.at - y.p.at || x.i - y.i).map(({ p }) => ({ at: p.at, db: Math.round(p.db * 10) / 10 }));
}

/** A track's ducking as read from a song file, or null for none. */
export function parseDuck(raw: unknown): TrackDuck | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.under !== 'string' || !r.under) return null;
  const db = typeof r.db === 'number' && Number.isFinite(r.db) ? Math.min(DUCK_MOST, Math.max(DUCK_LEAST, Math.round(r.db))) : DEFAULT_DUCK_DB;
  return {
    on: r.on === true,
    under: r.under,
    db,
    ...(r.onHits === true ? { onHits: true } : {}),
    ...(isDrumSound(r.sound) ? { sound: r.sound } : {}),
    ...(DUCK_BACK_BEATS.includes(r.back as number) ? { back: r.back as number } : {}),
  };
}
