/**
 * Comping: one part made from the best stretches of several recordings of it. The recordings a track
 * can take a stretch from are its lanes (`lanesOf`): the passes of a loop recording, found from the
 * takes, and the recordings kept in `Track.lanes` when a newer one was recorded over them
 * (`recordOver`), each placed whole on the timeline. What plays is still the track's clips: using a
 * lane for a stretch (`takeFromLane`) cuts a hole in them and puts that stretch of the lane in it, with the
 * same crossfade at each join as a punch-in (`fitInto`, `PUNCH_FADE`), from audio the lanes have on both
 * sides of it. The takes themselves are never cut, so a stretch can go back to any lane at any time.
 */

import { barIndexAt, barSeconds, barStart, beatSeconds, snapPoint, type SnapGrid } from './grid';
import { fitInto, PUNCH_FADE } from './punch';
import { MIN_CLIP, setFade } from './timeline';
import type { Clip, Song, Take, Track } from './types';

/** A recording a stretch of the track can be taken from, placed whole on the timeline. */
export interface Lane {
  /** The same for the same recording at the same place, whatever the clip ids. */
  key: string;
  takeId: string;
  /** "Loop 2" for a pass of a loop recording, otherwise the take's name. */
  name: string;
  start: number;
  offset: number;
  length: number;
}

/** Where a clip's take would begin on the timeline: two clips of one recording at one place share it. */
function anchorOf(c: Pick<Clip, 'start' | 'offset'>): number {
  return c.start - c.offset;
}

function laneKey(takeId: string, anchor: number): string {
  return `${takeId}@${Math.round(anchor * 1000)}`;
}

/** The loop passes of the recording a take came from, in order. */
function passesOf(takes: readonly Take[], take: Take): Take[] {
  const id = take.loop?.id;
  if (!id) return [];
  return takes.filter((t) => t.loop?.id === id).sort((a, b) => a.loop!.pass - b.loop!.pass);
}

/**
 * The recordings this track can take a stretch from, oldest first: every pass of a loop recording any
 * of its clips or kept lanes came from (lined up where that clip's pass begins), and the recordings
 * kept in `Track.lanes`. Ones whose take is gone (deleted) are left out.
 */
export function lanesOf(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips' | 'lanes'>): Lane[] {
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  const out = new Map<string, Lane & { order: string }>();
  const add = (take: Take, start: number, offset: number, length: number) => {
    if (length < MIN_CLIP) return;
    const key = laneKey(take.id, start - offset);
    if (out.has(key)) return;
    const name = take.loop ? `Loop ${take.loop.pass}` : take.name;
    const order = `${take.recordedAt} ${String(take.loop?.pass ?? 0).padStart(4, '0')}`;
    out.set(key, { key, takeId: take.id, name, start, offset, length, order });
  };
  for (const c of [...(track.lanes ?? []), ...track.clips]) {
    const take = takes.get(c.takeId);
    if (!take) continue;
    if (take.loop) {
      // Where this clip's pass begins on the timeline; every pass lines up there.
      const passStart = c.start - (c.offset - take.loop.at);
      for (const p of passesOf(song.takes, take)) {
        // A first pass can begin a moment before its recording does (`at` below zero). The lane begins
        // where the recording does: a clip can't play from before the start of its file.
        const offset = Math.max(0, p.loop!.at);
        add(p, passStart + (offset - p.loop!.at), offset, p.duration - offset);
      }
    } else if (track.lanes?.includes(c)) {
      add(take, c.start, c.offset, c.length);
    }
  }
  return [...out.values()].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0)).map(({ order: _order, ...lane }) => lane);
}

/** The lane a clip on the track plays a stretch of, or null (a clip that isn't from any lane). */
export function laneOf(clip: Pick<Clip, 'takeId' | 'start' | 'offset'>, lanes: readonly Lane[]): Lane | null {
  const key = laneKey(clip.takeId, anchorOf(clip));
  return lanes.find((l) => l.key === key) ?? null;
}

/** Whether a track has more than one recording to choose between, so its lanes are worth showing. */
export function hasLanes(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips' | 'lanes'>): boolean {
  return lanesOf(song, track).length > 1;
}

/**
 * Joins clips of one recording at one place that meet or overlap (two crossfaded sides of a join), so
 * picking the same lane for stretch after stretch leaves one clip rather than many, its inner fades
 * going with the join; played overlapping, the same sound twice would come out louder there.
 */
function joinTouching(clips: readonly Clip[]): Clip[] {
  const sorted = [...clips].sort((a, b) => a.start - b.start);
  const out: Clip[] = [];
  for (const c of sorted) {
    const last = out[out.length - 1];
    // Only at the same volume, or joining would change how loud one part plays.
    if (last && last.takeId === c.takeId && (last.db ?? 0) === (c.db ?? 0) && Math.abs(anchorOf(last) - anchorOf(c)) < 1e-3 && c.start <= last.start + last.length + 1e-3) {
      const lastEnd = last.start + last.length;
      const end = c.start + c.length;
      const joined: Clip = { ...last, length: Math.max(lastEnd, end) - last.start };
      delete joined.fadeOut;
      const fadeOut = end >= lastEnd ? c.fadeOut : last.fadeOut;
      if (fadeOut) joined.fadeOut = fadeOut;
      out[out.length - 1] = joined;
    } else {
      out.push(c);
    }
  }
  return out;
}

