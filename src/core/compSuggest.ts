import { lanesOf, takeFromLane, type Lane } from './comp';
import { CLIP_LEVEL } from './levels';
import { findNotes, type SungNote } from './notes';
import { nearestOnGrid } from './tighten';
import { nearestNote, scaleNotes, TUNE_ANALYSIS_RATE, TUNE_HOP } from './tune';
import type { Song, TuneScale } from './types';

/**
 * Suggest a comp: a first pick, phrase by phrase, of which of a track's recordings (its lanes,
 * src/core/comp.ts) plays, for the person to listen to and change. Tuning and timing aren't all that
 * makes a take good, so it's a place to start, written the same way a drag across a lane is
 * (`takeFromLane`), and undone the same way.
 *
 * The part is cut into phrases where most of the recordings are quiet (`phrasesOf`), so every join
 * falls in a breath. For each phrase, a recording is left out where it's too loud (it distorts, and
 * that can't be fixed later) or where it sings much less of the phrase than the others (it skipped a
 * line); of the rest, the one that plays is the one whose notes are nearest the key's (`centsOff`) and
 * start nearest the beat (`msOffBeat`), the two weighed so 25 cents off counts the same as 40 ms late.
 * Every number comes from the pitch pitch correction follows (`trackPitch`), read once a session.
 */

/** What's read from one lane's recording. */
export interface LaneReading {
  laneKey: string;
  /** The take's pitch from its first sample, a frame each `frameSeconds` (MIDI, NaN where nothing is sung). */
  pitch: Float32Array;
  /** The take's loudness, one value per `peakBucket` seconds; null where it can't be read (the web preview). */
  peaks: readonly number[] | null;
  peakBucket: number;
}

export interface CompSettings {
  /** The notes a sung note is measured against: the track's pitch correction key, or the song's. */
  tonic: number;
  scale: TuneScale;
  /** Null without a tempo: then timing isn't weighed. */
  bpm: number | null;
  /** Where bar 1 starts (src/core/grid.ts `barOneOf`), which the beats are counted from. */
  barOne: number;
}

export interface SuggestedPhrase {
  start: number;
  end: number;
  laneKey: string;
}

/** The shortest stretch where most recordings are quiet that ends a phrase (250 ms): a breath, not a consonant. */
export const MIN_GAP = 0.25;
/** A recording singing less than this share of what the most-sung one sings in a phrase skipped part of it. */
const MOST_OF_IT = 0.75;
/** What counts the same as one: this many cents off the key's note... */
const CENTS_UNIT = 25;
/** ...and this many milliseconds off the beat. */
const MS_UNIT = 40;

const FRAME = TUNE_HOP / TUNE_ANALYSIS_RATE;

/** Where each lane sings, on one grid of song time from `from`, a frame each `frameSeconds`: 1 sung, 0 quiet, -1 not there. */
function sungGrid(lane: Lane, pitch: Float32Array, from: number, frames: number, frameSeconds: number): Int8Array {
  const out = new Int8Array(frames).fill(-1);
  for (let k = 0; k < frames; k++) {
    const t = from + k * frameSeconds;
    if (t < lane.start || t >= lane.start + lane.length) continue;
    const j = Math.round((lane.offset + t - lane.start) / frameSeconds);
    out[k] = j >= 0 && j < pitch.length && !Number.isNaN(pitch[j]) ? 1 : 0;
  }
  return out;
}

/**
 * The part cut into phrases: from the first lane's start to the last one's end, cut in the middle of
 * each stretch of at least `MIN_GAP` where fewer than half the lanes there are singing. Only phrases
 * someone sings in are returned.
 */
