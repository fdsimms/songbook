import { withLevelOf } from './boost';
import { FIT_SPEED_MAX, FIT_SPEED_MIN, MAX_FIT_SECONDS, fittedClip } from './fit';
import { withoutUnusedMade } from './drums';
import { barSeconds, beatSeconds } from './grid';
import { newId } from './id';
import { withTakeNotes } from './notes';
import { laidOver } from './overlap';
import { sameStretch } from './reverse';
import { replaceClip } from './song';
import { followingRecording, notesForRecording, notesForStretched, recordedAt } from './stretchedTakes';
import { MIN_CLIP } from './timeline';
import type { Clip, Song, Take, TakeNotes, Track } from './types';

/**
 * Stretching a clip: dragging one of its edges (with Stretch on in its panel) plays the same part of the
 * recording slower or faster, at the same pitch, so it fills the length it was dragged to.
 *
 * Where the edge lands, the speed that comes to, and the clip that plays the result are decided here. The
 * engine renders the sound through Apple's time-pitch (Stretch.swift), always from the recording and
 * never from a stretched copy, so stretching a clip again and again doesn't wear it down. The sound is a take of its own
 * (src/core/stretchedTakes.ts), which the clip plays in the recording's place; Undo and Back to the recorded
 * speed put the recording back.
 */

/** The part of a recording a clip plays, and how fast it plays it (1 is as recorded). */
export interface RecordedPart {
  take: Take;
  offset: number;
  length: number;
  speed: number;
}

/** Where a stretched clip starts, how long it lasts, and how fast that plays the recording. */
export interface Stretch {
  start: number;
  length: number;
  speed: number;
}

/** Speeds this close to as recorded are as recorded: nothing to render. */
const SAME_SPEED = 5e-4;

export const isRecordedSpeed = (speed: number): boolean => Math.abs(speed - 1) < SAME_SPEED;

/**
 * What a clip plays of its recording, however often it's been stretched; null when its take is gone. A
 * stretched clip whose recording is gone (deleted on another device) counts its own sound as the recording, so it
 * can still be stretched, but has nothing to go back to.
 */
export function recordedPart(song: Pick<Song, 'takes'>, clip: Pick<Clip, 'takeId' | 'offset' | 'length'>): RecordedPart | null {
  const take = song.takes.find((t) => t.id === clip.takeId);
  if (!take) return null;
  const from = take.stretched;
  const recording = from ? song.takes.find((t) => t.id === from.takeId) : undefined;
  if (!from || !recording) return { take, offset: clip.offset, length: clip.length, speed: 1 };
  return { take: recording, offset: recordedAt(from, clip.offset), length: clip.length * from.speed, speed: from.speed };
}

/** Whether a track's clips can be stretched: recordings of the person's own. Drums and Keys follow the tempo as they are, and a reference has Speed and key. */
export { holdsRecordings as canStretch } from './madeClips';

/** Why a clip playing `part` can't be stretched, or null when it can. */
export function stretchRefusal(part: RecordedPart): string | null {
  return part.length > MAX_FIT_SECONDS ? `This clip is longer than ${MAX_FIT_SECONDS / 60} minutes, the longest one that can be stretched. Split it into shorter ones.` : null;
}

/** The part at a length kept between the slowest and fastest speeds, as long as a clip has to be. */
function lengthWithin(part: RecordedPart, length: number): number {
  return Math.min(part.length / FIT_SPEED_MIN, Math.max(MIN_CLIP, part.length / FIT_SPEED_MAX, length));
}

const stretched = (part: RecordedPart, start: number, length: number): Stretch => ({ start, length, speed: part.length / length });

/**
 * The clip with one edge moved `by` seconds (later when positive) and the other where it was, as far as the speeds and
 * the song's start allow. Within `near` seconds of the recording's own length, it's that long.
 */
export function stretchEdge(part: RecordedPart, clip: Pick<Clip, 'start' | 'length'>, side: 'start' | 'end', by: number, near = 0): Stretch {
  const settled = (length: number) => (Math.abs(length - part.length) <= near ? part.length : lengthWithin(part, length));
  if (side === 'end') return stretched(part, clip.start, settled(clip.length + by));
  const end = clip.start + clip.length;
  const length = Math.min(end, settled(clip.length - by));
  return stretched(part, end - length, length);
}

/** The clip made `length` seconds long, from where it starts. */
export function stretchTo(part: RecordedPart, clip: Pick<Clip, 'start'>, length: number): Stretch {
  return stretched(part, clip.start, lengthWithin(part, length));
}

/** A length Make it exactly offers. */
export interface StretchChoice {
  label: string;
  length: number;
}

/** A clip shorter than this many bars is offered beats rather than bars. */
const LEAST_BARS = 0.75;
const CHOICES = 3;

/** The lengths Make it exactly offers: the whole numbers of bars (or beats, for a short clip) nearest the recording's own length that the speeds allow. None without a tempo. */
export function stretchChoices(song: Pick<Song, 'bpm' | 'beatsPerBar'>, part: RecordedPart): StretchChoice[] {
  const bar = barSeconds(song);
  if (bar <= 0) return [];
  const [unit, name] = part.length >= bar * LEAST_BARS ? [bar, 'bar'] : [beatSeconds(song), 'beat'];
  const least = Math.max(1, Math.ceil(part.length / FIT_SPEED_MAX / unit - 1e-9));
  const most = Math.floor(part.length / FIT_SPEED_MIN / unit + 1e-9);
  const near = Math.round(part.length / unit);
  // Only the few around the nearest can be offered, however long the clip.
  const counts = Array.from({ length: 2 * CHOICES + 1 }, (_, i) => near - CHOICES + i).filter((n) => n >= least && n <= most);
  const nearest = counts.sort((a, b) => Math.abs(a * unit - part.length) - Math.abs(b * unit - part.length) || a - b).slice(0, CHOICES);
  return nearest.sort((a, b) => a - b).map((n) => ({ label: `${n} ${name}${n === 1 ? '' : 's'}`, length: n * unit }));
}

