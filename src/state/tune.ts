import { SongAudio } from '../../modules/song-audio';
import { pcmFromBase64, splitChannels } from '../core/pcm';
import { OUTPUT_RATE } from '../core/synth';
import { TUNE_ANALYSIS_RATE, tuneRefusal, tuneSamples, tunedTakeName, tunedTakeNote } from '../core/tune';
import type { Song, Take, TuneSettings } from '../core/types';
import type { Storage } from './storage';
import { drive, failed, saveAsTake, type MakeResult, type Progress } from './synth';

/**
 * Tuning a take (src/core/tune.ts decides how): the engine reads its samples twice, at the rate the
 * pitch is followed at and at the rate it's written at, and writes the tuned file. Used for a tuned
 * version of a take (a new take, `makeTunedVersion`) and for a track's pitch correction (useTune.ts).
 */

/** Why pitch correction can't be made here, or null when it can. */
export function tuneUnavailable(): string | null {
  return SongAudio ? null : 'Pitch correction works in the iPhone and Mac app.';
}

/** The take's file tuned, at `OUTPUT_RATE`, one array per channel (two for a stereo file). Throws when stopped through `progress`, or when the engine fails. */
export async function renderTuned(path: string, settings: TuneSettings, storage: Storage, progress: Progress): Promise<Float32Array[]> {
  const engine = SongAudio;
  if (!engine) throw new Error(tuneUnavailable()!);
  await storage.ensureDownloaded(path);
  const low = pcmFromBase64(await engine.readSamples(path, TUNE_ANALYSIS_RATE, 0, 0));
  const full = await engine.readChannels(path, OUTPUT_RATE, 0, 0);
  return drive(tuneSamples(low, TUNE_ANALYSIS_RATE, splitChannels(pcmFromBase64(full.samples), full.channels), OUTPUT_RATE, settings), progress, 0.05, 0.95);
}

/** The take tuned with `settings`, as a new take as long as the take. */
export async function makeTunedVersion(song: Song, take: Take, settings: TuneSettings, storage: Storage, progress: Progress): Promise<MakeResult> {
  const refusal = tuneUnavailable() ?? tuneRefusal(take);
  if (refusal) return { ok: false, reason: refusal };
  try {
    const out = await renderTuned(storage.library.path(song.id, take.file), settings, storage, progress);
    return { ok: true, take: await saveAsTake(song, out, tunedTakeName(take), tunedTakeNote(take, settings), storage) };
  } catch (e) {
    return failed(e);
  }
}
