import { cleanActive } from './clean';
import { clickFor, feltBeats, feltName, isCompound } from './timeSignature';
import { barOneOf, snapPoint, type ClickGrid, type SnapGrid } from './grid';
import { effectsTail, nativeEffectLines, nativeEffects, type NativeEffectLines, type NativeEffects } from './effects';
import { FASTEST_BPM, FASTEST_COMPOUND_BPM, SLOWEST_BPM, type Clip, type FadeShape, type OutputKind, type Settings, type Song, type Take, type Track } from './types';
import { nativePlugins, type NativePlugin } from './plugins';
import { effectOrderOf } from './effectOrder';
import { sendOf, songReverbOf } from './songReverb';
import { echoSendOf, songEchoOf } from './songEcho';
import { echoSendLineOf, panLineOf, sendLineOf } from './lines';
import { LEAST_VOLUME_DB, MOST_VOLUME_DB, trackGain } from './volume';
import { fromDb } from './loudness';
import { extraDelayFor } from './output';
import { takeDbOf } from './boost';
import { trackLines, type Levels } from './duck';
import { groupOf } from './groups';
import { placedFades } from './fades';
import { placeInCopy } from './takeParts';
import { heardRoom, throughRoom, type PlacedClip } from './realRoom';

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

/** One track's level, pan and effects, as the engine applies them. */
export interface MixEntry extends NativeEffects, NativeEffectLines {
  trackId: string;
  gain: number;
  pan: number;
  /** The volume line in song time with any dips (src/core/duck.ts `trackLines`), on top of `gain`; empty for none. */
  volumeLine: number[];
  /** How much goes to the song reverb (src/core/songReverb.ts), 0 to 1, after the level and pan. */
  send: number;
  /** The pan line (src/core/lines.ts `panLineOf`), in song time, in place of `pan`; empty for none. */
  panLine: number[];
  /** The send line (src/core/lines.ts `sendLineOf`), in song time, in place of `send`; empty for none. */
  sendLine: number[];
  /** How much goes to the song echo (src/core/songEcho.ts), 0 to 1, after the level and pan. */
  echoSend: number;
  /** The echo send line (src/core/lines.ts `echoSendLineOf`), in song time, in place of `echoSend`; empty for none. */
  echoSendLine: number[];
  /** Its plugins (src/core/plugins.ts), wired in where `order` puts them. */
  plugins: NativePlugin[];
  /**
   * Every step of its chain in the order it plays (src/core/effectOrder.ts `effectOrderOf`): effects by
   * name, plugins as `plugin:` and their id. Empty is the usual order.
   */
  order: string[];
  /** The group it plays through (src/core/groups.ts `groupOf`), by its track id; empty for straight into the mix. */
  into: string;
}

/**
 * Each track's mix entry. `levels` are its recordings' levels, for the dips of a track turned down
 * under another (src/core/duck.ts); a recording not read yet makes no dips.
 */
export function mixOf(song: Song, levels: Levels): MixEntry[] {
  const lines = trackLines(song, recordedSchedule(song), levels);
  return song.tracks.map((t) => ({
    trackId: t.id,
    gain: trackGain(t, song.tracks),
    pan: t.pan,
    volumeLine: lines[t.id],
    send: sendOf(t),
    panLine: panLineOf(t),
    sendLine: sendLineOf(t),
    echoSend: echoSendOf(t),
    echoSendLine: echoSendLineOf(t),
    plugins: nativePlugins(t),
    order: effectOrderOf(t),
    into: groupOf(song.tracks, t)?.id ?? '',
    ...nativeEffects(t.effects, song.bpm, song.beatsPerBar, barOneOf(song)),
    ...nativeEffectLines(t),
  }));
}

