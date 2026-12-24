import { PUNCH_FADE } from './punch';
import { MIN_CLIP, setFade, trimEnd } from './timeline';
import type { Clip, Song, Take, Track } from './types';

/**
 * The clips of a Drums or note track: windows onto the one sound the track's beats or notes make
 * (src/core/drums.ts, src/core/noteSound.ts), which starts at the song's start. A window at `start`
 * plays the sound from `offset === start`, so a clip can be moved, trimmed, split and deleted like any
 * other and the sound under it stays lined up with the song's bars. The sound is made again whenever
 * the beats or notes change, and the windows are kept (`rebindMade`).
 */

const EPS = 1e-6;

/** Whether a track's clips are windows onto a made sound. */
export function isMadeTrack(track: Pick<Track, 'drums' | 'notes'>): boolean {
  return !!track.drums || !!track.notes;
}

/** Whether a track's clips are the person's own recordings: not made from beats or notes, not a reference (someone else's), and not a group, which has none. */
export function holdsRecordings(track: Pick<Track, 'drums' | 'notes' | 'reference' | 'isGroup'>): boolean {
  return !isMadeTrack(track) && !track.reference && !track.isGroup;
}

/**
 * How much of the track's made sound the song plays: from the sound's start to the end of the song's bars and their ring-out,
 * which is the furthest a window can reach. A sound made before `Take.played` is the whole of its one clip.
 */
export function playedOf(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips'>): number | null {
  const last = [...track.clips].sort((a, b) => a.start - b.start).at(-1);
  if (!last) return null;
  const take = song.takes.find((t) => t.id === last.takeId);
  if (take?.played !== undefined) return take.played;
  return track.clips.length === 1 && last.start === 0 ? last.length : (take?.duration ?? null);
}

/** The clip moved by `by` seconds, still a window onto the sound: within the sound's `played` seconds, and playing it from where it now starts. */
export function moveMade(clip: Clip, by: number, played: number): Clip {
  const start = Math.max(0, Math.min(played - clip.length, clip.start + by));
  return { ...clip, start, offset: start };
}

/** Whether `track` plays the sound `takeId` as it is: every clip a window onto it, none past its `played` seconds, and that much written on the take (an arrangement edit moves it, src/core/arrange.ts). */
export function madePlaced(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips'>, takeId: string, played: number): boolean {
  return (
    track.clips.length > 0 &&
    song.takes.some((t) => t.id === takeId && (t.played === undefined || Math.abs(t.played - played) < 1e-3)) &&
    track.clips.every((c) => c.takeId === takeId && Math.abs(c.offset - c.start) < EPS && c.start + c.length <= played + EPS)
  );
}

/**
 * The track's clips once its sound is the take `takeId`, `played` seconds long: each window kept where it is
 * and playing the new sound, cut short where the sound no longer reaches. A last window that reached the end of
 * the old sound reaches the end of the new one, so drums made for a song that gains a bar still play under it.
 * A track with no windows (or none left) plays the whole of it.
 */
export function rebindMade(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips'>, takeId: string, played: number): Clip[] {
  const whole: Clip = { id: `${takeId}-clip`, takeId, start: 0, offset: 0, length: played };
  const was = playedOf(song, track);
  if (was === null) return [whole];
  const last = [...track.clips].sort((a, b) => a.start - b.start).at(-1)!;
  const kept: Clip[] = [];
  for (const clip of track.clips) {
    const reachedEnd = clip === last && clip.start + clip.length >= was - EPS;
    const length = (reachedEnd ? played : Math.min(played, clip.start + clip.length)) - clip.start;
    if (length < MIN_CLIP) continue;
    // trimEnd sets the length and fits the fades to it.
    kept.push(trimEnd({ ...clip, takeId, offset: clip.start }, { duration: Infinity }, length - clip.length));
  }
  return kept.length > 0 ? kept : [whole];
}

/** The made take `id`, `duration` seconds long with `played` of it played, as the song keeps it. */
export function madeTake(id: string, file: string, name: string, duration: number, played: number, now: Date): Take {
  return { id, file, name, duration, played, recordedAt: now.toISOString(), starred: false, note: '', made: true };
}

// ==== Windows as the arrangement changes (src/core/arrange.ts) ====

// The sound is made again for the new arrangement, so here a window only has to end up over the same music:
// it's never cut where a stretch goes in or out, and what it plays is always the sound at the song time it's at.
// `played` is the sound's reach (`playedOf`) before the change; each says what it is after (`playedOpened`,
// `playedClosed`), so a window that reached the end is still known to (`rebindMade`).

