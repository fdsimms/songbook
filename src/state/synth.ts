import { SongAudio } from '../../modules/song-audio';
import { errorDetail } from '../core/failure';
import { heardNotesRefusal, notesFromFrames } from '../core/noteSound';
import { joinChannels, pcmFromBase64, pcmToBase64, splitChannels } from '../core/pcm';
import {
  ANALYSIS_RATE,
  MAX_SYNTH_SECONDS,
  OUTPUT_RATE,
  PAD_SOURCE_SECONDS,
  freezePad,
  hearTake,
  padTakeName,
  padTakeNote,
  playNotes,
  synthTakeName,
  synthTakeNote,
  type SynthMode,
  type SynthVoice,
} from '../core/synth';
import { formatTime } from '../core/timeline';
import { withLevelOf } from '../core/boost';
import type { Note, Song, Take } from '../core/types';
import type { Storage } from './storage';

/**
 * Making a synth version of a take, or a pad from one moment of it (src/core/synth.ts decides how),
 * as a new take. The engine only reads the take's samples and writes the new file
 * (modules/song-audio `readSamples`, `writeSamples`); the file is then moved into the song like a
 * recording (`Library.importRecording`). The caller adds the take to the song.
 */

export type MakeResult = { ok: true; take: Take } | { ok: false; reason: string } | { ok: false; cancelled: true };

export interface Progress {
  /** Called with how far along it is, 0 to 1. */
  onProgress(done: number): void;
  /** Checked between pieces of the work; true stops it. */
  cancelled(): boolean;
}

class Cancelled extends Error {}

const breather = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Runs one of src/core/synth.ts's (or tune.ts's) generators, letting the screen draw between pieces, mapping its progress to `from`..`to`. */
export async function drive<T>(work: Generator<number, T>, progress: Progress, from: number, to: number): Promise<T> {
  for (;;) {
    if (progress.cancelled()) throw new Cancelled();
    const step = work.next();
    if (step.done) return step.value;
    progress.onProgress(from + (to - from) * step.value);
    await breather();
  }
}

/** Why a synth version can't be made of this take before trying, or null when it can. */
export function synthRefusal(take: Take): string | null {
  if (!SongAudio) return 'Synth versions work in the iPhone and Mac app.';
  if (take.duration > MAX_SYNTH_SECONDS) return `${take.name} is longer than ${MAX_SYNTH_SECONDS / 60} minutes, the longest take a synth version can be made from.`;
  return null;
}

/**
 * The notes heard in the take (src/core/synth.ts `hearTake`), and how long the take is that they were heard in.
 * What a synth version plays and what a note track is made from (`findNotes`), so the two hear the same.
 */
async function hearNotesIn(song: Song, take: Take, mode: SynthMode, storage: Storage, progress: Progress, to: number): Promise<{ frames: Float32Array[]; seconds: number }> {
  const path = storage.library.path(song.id, take.file);
  await storage.ensureDownloaded(path);
  const samples = pcmFromBase64(await SongAudio!.readSamples(path, ANALYSIS_RATE, 0, 0));
  const frames = await drive(hearTake(samples, ANALYSIS_RATE, mode), progress, 0.05, to);
  return { frames, seconds: samples.length / ANALYSIS_RATE };
}

/** The notes heard in the take, played on a synth `voice`, as a new take as long as the take. */
export async function makeSynthVersion(song: Song, take: Take, voice: SynthVoice, mode: SynthMode, storage: Storage, progress: Progress): Promise<MakeResult> {
  const engine = SongAudio;
  const refusal = synthRefusal(take);
  if (!engine || refusal) return { ok: false, reason: refusal ?? 'Synth versions work in the iPhone and Mac app.' };
  try {
    const heard = await hearNotesIn(song, take, mode, storage, progress, 0.55);
    const out = await drive(playNotes(heard.frames, voice, heard.seconds), progress, 0.55, 0.95);
    if (!out) return { ok: false, reason: `No notes were heard in ${take.name}.` };
    return { ok: true, take: await saveAsTake(song, out, OUTPUT_RATE, synthTakeName(take), synthTakeNote(take, voice, mode), storage, null) };
  } catch (e) {
    return failed(e);
  }
}