/**
 * How long a mix of the song runs: to the end of the last clip that's heard (mute and solo as they are,
 * `trackGain`), plus as long as its track rings on in the room it plays through (src/core/realRoom.ts) and with
 * reverb or echo (`effectsTail`), so Share mix doesn't cut off the last echo or add silence for a muted track. 0 when nothing is heard. The timeline
 * itself runs to the last clip of any track (`songLength`).
 */
export function mixLength(song: Song): number {
  let out = 0;
  for (const t of song.tracks) {
    const gain = trackGain(t, song.tracks);
    const rings = heardRoom(t) ? scheduleOf({ takes: song.takes, tracks: [t] }) : [];
    const last = [...t.clips.map(clipEnd), ...rings.map((c) => c.start + c.length)].reduce((m, end) => Math.max(m, end), 0);
    if (gain <= 0 || last <= 0) continue;
    // Its group's effects come after its own, so their tails add up.
    const group = groupOf(song.tracks, t);
    const groupTail = group ? effectsTail(group, trackGain(group, song.tracks), song.bpm, songReverbOf(song), songEchoOf(song)) : 0;
    out = Math.max(out, last + effectsTail(t, gain, song.bpm, songReverbOf(song), songEchoOf(song)) + groupTail);
  }
  return out;
}

/**
 * Where playing the song stops: once its last clip has ended and what rings on after it has died away, which is
 * where Share mix ends too (`mixLength`), so an ending is heard as it will be shared. The timeline, its bars and
 * the click still end with the last clip (`songLength`).
 */
export function playbackEnd(song: Song): number {
  return Math.max(songLength(song), mixLength(song));
}

/** One clip as the engine plays it: which file, where on the timeline, which part of the file. */
export interface ScheduledClip {
  trackId: string;
  /** Relative to the song's folder, like `Take.file`. */
  file: string;
  start: number;
  offset: number;
  length: number;
  /** Its fades, in seconds (`fadesOf`); src/core/loop.ts `withFades` turns them into gain ramps. */
  fadeIn: number;
  fadeOut: number;
  /** How each fade goes, on the clip or after the effects alike (src/core/fadeShape.ts). Absent is Round. */
  fadeInShape?: FadeShape;
  fadeOutShape?: FadeShape;
  /**
   * Fades played after the track's effects, as part of its volume line (src/core/fades.ts), in seconds.
   * `fadeIn` or `fadeOut` is 0 where one of these is set. Absent is none.
   */
  lateFadeIn?: number;
  lateFadeOut?: number;
  /** The clip's own volume as a gain (`clipGain`): the engine plays the clip through a gain stage set to it, before the track's effects. Absent is 1. */
  gain?: number;
}

/**
 * The file a track plays for `clip` of `take`, and where in it the clip's audio starts: the take's tuned
 * copy while pitch correction is on and one has been made (src/core/tune.ts, made from the cleaned copy
 * while Clean up is on), else its cleaned copy while Clean up is on and one has been made
 * (src/core/clean.ts), or the take's own. A copy of a long take that doesn't hold what the clip plays
 * (src/core/takeParts.ts), as just after the clip is made longer, is passed over until it's made again.
 */
export function playedAudio(
  track: Pick<Track, 'tune' | 'tuned' | 'clean' | 'cleaned' | 'drums' | 'reference'>,
  take: Pick<Take, 'id' | 'file'>,
  clip: Pick<Clip, 'offset' | 'length'>,
): { file: string; offset: number } {
  for (const copy of [track.tune?.on && track.tuned?.[take.id], cleanActive(track) && track.cleaned?.[take.id]]) {
    const offset = copy ? placeInCopy(copy, clip) : null;
    if (copy && offset !== null) return { file: copy.file, offset };
  }
  return { file: take.file, offset: clip.offset };
}

