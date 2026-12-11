import type { Clip, OutputKind, Settings, Song, Take, Track } from './types';

/**
 * The arithmetic of the layered timeline, kept here rather than in Swift so it can be tested.
 * The audio engine (modules/song-audio) only plays what `scheduleOf` lists and records; where a
 * recording lands, what the metronome clicks and how loud each track is are all decided here.
 */

/** Clips shorter than this after a trim or split aren't worth keeping. */
export const MIN_CLIP = 0.05;

export function clipEnd(clip: Clip): number {
  return clip.start + clip.length;
}

/** Where the last clip ends: how long the arrangement is. */
export function songLength(song: Song): number {
  let end = 0;
  for (const t of song.tracks) for (const c of t.clips) end = Math.max(end, clipEnd(c));
  return end;
}

/** How loud a track plays: silent when muted, or when another track is soloed and this one isn't. */
export function trackGain(track: Track, tracks: readonly Track[]): number {
  if (track.muted) return 0;
  if (tracks.some((t) => t.solo) && !track.solo) return 0;
  return track.volume;
}

export interface MixEntry {
  trackId: string;
  gain: number;
  pan: number;
}

export function mixOf(song: Song): MixEntry[] {
  return song.tracks.map((t) => ({ trackId: t.id, gain: trackGain(t, song.tracks), pan: t.pan }));
}

/** One clip as the engine plays it: which file, where on the timeline, which part of the file. */
export interface ScheduledClip {
  trackId: string;
  /** Relative to the song's folder, like `Take.file`. */
  file: string;
  start: number;
  offset: number;
  length: number;
}

export function scheduleOf(song: Song): ScheduledClip[] {
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  const out: ScheduledClip[] = [];
  for (const track of song.tracks) {
    for (const c of track.clips) {
      const take = takes.get(c.takeId);
      if (!take || c.length <= 0) continue;
      out.push({ trackId: track.id, file: take.file, start: c.start, offset: c.offset, length: c.length });
    }
  }
  return out;
}

// ==== Where a recording lands ====

/** What iOS says about the delays in the sound path, from the engine at the end of a recording. */
export interface LatencyReport {
  inputLatency: number;
  outputLatency: number;
  output: OutputKind;
}

/**
 * How late a recording arrives relative to what was playing: the time sound took to get out to the
 * ear plus the time it took to come back in from the microphone, plus the extra the person measured
 * or set for this kind of output (Settings, Recording delay). Bluetooth headphones add the most.
 */
export function recordingDelay(report: LatencyReport, settings: Pick<Settings, 'extraDelay'>): number {
  return Math.max(0, report.inputLatency + report.outputLatency + (settings.extraDelay[report.output] ?? 0));
}

/**
 * Places a finished recording on the timeline. `firstSampleAt` is the timeline time the engine says
 * the first recorded sample arrived; taking `delay` off gives when it was actually performed. Any
 * part before `from` (the count-in, which the microphone also heard) is trimmed off the clip but kept
 * in the take, so it can be pulled back with a trim. Null when nothing is left.
 */
export function placeRecording(args: { firstSampleAt: number; duration: number; from: number; delay: number }): Omit<Clip, 'id' | 'takeId'> | null {
  const performedAt = args.firstSampleAt - args.delay;
  const offset = Math.max(0, args.from - performedAt, -performedAt);
  const length = args.duration - offset;
  if (length < MIN_CLIP) return null;
  return { start: performedAt + offset, offset, length };
}

/**
 * Whether to send the microphone to the headphones while recording. Only wired headphones: on the
 * speaker the microphone would hear itself and howl, and Bluetooth arrives too late to sing along to.
 */
export function shouldMonitor(setting: boolean, output: OutputKind): boolean {
  return setting && output === 'wired';
}

// ==== Editing clips ====

/** Moves a clip along the timeline; it can't start before the song does. */
export function moveClip(clip: Clip, by: number): Clip {
  return { ...clip, start: Math.max(0, clip.start + by) };
}