export type FoundNotes = { ok: true; notes: Note[] } | { ok: false; reason: string } | { ok: false; cancelled: true };

/** The notes heard in the take as `Note`s from its start (src/core/noteSound.ts), for a new note track. The same hearing as a synth version's. */
export async function findNotes(song: Song, take: Take, mode: SynthMode, storage: Storage, progress: Progress): Promise<FoundNotes> {
  const refusal = synthRefusal(take);
  if (!SongAudio || refusal) return { ok: false, reason: refusal ?? 'Notes are found in the iPhone and Mac app.' };
  try {
    const heard = await hearNotesIn(song, take, mode, storage, progress, 0.95);
    const notes = notesFromFrames(heard.frames, new Date());
    const why = heardNotesRefusal(notes, take.name);
    return why ? { ok: false, reason: why } : { ok: true, notes };
  } catch (e) {
    const made = failed(e);
    return 'cancelled' in made ? { ok: false, cancelled: true } : { ok: false, reason: (made as { reason: string }).reason };
  }
}

/** The sound of the take at `at` seconds held for `seconds`, as a new take. */
export async function makePad(song: Song, take: Take, at: number, seconds: number, storage: Storage, progress: Progress): Promise<MakeResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Pads work in the iPhone and Mac app.' };
  const path = storage.library.path(song.id, take.file);
  try {
    await storage.ensureDownloaded(path);
    const excerpt = pcmFromBase64(await engine.readSamples(path, OUTPUT_RATE, at, PAD_SOURCE_SECONDS));
    // A new seed each time, so making another pad from the same moment isn't the same file twice.
    const out = await drive(freezePad(excerpt, OUTPUT_RATE, seconds, Date.now() % 1_000_000), progress, 0.05, 0.95);
    if (!out) return { ok: false, reason: `${take.name} is silent at ${formatTime(at)}. Choose a moment where it's playing.` };
    return { ok: true, take: await saveAsTake(song, out, OUTPUT_RATE, padTakeName(take), padTakeNote(take, at), storage, null) };
  } catch (e) {
    return failed(e);
  }
}

/**
 * A take's audio read at the rate it was recorded at, one array per channel (two for a stereo file), so
 * what's made from it (a tuned, cleaned, reversed or louder version, a harmony) is written back at that
 * rate rather than resampled to `OUTPUT_RATE` and back.
 */
export interface TakeAudio {
  channels: Float32Array[];
  rate: number;
}

/** `length` seconds of the audio file at `path` from `from` (to its end when `length` is 0), at the file's own rate. */
export async function readTake(path: string, from: number, length: number): Promise<TakeAudio> {
  const got = await SongAudio!.readChannels(path, 0, from, length);
  return { channels: splitChannels(pcmFromBase64(got.samples), got.channels), rate: got.rate };
}

/** Samples at `rate`, one array or one per channel, written by the engine to a temporary file; returns its path. */
export async function writeAudio(samples: Float32Array | readonly Float32Array[], rate: number): Promise<string> {
  const engine = SongAudio!;
  const channels = samples instanceof Float32Array ? [samples] : samples;
  // Mono through the call every synth version has always used; two channels interleaved through the other.
  if (channels.length === 1) return engine.writeSamples(pcmToBase64(channels[0]), rate);
  return engine.writeChannels(pcmToBase64(joinChannels(channels)), rate, channels.length);
}

/** `samples` (one array, or one per channel, at `rate`) written by the engine and moved into the song as a new take, with `note` saying where it came from. */
export async function saveAsTake(song: Song, samples: Float32Array | readonly Float32Array[], rate: number, name: string, note: string, storage: Storage, from: Pick<Take, 'db'> | null): Promise<Take> {
  const length = samples instanceof Float32Array ? samples.length : samples[0].length;
  const temp = await writeAudio(samples, rate);
  const made = await storage.library.importRecording(song.id, temp, length / rate, name, new Date());
  return withLevelOf({ ...made, note }, from);
}

/** What a stopped or failed make comes back as. */
export function failed(e: unknown): MakeResult {
  if (e instanceof Cancelled) return { ok: false, cancelled: true };
  return { ok: false, reason: errorDetail(e) };
}