/** Each clip of a track as it plays on its own, before Real room. */
function placedClips(track: Track, takes: ReadonlyMap<string, Take>): PlacedClip[] {
  return track.clips.flatMap((clip) => {
    const take = takes.get(clip.takeId);
    if (!take || clip.length <= 0) return [];
    const gain = clipGain(clip, take);
    return [{ clip, take, entry: { trackId: track.id, ...playedAudio(track, take, clip), start: clip.start, length: clip.length, ...placedFades(track, clip), ...(gain !== 1 ? { gain } : {}) } }];
  });
}

/** Everything the song plays: each track's clips, and the room of a track that plays through one (src/core/realRoom.ts). */
export function scheduleOf(song: Pick<Song, 'takes' | 'tracks'>): ScheduledClip[] {
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  return song.tracks.flatMap((track) => throughRoom(track, placedClips(track, takes)));
}

/** The clips alone, each once at its own level whatever room its track plays through: what a dip under a track, and a picture of the song, go by. */
export function recordedSchedule(song: Pick<Song, 'takes' | 'tracks'>): ScheduledClip[] {
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  return song.tracks.flatMap((track) => placedClips(track, takes).map((p) => p.entry));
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
  return Math.max(0, report.inputLatency + report.outputLatency + extraDelayFor(settings.extraDelay, report.output));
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
 * Whether to send the microphone to the headphones while recording. Only wired headphones and a USB
 * audio interface (headphones plugged into it): on the speaker the microphone would hear itself and
 * howl, and Bluetooth arrives too late to sing along to.
 */
export function shouldMonitor(setting: boolean, output: OutputKind): boolean {
  return setting && (output === 'wired' || output === 'usb');
}

// ==== Editing clips ====

/**
 * A clip's fades as they play: never negative, and the two together never longer than the clip (a
 * trim that shortens it shortens them too, the fade in first given its share).
 */
export function fadesOf(clip: Clip): { fadeIn: number; fadeOut: number } {
  const length = Math.max(0, clip.length);
  const fadeIn = Math.min(length, Math.max(0, clip.fadeIn ?? 0));
  const fadeOut = Math.min(length - fadeIn, Math.max(0, clip.fadeOut ?? 0));
  return { fadeIn, fadeOut };
}

/** The clip with its fades kept to what fits (`fadesOf`), and a fade of none left off rather than 0. */
function withFadesFitted(clip: Clip): Clip {
  const { fadeIn, fadeOut } = fadesOf(clip);
  return { ...withoutFades(clip), ...fadeFields({ ...clip, fadeIn }, 'in'), ...fadeFields({ ...clip, fadeOut }, 'out') };
}

/** The clip with neither fade, nor the shapes that went with them. */
export function withoutFades(clip: Clip): Clip {
  const { fadeIn: _in, fadeOut: _out, fadeInShape: _inShape, fadeOutShape: _outShape, ...rest } = clip;
  return rest;
}

/**
 * A clip's fade at one edge, with its shape, as the fields it's kept in: to go on another clip, at the same edge or
 * at the other one (`as`, for a clip played backward). Empty when there's no fade there.
 */
export function fadeFields(clip: Pick<Clip, 'fadeIn' | 'fadeOut' | 'fadeInShape' | 'fadeOutShape'>, edge: 'in' | 'out', as: 'in' | 'out' = edge): Pick<Clip, 'fadeIn' | 'fadeOut' | 'fadeInShape' | 'fadeOutShape'> {
  const [seconds, shape] = edge === 'in' ? [clip.fadeIn, clip.fadeInShape] : [clip.fadeOut, clip.fadeOutShape];
  if (!seconds || seconds <= 0) return {};
  return as === 'in' ? { fadeIn: seconds, ...(shape ? { fadeInShape: shape } : {}) } : { fadeOut: seconds, ...(shape ? { fadeOutShape: shape } : {}) };
}

/**
 * Sets how long the clip fades in (`edge` 'in') or out, in seconds to a millisecond, within what the clip has room for.
 * A fade keeps its shape as it gets longer or shorter; one that starts from none is Round.
 */
export function setFade(clip: Clip, edge: 'in' | 'out', seconds: number): Clip {
  const { fadeIn, fadeOut } = fadesOf(clip);
  const room = Math.max(0, clip.length - (edge === 'in' ? fadeOut : fadeIn));
  const value = Math.round(Math.min(room, Math.max(0, seconds)) * 1000) / 1000;
  if (edge === 'in') return withFadesFitted({ ...clip, fadeIn: value, fadeOut, ...(fadeIn > 0 ? {} : { fadeInShape: undefined }) });
  return withFadesFitted({ ...clip, fadeIn, fadeOut: value, ...(fadeOut > 0 ? {} : { fadeOutShape: undefined }) });
}

/** A clip's own volume in dB, held to a track volume's range: 0 is as recorded. */
export function clipDbOf(clip: Pick<Clip, 'db'>): number {
  const db = clip.db ?? 0;
  return Number.isFinite(db) ? Math.max(LEAST_VOLUME_DB, Math.min(MOST_VOLUME_DB, db)) : 0;
}

/**
 * The most a clip's gain stage turns it up, in dB: Apple's EQ unit the stage is made of (SongAudioModule.swift
 * `clipGainStage`, `globalGain`) goes no higher.
 */
export const MOST_CLIP_STAGE_DB = 24;

/**
 * How loud a clip plays as a gain, which the engine plays it at before the track's effects: its own volume
 * (`clipDbOf`) and its take's (`Take.db`, how far a recording was turned up when it was made) together,
 * at most `MOST_CLIP_STAGE_DB`. The one place either is turned into what plays, so playback, Share mix,
 * stems, merging and the pictures of the mix all hear the same.
 */
export function clipGain(clip: Pick<Clip, 'db'>, take: Pick<Take, 'db'> | null | undefined): number {
  const db = Math.min(MOST_CLIP_STAGE_DB, clipDbOf(clip) + takeDbOf(take));
  return db === 0 ? 1 : fromDb(db);
}

/** The highest a clip's own volume can go on top of its take's (`clipGain`): `MOST_VOLUME_DB`, or less when the take was turned up. */
export function mostClipDb(take: Pick<Take, 'db'> | null | undefined): number {
  return Math.max(0, Math.min(MOST_VOLUME_DB, MOST_CLIP_STAGE_DB - takeDbOf(take)));
}

/**
 * Sets how much louder or quieter than as recorded a clip plays, in dB, to a tenth, within a track
 * volume's range. 0 leaves the field off, so a clip at its recorded level reads back as it was.
 */
export function setClipDb(clip: Clip, db: number): Clip {
  const { db: _db, ...rest } = clip;
  const value = Math.round(clipDbOf({ db }) * 10) / 10;
  return value === 0 ? rest : { ...rest, db: value };
}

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
  // The low bound wins: a clip already under MIN_CLIP can't be trimmed to before the take or the song.
  const d = Math.max(lo, Math.min(hi, by));
  return withFadesFitted({ ...clip, start: clip.start + d, offset: clip.offset + d, length: clip.length - d });
}