export function phrasesOf(lanes: readonly Lane[], pitches: ReadonlyMap<string, Float32Array>, frameSeconds = FRAME): { start: number; end: number }[] {
  const there = lanes.filter((l) => pitches.has(l.key));
  if (there.length === 0) return [];
  const from = Math.min(...there.map((l) => l.start));
  const to = Math.max(...there.map((l) => l.start + l.length));
  const frames = Math.max(0, Math.ceil((to - from) / frameSeconds));
  const grids = there.map((l) => sungGrid(l, pitches.get(l.key)!, from, frames, frameSeconds));
  const quiet = new Uint8Array(frames);
  const sungAt = new Uint8Array(frames);
  for (let k = 0; k < frames; k++) {
    let present = 0;
    let sung = 0;
    for (const g of grids) {
      if (g[k] < 0) continue;
      present++;
      if (g[k] === 1) sung++;
    }
    quiet[k] = present === 0 || sung * 2 < present ? 1 : 0;
    sungAt[k] = sung > 0 ? 1 : 0;
  }
  const cuts: number[] = [];
  for (let k = 0; k < frames; k++) {
    if (!quiet[k]) continue;
    let end = k;
    while (end < frames && quiet[end]) end++;
    if ((end - k) * frameSeconds >= MIN_GAP) cuts.push(from + ((k + end) / 2) * frameSeconds);
    k = end;
  }
  const edges = [from, ...cuts, to];
  const out: { start: number; end: number }[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = Math.floor((edges[i] - from) / frameSeconds);
    const b = Math.ceil((edges[i + 1] - from) / frameSeconds);
    let any = false;
    for (let k = Math.max(0, a); k < Math.min(frames, b) && !any; k++) any = sungAt[k] === 1;
    if (any) out.push({ start: edges[i], end: edges[i + 1] });
  }
  return out;
}

/** A lane's notes in a phrase, in song time: those whose middle falls inside it. */
function notesIn(lane: Lane, notes: readonly SungNote[], phrase: { start: number; end: number }): { start: number; length: number; centre: number }[] {
  return notes
    .map((n) => ({ start: lane.start + n.start - lane.offset, length: n.end - n.start, centre: n.centre }))
    .filter((n) => {
      const middle = n.start + n.length / 2;
      return middle >= phrase.start && middle < phrase.end;
    });
}

/** How far a phrase's notes are from the key's, in cents, each note weighed by its length. */
export function centsOff(notes: readonly { length: number; centre: number }[], keyNotes: readonly number[]): number {
  let sum = 0;
  let weight = 0;
  for (const n of notes) {
    sum += Math.abs(n.centre - nearestNote(n.centre, keyNotes, null)) * 100 * n.length;
    weight += n.length;
  }
  return weight > 0 ? sum / weight : 0;
}

/** How far a phrase's notes start from the nearest eighth note of the beat (lined up with bar 1 at `origin`), on average, in milliseconds. */
export function msOffBeat(notes: readonly { start: number }[], bpm: number, origin: number): number {
  if (notes.length === 0) return 0;
  const step = 60 / bpm / 2;
  return (notes.reduce((sum, n) => sum + Math.abs(n.start - nearestOnGrid(n.start, step, 0, origin)), 0) / notes.length) * 1000;
}

/** Whether a lane hits the top anywhere in a phrase. */
function tooLoudIn(lane: Lane, reading: LaneReading, phrase: { start: number; end: number }): boolean {
  if (!reading.peaks) return false;
  const from = Math.max(0, Math.floor((lane.offset + phrase.start - lane.start) / reading.peakBucket));
  const to = Math.min(reading.peaks.length, Math.ceil((lane.offset + phrase.end - lane.start) / reading.peakBucket));
  for (let i = from; i < to; i++) if (reading.peaks[i] >= CLIP_LEVEL) return true;
  return false;
}

/** How many frames of a phrase a lane sings. */
function sungFrames(lane: Lane, pitch: Float32Array, phrase: { start: number; end: number }, frameSeconds: number): number {
  const from = Math.max(0, Math.floor((lane.offset + phrase.start - lane.start) / frameSeconds));
  const to = Math.min(pitch.length, Math.ceil((lane.offset + phrase.end - lane.start) / frameSeconds));
  let n = 0;
  for (let j = from; j < to; j++) if (!Number.isNaN(pitch[j])) n++;
  return n;
}

