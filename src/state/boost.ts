import { SongAudio } from '../../modules/song-audio';
import { boostRefusal, boostTake, boostedTakeName, boostedTakeNote } from '../core/boost';
import { pcmFromBase64, splitChannels } from '../core/pcm';
import { OUTPUT_RATE } from '../core/synth';
import type { Song, Take } from '../core/types';
import type { Storage } from './storage';
import { failed, saveAsTake, writeAudio, type MakeResult, type Progress } from './synth';

/**
 * A louder version of a take (src/core/boost.ts decides the gain): the engine reads the samples, a
 * channel each, and writes the scaled file, which is added as a new take. The take itself is untouched.
 */

/** Why a louder version can't be made here, or null when it can. */
export function boostUnavailable(): string | null {
  return SongAudio ? null : 'A louder version works in the iPhone and Mac app.';
}

/** The take turned up so its loudest sample is just under full scale, as a new take as long as the take. */
export async function makeLouderVersion(song: Song, take: Take, storage: Storage, progress: Progress): Promise<MakeResult> {
  const engine = SongAudio;
  const refusal = boostUnavailable() ?? boostRefusal(take);
  if (!engine || refusal) return { ok: false, reason: refusal ?? boostUnavailable()! };
  try {
    if (progress.cancelled()) return { ok: false, cancelled: true };
    const path = storage.library.path(song.id, take.file);
    await storage.ensureDownloaded(path);
    progress.onProgress(0.1);
    const full = await engine.readChannels(path, OUTPUT_RATE, 0, 0);
    const channels = splitChannels(pcmFromBase64(full.samples), full.channels);
    const boosted = boostTake(channels, OUTPUT_RATE, take.name);
    if (!boosted.ok) return { ok: false, reason: boosted.reason };
    if (progress.cancelled()) return { ok: false, cancelled: true };
    progress.onProgress(0.5);
    return { ok: true, take: await saveAsTake(song, boosted.channels, boostedTakeName(take), boostedTakeNote(take, boosted.gainDb), storage) };
  } catch (e) {
    return failed(e);
  }
}

/**
 * A finished recording's file, turned up so its loudest sample is just under full scale (`boostTake`,
 * which turns a lone spike down rather than let it hold the rest back), which is where the microphone's
 * own level leaves it well short (iOS offers no level control for the iPhone's own microphone). Returns the path to use: a new file at the same length, or `path` itself when the
 * recording is silent, already loud, too long, or anything fails, so a recording is never lost here.
 */
export async function louderRecording(path: string, duration: number): Promise<string> {
  const engine = SongAudio;
  if (!engine || boostRefusal({ name: 'Recording', duration })) return path;
  try {
    const full = await engine.readChannels(path, OUTPUT_RATE, 0, 0);
    const channels = splitChannels(pcmFromBase64(full.samples), full.channels);
    const boosted = boostTake(channels, OUTPUT_RATE, 'Recording');
    return boosted.ok ? await writeAudio(boosted.channels) : path;
  } catch {
    return path;
  }
}