/** Moves the clip's back edge by `by` seconds (negative shortens it), within the take's length. */
export function trimEnd(clip: Clip, take: Pick<Take, 'duration'>, by: number): Clip {
  const most = take.duration - clip.offset;
  const length = Math.min(most, Math.max(MIN_CLIP, clip.length + by));
  return withFadesFitted({ ...clip, length });
}

/**
 * Slides the recording inside a clip by `by` seconds, later when positive, while the clip's edges stay where they
 * are: what's trimmed off one end comes back at the other, as far as the recording goes.
 */
export function slipClip(clip: Clip, take: Pick<Take, 'duration'>, by: number): Clip {
  return { ...clip, offset: Math.max(0, Math.min(take.duration - clip.length, clip.offset - by)) };
}

/**
 * Cuts a clip in two at timeline time `at`; null when `at` isn't inside it with room on both sides.
 * The first part keeps the fade in and the second the fade out, each cut short if it no longer fits.
 */
export function splitClip(clip: Clip, at: number, secondId: string): [Clip, Clip] | null {
  const into = at - clip.start;
  if (into < MIN_CLIP || clip.length - into < MIN_CLIP) return null;
  const { fadeIn, fadeOut } = fadesOf(clip);
  return [
    withFadesFitted({ ...clip, length: into, fadeIn, fadeOut: 0 }),
    withFadesFitted({ ...clip, id: secondId, start: at, offset: clip.offset + into, length: clip.length - into, fadeIn: 0, fadeOut }),
  ];
}