/**
 * Moves the clip's front edge by `by` seconds (positive shortens it from the front), keeping the
 * rest of the audio where it was. It can't go before the take's start or past its own end.
 */
export function trimStart(clip: Clip, by: number): Clip {
  const lo = Math.max(-clip.offset, -clip.start);
  const hi = clip.length - MIN_CLIP;
  const d = Math.min(hi, Math.max(lo, by));
  return { ...clip, start: clip.start + d, offset: clip.offset + d, length: clip.length - d };
}

/** Moves the clip's back edge by `by` seconds (negative shortens it), within the take's length. */
export function trimEnd(clip: Clip, take: Take, by: number): Clip {
  const most = take.duration - clip.offset;
  const length = Math.min(most, Math.max(MIN_CLIP, clip.length + by));
  return { ...clip, length };
}

/** Cuts a clip in two at timeline time `at`; null when `at` isn't inside it with room on both sides. */
export function splitClip(clip: Clip, at: number, secondId: string): [Clip, Clip] | null {
  const into = at - clip.start;
  if (into < MIN_CLIP || clip.length - into < MIN_CLIP) return null;
  return [
    { ...clip, length: into },
    { ...clip, id: secondId, start: at, offset: clip.offset + into, length: clip.length - into },
  ];
}

// ==== The metronome ====

export interface Click {
  time: number;
  /** The first beat of a bar, played higher. */
  accent: boolean;
}

/**
 * The clicks for one run of the transport. Playback starts at `startAt`, which is `from` less the
 * count-in. The count-in counts back from `from`; the metronome (when on) follows the song's own bar
 * grid from 0, so it lines up with what was recorded to it before. No tempo, no clicks.
 */
export function clicksFor(args: {
  bpm: number | null;
  beatsPerBar: number;
  from: number;
  until: number;
  countInBars: number;
  metronome: boolean;
}): { startAt: number; clicks: Click[] } {
  const { bpm, beatsPerBar, from, until } = args;
  if (!bpm || bpm <= 0) return { startAt: from, clicks: [] };
  const beat = 60 / bpm;
  const countInBeats = Math.max(0, Math.round(args.countInBars)) * beatsPerBar;
  const startAt = from - countInBeats * beat;
  const clicks: Click[] = [];
  for (let i = countInBeats; i > 0; i--) clicks.push({ time: from - i * beat, accent: (countInBeats - i) % beatsPerBar === 0 });
  if (args.metronome) {
    // Small tolerance so a `from` that is a beat, give or take float error, still clicks on it.
    let n = Math.ceil(from / beat - 1e-6);
    for (let t = n * beat; t <= until + 1e-9; n++, t = n * beat) clicks.push({ time: t, accent: n % beatsPerBar === 0 });
  }
  return { startAt, clicks };
}

/** Bar and beat (both from 1) at timeline time `t`, e.g. "5.3". Null with no tempo. */
export function barBeat(t: number, bpm: number | null, beatsPerBar: number): string | null {
  if (!bpm || bpm <= 0) return null;
  const beats = Math.floor(Math.max(0, t) / (60 / bpm) + 1e-6);
  return `${Math.floor(beats / beatsPerBar) + 1}.${(beats % beatsPerBar) + 1}`;
}

/** "0:07", "3:42", "1:02:05". */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds + 1e-6));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** "0:07.4": to a tenth, for the playhead and clip positions. */
export function formatTenths(seconds: number): string {
  const tenths = Math.max(0, Math.floor(seconds * 10 + 1e-6));
  return `${formatTime(tenths / 10)}.${tenths % 10}`;
}

/** Seconds between labeled marks on the ruler, so labels sit at least `minGap` pixels apart. */
export function rulerStep(pixelsPerSecond: number, minGap = 56): number {
  for (const step of [1, 2, 5, 10, 15, 30, 60, 120, 300]) if (step * pixelsPerSecond >= minGap) return step;
  return 600;
}