/**
 * The track with the lane playing from `from` to `to` (held to the lane's own length), in place of
 * whatever played there. Unchanged when too little of the stretch falls on the lane.
 */
export function takeFromLane(track: Track, lane: Lane, from: number, to: number, newId: () => string): Track {
  const start = Math.max(Math.min(from, to), lane.start);
  const end = Math.min(Math.max(from, to), lane.start + lane.length);
  if (end - start < MIN_CLIP) return track;
  const piece: Clip = setFade(
    setFade({ id: newId(), takeId: lane.takeId, start, offset: lane.offset + (start - lane.start), length: end - start }, 'in', PUNCH_FADE),
    'out',
    PUNCH_FADE,
  );
  return { ...track, clips: joinTouching(fitInto(track.clips, piece, { from: lane.start, to: lane.start + lane.length }, newId)) };
}

/**
 * The track after a new recording lands on it: `playing` plays (the whole recording, or the stretch a
 * punch-in kept) and whatever it covered stops playing there but is kept as a lane, as is the new
 * recording whole (`whole`, where it was placed before any cut). With nothing under it, it's simply
 * added, and no lanes are made.
 */
export function recordOver(song: Pick<Song, 'takes'>, track: Track, playing: Clip, whole: Omit<Clip, 'id'>, newId: () => string): Track {
  const range = { start: playing.start, end: playing.start + playing.length };
  const covered = track.clips.filter((c) => Math.min(c.start + c.length, range.end) - Math.max(c.start, range.start) >= MIN_CLIP);
  if (covered.length === 0) return { ...track, clips: [...track.clips, playing] };
  const known = lanesOf(song, track);
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  const kept: Clip[] = [...(track.lanes ?? [])];
  const keep = (c: Omit<Clip, 'id'>) => {
    // Passes of a loop recording are found from the takes; only other recordings need keeping.
    if (takes.get(c.takeId)?.loop) return;
    if (laneOf(c, known) || kept.some((k) => k.takeId === c.takeId && Math.abs(anchorOf(k) - anchorOf(c)) < 1e-3)) return;
    kept.push({ id: newId(), takeId: c.takeId, start: c.start, offset: c.offset, length: c.length });
  };
  for (const c of covered) keep(c);
  keep(whole);
  // A crossfade where the track plays on across either end, from the audio the recording has there.
  const audio = { from: whole.start - whole.offset, to: whole.start + whole.length };
  const next: Track = { ...track, clips: fitInto(track.clips, playing, audio, newId) };
  if (kept.length > 0) next.lanes = kept;
  return next;
}

/**
 * Where a stretch picked by dragging from `a` to `b` begins and ends: on Snap's grid (`snap`, `snapGridFor`)
 * while Snap is on, just what the drag covered while it's off. A tap (no drag) is the bar it's in, on the
 * song's bars lined up with bar 1 (the second it's in without a tempo).
 */
export function pickedStretch(a: number, b: number, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, snap: SnapGrid | null): { start: number; end: number } {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const beat = beatSeconds(song);
  const tapped = hi - lo < (snap && beat > 0 ? beat / 4 : 0.05);
  if (tapped) {
    if (beat <= 0) return { start: Math.floor(lo), end: Math.floor(lo) + 1 };
    const start = barStart(song, barIndexAt(song, lo));
    return { start, end: start + barSeconds(song) };
  }
  if (!snap) return { start: lo, end: hi };
  const start = snapPoint(lo, snap);
  return { start, end: Math.max(start + snap.step, snapPoint(hi, snap)) };
}

/** The song with a new recording landed on one of its tracks (`recordOver`). */
export function landRecording(song: Song, trackId: string, playing: Clip, whole: Omit<Clip, 'id'>, newId: () => string, now: Date): Song {
  return {
    ...song,
    tracks: song.tracks.map((tr) => (tr.id === trackId ? recordOver(song, tr, playing, whole, newId) : tr)),
    updatedAt: now.toISOString(),
  };
}

/**
 * The song with the lane (by `Lane.key`) playing from `from` to `to` on the track (`takeFromLane`).
 * The lane is looked up in the song as it is now, so a stale one picked before an edit does nothing.
 */
export function compStretch(song: Song, trackId: string, laneKey: string, from: number, to: number, newId: () => string, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  const lane = track ? lanesOf(song, track).find((l) => l.key === laneKey) : undefined;
  if (!track || !lane) return song;
  const next = takeFromLane(track, lane, from, to, newId);
  if (next === track) return song;
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? next : t)), updatedAt: now.toISOString() };
}

/** Where each lane plays now on the track: the stretches of the track's clips that come from it. */
export function playingStretches(track: Pick<Track, 'clips'>, lanes: readonly Lane[]): Map<string, { start: number; end: number }[]> {
  const out = new Map<string, { start: number; end: number }[]>();
  for (const c of track.clips) {
    const lane = laneOf(c, lanes);
    if (!lane) continue;
    const list = out.get(lane.key) ?? [];
    list.push({ start: c.start, end: c.start + c.length });
    out.set(lane.key, list);
  }
  return out;
}