// ==== The metronome ====

export interface Click {
  time: number;
  /** The first beat of a bar, played higher. */
  accent: boolean;
  /** The first beat of a group inside a bar (the 4th of 6/8), between the accent and a plain beat. Absent is a plain beat. */
  medium?: boolean;
}

/** The beat `n` of `grid` counts as (from 0 at bar 1): the first beat at or after `t`, give or take float error. */
function firstBeatAt(grid: ClickGrid, t: number): number {
  const beat = 60 / grid.bpm!;
  const every = Math.max(1, grid.every);
  return Math.ceil((t - grid.barOne) / (beat * every) - 1e-6) * every;
}

/**
 * The count-in before `at`: `bars` bars of clicks on the song's own beat grid (`ClickGrid`, lined up with bar 1),
 * counting back from the first beat at or after `at` (the first dotted quarter, when only those click), so
 * they're in time with the music playing under them even when `at` (the playhead, or a section moved after a
 * tempo change) falls between beats. Bar starts are accented where the song's bars start. `startAt` is where
 * the run begins: the first count-in click, or `at` itself with no count-in.
 */
export function countIn(grid: ClickGrid, at: number, bars: number): { startAt: number; clicks: Click[] } {
  if (!grid.bpm || grid.bpm <= 0) return { startAt: at, clicks: [] };
  const beat = 60 / grid.bpm;
  const every = Math.max(1, grid.every);
  const beats = Math.max(0, Math.round(bars)) * grid.beatsPerBar;
  const first = firstBeatAt(grid, at);
  const clicks: Click[] = [];
  for (let n = first - beats; n < first; n += every) clicks.push({ time: grid.barOne + n * beat, ...clickFor(n, grid.beatsPerBar, grid.groups) });
  return { startAt: Math.min(at, grid.barOne + (first - beats) * beat), clicks };
}

/**
 * The clicks for one run of the transport. Playback starts at `startAt`, before `from` by the count-in
 * (`countIn`, on the song's beat grid); the metronome (when on) follows the same grid, lined up with bar 1,
 * so it lines up with what was recorded to it before. No tempo, no clicks.
 */
export function clicksFor(args: {
  grid: ClickGrid;
  from: number;
  until: number;
  countInBars: number;
  metronome: boolean;
}): { startAt: number; clicks: Click[] } {
  const { grid, from, until } = args;
  if (!grid.bpm || grid.bpm <= 0) return { startAt: from, clicks: [] };
  const beat = 60 / grid.bpm;
  const every = Math.max(1, grid.every);
  const { startAt, clicks } = countIn(grid, from, args.countInBars);
  if (args.metronome) {
    for (let n = firstBeatAt(grid, from), t = grid.barOne + n * beat; t <= until + 1e-9; n += every, t = grid.barOne + n * beat) {
      clicks.push({ time: t, ...clickFor(n, grid.beatsPerBar, grid.groups) });
    }
  }
  return { startAt, clicks };
}

/**
 * The tempo from taps on a Tap button: the average gap between the latest taps, as whole beats per
 * minute. A gap of more than 2 seconds starts the count again, so a pause doesn't drag the tempo down.
 * Null until there are 3 taps to go on, or when the result is outside what Tempo accepts.
 * `times` are in seconds, oldest first.
 */