/**
 * Which lane plays in each phrase, given what was read from each. A phrase no lane covers whole, or
 * no lane sings notes in, is left as it is (not listed).
 */
export function suggestComp(lanes: readonly Lane[], readings: readonly LaneReading[], s: CompSettings, frameSeconds = FRAME): SuggestedPhrase[] {
  const byKey = new Map(readings.map((r) => [r.laneKey, r]));
  const pitches = new Map(readings.map((r) => [r.laneKey, r.pitch]));
  const keyNotes = scaleNotes(s.tonic, s.scale);
  const notesOf = new Map(readings.map((r) => [r.laneKey, findNotes(r.pitch, frameSeconds)]));
  const out: SuggestedPhrase[] = [];
  for (const phrase of phrasesOf(lanes, pitches, frameSeconds)) {
    const covering = lanes.filter((l) => byKey.has(l.key) && l.start <= phrase.start + 1e-6 && l.start + l.length >= phrase.end - 1e-6);
    const sung = covering.map((l) => ({ lane: l, frames: sungFrames(l, byKey.get(l.key)!.pitch, phrase, frameSeconds), notes: notesIn(l, notesOf.get(l.key)!, phrase) }));
    const most = Math.max(0, ...sung.map((x) => x.frames));
    let candidates = sung.filter((x) => x.notes.length > 0 && x.frames >= most * MOST_OF_IT);
    // Too loud is left out, unless every one is.
    const clean = candidates.filter((x) => !tooLoudIn(x.lane, byKey.get(x.lane.key)!, phrase));
    if (clean.length > 0) candidates = clean;
    let best: { key: string; score: number } | null = null;
    for (const x of candidates) {
      const score = centsOff(x.notes, keyNotes) / CENTS_UNIT + (s.bpm && s.bpm > 0 ? msOffBeat(x.notes, s.bpm, s.barOne) / MS_UNIT : 0);
      if (!best || score < best.score) best = { key: x.lane.key, score };
    }
    if (best) out.push({ start: phrase.start, end: phrase.end, laneKey: best.key });
  }
  return out;
}

/**
 * The song with the suggested lane playing in each phrase on the track, as dragging across each lane
 * would. Lanes are looked up in the song as it is now, so one that's gone since is skipped.
 */
export function applySuggestedComp(song: Song, trackId: string, phrases: readonly SuggestedPhrase[], newId: () => string, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track) return song;
  const lanes = new Map(lanesOf(song, track).map((l) => [l.key, l]));
  let next = track;
  for (const p of phrases) {
    const lane = lanes.get(p.laneKey);
    if (lane) next = takeFromLane(next, lane, p.start, p.end, newId);
  }
  if (next === track) return song;
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? next : t)), updatedAt: now.toISOString() };
}

/** What the panel says after: how many phrases, then each take used and for how many, most first. */
export function suggestedLines(song: Pick<Song, 'takes'>, lanes: readonly Lane[], phrases: readonly SuggestedPhrase[]): string[] {
  if (phrases.length === 0) return [];
  const counts = new Map<string, number>();
  for (const p of phrases) {
    const lane = lanes.find((l) => l.key === p.laneKey);
    const name = song.takes.find((t) => t.id === lane?.takeId)?.name ?? lane?.name;
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const each = [...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} for ${n === 1 ? '1 phrase' : `${n} phrases`}`);
  return [`Suggested a comp of ${phrases.length === 1 ? '1 phrase' : `${phrases.length} phrases`}:`, ...each];
}

/** Why nothing could be suggested. */
export const NOTHING_TO_COMP = "Couldn't hear notes to compare in these takes. Suggest a comp works on singing, or on one instrument played a note at a time.";