/** `clip` as a window from `start` to `end`. */
export const windowAt = (clip: Clip, start: number, end: number): Clip => trimEnd({ ...clip, start, offset: start }, { duration: Infinity }, end - start - clip.length);

/** How far the sound reaches once a gap of `seconds` opens at `at`. */
export function playedOpened(played: number, at: number, seconds: number): number {
  return Math.max(played, at) + seconds;
}

/** How far the sound reaches once `from` to `to` is taken out. */
export function playedClosed(played: number, from: number, to: number): number {
  return played <= from ? played : Math.max(from, played - (to - from));
}

/**
 * The windows as a gap of `seconds` opens at `at`: one across it gets longer, as a section does, and one after
 * it moves. One from the song's start still starts there, and one to the end of the sound still ends there.
 */
export function madeOpened(clips: readonly Clip[], played: number, at: number, seconds: number): Clip[] {
  return clips.map((c) => {
    const end = c.start + c.length;
    const start = c.start >= at - EPS && c.start > EPS ? c.start + seconds : c.start;
    if (end >= played - EPS) return windowAt(c, start, playedOpened(played, at, seconds));
    return windowAt(c, start, end > at + EPS ? end + seconds : end);
  });
}

/** The windows as `from` to `to` is taken out: one inside it goes, unless it's all the track has (a made track keeps one, as deleting clips leaves one). */
export function madeClosed(clips: readonly Clip[], from: number, to: number): Clip[] {
  const at = (t: number) => (t <= from ? t : Math.max(from, t - (to - from)));
  const kept = clips.map((c) => ({ c, start: at(c.start), end: at(c.start + c.length) })).filter((w) => w.end - w.start >= MIN_CLIP);
  return kept.length > 0 ? kept.map((w) => windowAt(w.c, w.start, w.end)) : [...clips];
}

/**
 * The windows as what's from `from` to `to` is copied over `at` onward, a gap `madeOpened` made ready: the copy
 * plays where the stretch it's from did. A window cut only by the copying is joined up again where the sound
 * goes on, so drums over the whole song are still one clip.
 */
export function madeCopied(clips: readonly Clip[], from: number, to: number, at: number, newId: () => string): Clip[] {
  const until = at + to - from;
  /** A piece of a window, and which of its ends were cut here rather than being the window's own. */
  type Piece = { clip: Clip; cutIn: boolean; cutOut: boolean };
  const pieces: Piece[] = [];
  const add = (c: Clip, start: number, end: number, by: number, id: string) => {
    if (end - start < MIN_CLIP) return;
    const cutIn = start > c.start + EPS;
    const cutOut = end < c.start + c.length - EPS;
    const { fadeIn, fadeOut, ...rest } = c;
    const own: Clip = { ...rest, id, ...(fadeIn && !cutIn ? { fadeIn } : {}), ...(fadeOut && !cutOut ? { fadeOut } : {}) };
    // One from the song's start only starts there because the song does: its copy goes on from what's before it.
    pieces.push({ clip: windowAt(own, start + by, end + by), cutIn: cutIn || (c.start < EPS && !fadeIn), cutOut });
  };
  for (const c of clips) {
    const end = c.start + c.length;
    add(c, c.start, Math.min(end, at), 0, c.id);
    add(c, Math.max(c.start, until), end, 0, c.start >= at - EPS ? c.id : newId());
    add(c, Math.max(c.start, from), Math.min(end, to), at - from, newId());
  }
  pieces.sort((a, b) => a.clip.start - b.clip.start);
  const out: Piece[] = [];
  for (const p of pieces) {
    const last = out.at(-1);
    const end = last ? last.clip.start + last.clip.length : 0;
    if (last && last.cutOut && p.cutIn && Math.abs(end - p.clip.start) < 1e-3 && last.clip.db === p.clip.db) {
      const joined = windowAt(last.clip, last.clip.start, p.clip.start + p.clip.length);
      out[out.length - 1] = { clip: p.clip.fadeOut ? { ...joined, fadeOut: p.clip.fadeOut } : joined, cutIn: last.cutIn, cutOut: p.cutOut };
    } else out.push(p);
  }
  // Cut and not joined up again: a short fade, so the cut doesn't click.
  return out.map(({ clip, cutIn, cutOut }) => {
    const faded = cutIn && clip.start > EPS ? setFade(clip, 'in', PUNCH_FADE) : clip;
    return cutOut ? setFade(faded, 'out', PUNCH_FADE) : faded;
  });
}