export function tapTempo(times: readonly number[], keep = 8): number | null {
  let from = times.length - 1;
  while (from > 0 && times[from] - times[from - 1] <= TAP_RESET && times.length - from < keep) from--;
  const taps = times.slice(from);
  if (taps.length < 3) return null;
  const gap = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
  if (gap <= 0) return null;
  const bpm = Math.round(60 / gap);
  return bpm >= SLOWEST_BPM && bpm <= FASTEST_BPM ? bpm : null;
}

/** What a tempo outside what the metronome takes is refused with, in Song details and Spotlight's "tempo 92". */
export const TEMPO_RANGE = `The tempo has to be from ${SLOWEST_BPM} to ${FASTEST_BPM} BPM.`;

/** A tempo as typed ("92", "92.4"), rounded; null when it's blank, not a number or outside what the metronome takes. */
export function typedBpm(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n >= SLOWEST_BPM && n <= FASTEST_BPM ? Math.round(n) : null;
}

/** Seconds between taps after which `tapTempo` starts counting again. */
export const TAP_RESET = 2;

// ==== The tempo as it's counted ====
//
// A compound meter's tempo is stored counting its eighth notes (`Song.bpm`, which every other build reads),
// but a person counts it in dotted quarters: 6/8 at 110 is 110 dotted quarters a minute, 330 eighths. The
// tempo field, Tap tempo, Work out tempo's Use, "tempo 110" and the badges all go through these, so they
// count the beat the song is felt in, and only these turn it into what's stored.

/** The tempo as the person counts it: in dotted quarters in a compound meter (`feltBeats`), to a tenth; null for none. */
export function feltTempo(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>): number | null {
  return song.bpm ? Math.round((song.bpm / feltBeats(song)) * 10) / 10 : null;
}

/** A tempo counted as the person counts it (`feltTempo`), as it's stored. */
export function storedTempo(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>, felt: number): number {
  return Math.round(felt * feltBeats(song));
}

/** The fastest tempo the song can have, as it's stored: `FASTEST_COMPOUND_BPM` eighths in 6/8, 9/8 and 12/8, else `FASTEST_BPM`. */
export function fastestBpm(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): number {
  return isCompound(song) ? FASTEST_COMPOUND_BPM : FASTEST_BPM;
}

/** The slowest and fastest tempo that can be typed or tapped, counted as the person counts it. */
export function tempoRangeOf(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): { low: number; high: number } {
  return { low: SLOWEST_BPM, high: Math.floor(fastestBpm(song) / feltBeats(song)) };
}

/**
 * The stored tempo `to` (a new time signature) has for the pulse `from` is felt in (`feltBeats`): the same felt
 * beats a minute, counted in the new meter's beat note, kept within what the new meter can have (`fastestBpm`).
 */
export function meterTempo(from: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>, to: Pick<Song, 'beatsPerBar' | 'beatUnit'>): number | null {
  if (!from.bpm) return from.bpm;
  const stored = Math.round((from.bpm / feltBeats(from)) * feltBeats(to));
  return Math.min(fastestBpm(to), Math.max(SLOWEST_BPM, stored));
}

/** What a tempo out of range is refused with: `TEMPO_RANGE`, or the dotted quarters' range in a compound meter. */
export function tempoRangeText(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): string {
  const felt = feltName(song);
  if (!felt) return TEMPO_RANGE;
  const { low, high } = tempoRangeOf(song);
  return `The tempo has to be from ${low} to ${high} ${felt}s a minute.`;
}

/** A tempo as typed ("110"), counted as the person counts it, turned into what's stored; null when it's blank, not a number or out of range. */
export function typedTempo(text: string, song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): number | null {
  const n = Number(text.trim().replace(',', '.'));
  const { low, high } = tempoRangeOf(song);
  if (!text.trim() || !Number.isFinite(n) || n < low || n > high) return null;
  return storedTempo(song, feltBeats(song) === 1 ? Math.round(n) : n);
}