/** The label of the choice the clip is at now, or null. */
export function choiceOf(choices: readonly StretchChoice[], length: number): string | null {
  return choices.find((c) => Math.abs(c.length - length) < 1e-3)?.label ?? null;
}

// ==== The clip that plays it ====

/** The stretched sound of `part` as a take, its file being `file`. It isn't listed in Takes; the recording is. */
export function stretchedTake(id: string, file: string, part: RecordedPart, to: Stretch, now: Date): Take {
  const take: Take = {
    id,
    file,
    name: part.take.name,
    duration: to.length,
    recordedAt: now.toISOString(),
    starred: false,
    note: '',
    made: true,
    stretched: { takeId: part.take.id, offset: part.offset, length: part.length, speed: to.speed },
  };
  return withLevelOf(followingRecording(take, part.take), part.take);
}

export const newStretchId = (now: Date): string => newId(now);

/**
 * The song with the clip playing `take`, the sound `source` (the clip as it was then) was stretched `to`. A
 * clip moved since plays it where it is now, holding the edge that wasn't dragged. Unchanged when the clip has
 * gone, or been trimmed or swapped since, as the sound no longer matches what it plays.
 */
export function playStretched(song: Song, source: Clip, to: Stretch, take: Take, makeId: () => string, now: Date): Song {
  const current = clipNow(song, source);
  if (!current) return song;
  return played({ ...song, takes: [...song.takes.filter((t) => t.id !== take.id), take] }, current, take, 0, to.length, to.start - source.start, makeId, now);
}

/** The song with a stretched clip playing its recording again, as fast as it was recorded. Unchanged for one that isn't stretched. */
export function atRecordedSpeed(song: Song, source: Clip, makeId: () => string, now: Date, start: number = source.start): Song {
  const current = clipNow(song, source);
  const part = current && recordedPart(song, current);
  if (!current || !part || part.take.id === current.takeId) return song;
  return played(song, current, part.take, part.offset, part.length, start - source.start, makeId, now);
}

/** The clip as it is in the song now, if it still plays what `source` played. */
function clipNow(song: Song, source: Clip): Clip | null {
  const current = song.tracks.flatMap((t) => t.clips).find((c) => c.id === source.id);
  return current && sameStretch(current, source) ? current : null;
}

function played(song: Song, current: Clip, take: Take, offset: number, length: number, by: number, makeId: () => string, now: Date): Song {
  // As long as they now sound, as a fitted version's fades are.
  const next: Clip = { ...fittedClip(current, { id: take.id, duration: length }, current.length / length), offset, start: Math.max(0, current.start + by) };
  const swapped = replaceClip(song, next, now);
  const tracks = swapped.tracks.map((t) => (t.clips.some((c) => c.id === next.id) ? withNotesOf(song, t, current.takeId, take) : t));
  return withoutUnusedMade(laidOver({ ...swapped, tracks }, [next.id], makeId));
}

/** The track with the notes changed by hand (src/core/notes.ts) in the sound a clip played before changed the same way in `to`, the sound it plays now. */
function withNotesOf(song: Song, track: Track, fromId: string, to: Take): Track {
  if (!track.tune?.notes) return track;
  const before = song.takes.find((t) => t.id === fromId);
  const own = track.tune.notes[fromId];
  let notes: TakeNotes | undefined = own;
  // By way of the recording, which is what both are a part of. Notes in a stretched take that were never changed there leave the recording's as they are.
  if (before?.stretched) notes = own ? notesForRecording(track.tune.notes[before.stretched.takeId], own, before.stretched) : track.tune.notes[before.stretched.takeId];
  if (!notes) return track;
  const tune = withTakeNotes(track.tune, to.id, to.stretched ? notesForStretched(notes, to.stretched) : notes);
  // A stretch the track no longer plays keeps none: it's about to be let go of.
  const done = before?.stretched && !track.clips.some((c) => c.takeId === fromId);
  return { ...track, tune: done ? withTakeNotes(tune, fromId, { edits: [], splits: [] }) : tune };
}

// ==== What the screen says ====

/** "93%", or "99.6%" where rounding would say it isn't stretched. */
export function speedLabel(speed: number): string {
  const whole = Math.round(speed * 100);
  return whole === 100 && !isRecordedSpeed(speed) ? `${(speed * 100).toFixed(1)}%` : `${whole}%`;
}

/** A take's name where it's listed beside the recording it may be a stretched copy of: "Melody idea, 93% speed". */
export function nameWithSpeed(take: Pick<Take, 'name' | 'stretched'>): string {
  return take.stretched ? `${take.name}, ${speedLabel(take.stretched.speed)} speed` : take.name;
}

/** What the badge says under where the edge is, while it's dragged. */
export function stretchBadge(speed: number): string {
  if (speed <= FIT_SPEED_MIN + SAME_SPEED) return 'Half speed, as slow as it goes';
  if (speed >= FIT_SPEED_MAX - SAME_SPEED) return 'Twice as fast, the most it goes';
  return isRecordedSpeed(speed) ? 'As recorded' : `${speedLabel(speed)} speed`;
}