/** The tempo field's text for a stored tempo: as the person counts it. Blank for none. */
export function tempoText(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>): string {
  const felt = feltTempo(song);
  return felt === null ? '' : String(felt);
}

/** The tempo as a badge or a line says it: "92 BPM", or "110 BPM (dotted quarter)" in a compound meter. `bpm` is a stored tempo, the song's own by default. */
export function tempoLabel(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>, bpm: number | null = song.bpm): string {
  const felt = feltTempo({ ...song, bpm });
  const name = feltName(song);
  return name ? `${felt} BPM (${name})` : `${felt} BPM`;
}

/**
 * The clicks for the metronome played on its own (the Lyrics tab's Play click): the song's beats from
 * 0 for `minutes`, the first of each bar accented. Empty with no tempo.
 */
export function practiceClicks(grid: ClickGrid, minutes = 10): Click[] {
  return clicksFor({ grid, from: 0, until: minutes * 60, countInBars: 0, metronome: true }).clicks;
}

/** Bar and beat (both from 1, bars before bar 1 counted 0, -1...) at timeline time `t`, e.g. "5.3". Null with no tempo. */
export function barBeat(t: number, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>): string | null {
  if (!song.bpm || song.bpm <= 0) return null;
  const per = Math.max(1, song.beatsPerBar);
  const beats = Math.floor((Math.max(0, t) - barOneOf(song)) / (60 / song.bpm) + 1e-6);
  const bar = Math.floor(beats / per);
  return `${bar + 1}.${beats - bar * per + 1}`;
}

/** How much of a beat early still counts as on it: a clip's start is played by a person, so rarely lands exactly. */
const ON_THE_BEAT = 0.1;

/**
 * Where `t` is, as the badge on a moved clip or a drawn cut says it: "Bar 5, beat 3" with a tempo, else its time.
 * A hair before a beat is that beat, not the one before it.
 */
export function barBeatLabel(t: number, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>): string {
  const bb = barBeat(song.bpm && song.bpm > 0 ? t + (ON_THE_BEAT * 60) / song.bpm : t, song);
  return bb ? `Bar ${bb.replace('.', ', beat ')}` : formatTenths(t);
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

/** "0:07.412": to a millisecond, for a clip's exact times. */
export function formatMillis(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  return `${formatTime(Math.floor(ms / 1000))}.${String(ms % 1000).padStart(3, '0')}`;
}

/** Pixels a second after a pinch that started at `startPps` with the fingers `startDistance` apart and now has them `distance` apart, held to `min` and `max`. */
export function pinchedPps(startPps: number, startDistance: number, distance: number, min: number, max: number): number {
  if (!(startDistance > 0) || !(distance > 0)) return startPps;
  return Math.min(max, Math.max(min, startPps * (distance / startDistance)));
}

/** Where to scroll a timeline at `pps` so the moment `anchorSeconds` sits `anchorX` pixels in from the left of what's showing. */
export function scrollToKeep(anchorSeconds: number, anchorX: number, pps: number): number {
  return Math.max(0, anchorSeconds * pps - anchorX);
}

/**
 * How far to move an edge that is at `at` seconds, dragged by `by`, so it lands on the nearest point of
 * `grid` (Snap's value on the song's grid, `snapGridFor`). Without a grid (Snap off, or no tempo) `by` comes
 * back as it was. Never moves it before 0.
 */
export function snapBy(at: number, by: number, grid: SnapGrid | null): number {
  return grid ? snapPoint(at + by, grid) - at : by;
}

/**
 * How far to move a clip that starts at `at` and was dragged by `by`: whole steps of `grid`, so a clip that comes
 * in just before the beat, or a little behind it, still does where it lands. Move to playhead (with the playhead on
 * a line) is what puts a clip right on one. Without a grid `by` comes back as it was. Never moves it before 0.
 */
export function snapMove(at: number, by: number, grid: SnapGrid | null): number {
  return grid ? Math.max(-at, Math.round(by / grid.step) * grid.step) : by;
}

/**
 * Where a tap or drag at `t` seconds puts the playhead: on the nearest point of `grid` (Snap's, `snapGridFor`)
 * when there is one, otherwise exactly at `t`. Never before 0.
 */
export function playheadAt(t: number, grid: SnapGrid | null): number {
  return snapPoint(Math.max(0, t), grid);
}

/**
 * The playhead one `unit` (a beat or a bar) before or after `t`, on the beat grid lined up with bar 1: from
 * the middle of a beat it goes to the next or previous beat line, and from a line to the one a unit away.
 * Stays at `t` without a tempo (there is no grid) and never goes before 0.
 */
export function stepPlayhead(t: number, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, direction: 1 | -1, unit: 'beat' | 'bar'): number {
  const { bpm } = song;
  if (!bpm || bpm <= 0) return t;
  const origin = barOneOf(song);
  const span = (unit === 'bar' ? Math.max(1, song.beatsPerBar) : 1) * (60 / bpm);
  const lines = (Math.max(0, t) - origin) / span;
  // A line within a hair of `t` counts as being on it, so repeated steps never get stuck or skip one.
  const next = direction > 0 ? Math.floor(lines + 1e-6) + 1 : Math.ceil(lines - 1e-6) - 1;
  return Math.max(0, origin + next * span);
}

/** A line of the beat grid: where it falls, and whether it starts a bar. */
export interface GridLine {
  at: number;
  bar: boolean;
  /** The bar's number (from 1, bars before bar 1 counted 0, -1...) when the line starts a bar, for the ruler. */
  number?: number;
}

/**
 * The grid lines to draw across `width` pixels at `pps` pixels a second, lined up with bar 1: every beat
 * while they're at least `minGap` pixels apart, otherwise one line every 1, 2, 4, 8... bars, whichever first
 * leaves that room. None before the song's start. Empty without a tempo.
 */
export function gridLines(pps: number, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, width: number, minGap = 14): GridLine[] {
  const { bpm, beatsPerBar } = song;
  if (!bpm || bpm <= 0 || beatsPerBar < 1 || pps <= 0) return [];
  const beat = 60 / bpm;
  const origin = barOneOf(song);
  const every = gridEvery(pps, bpm, beatsPerBar, minGap);
  const lines: GridLine[] = [];
  // The first line at or after the song's start, counted in beats from bar 1.
  const first = Math.ceil(-origin / beat / every - 1e-6) * every;
  const last = Math.ceil((width / pps - origin) / beat) + 1;
  for (let n = first; n <= last; n += every) {
    const inBar = ((n % beatsPerBar) + beatsPerBar) % beatsPerBar;
    const at = origin + n * beat;
    lines.push(inBar === 0 ? { at, bar: true, number: (n - inBar) / beatsPerBar + 1 } : { at, bar: false });
  }
  return lines;
}

/**
 * How many beats apart `gridLines` draws its lines at `pps`: 1 while beats are at least `minGap` pixels
 * apart, otherwise a bar, doubling until there's room.
 */
export function gridEvery(pps: number, bpm: number, beatsPerBar: number, minGap = 14): number {
  const beat = 60 / bpm;
  if (beat * pps >= minGap) return 1;
  // Beats are too close: whole bars, doubling until there's room.
  let every = Math.max(1, beatsPerBar);
  while (every * beat * pps < minGap * 2) every *= 2;
  return every;
}

/** Seconds between labeled marks on the ruler, so labels sit at least `minGap` pixels apart. */
export function rulerStep(pixelsPerSecond: number, minGap = 56): number {
  for (const step of [1, 2, 5, 10, 15, 30, 60, 120, 300]) if (step * pixelsPerSecond >= minGap) return step;
  return 600;
}
