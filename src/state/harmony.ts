import { SongAudio } from '../../modules/song-audio';
import { harmonyRefusal, harmonyTakeName, harmonyTakeNote, harmonyWithPitch, type HarmonySettings } from '../core/harmony';
import { TUNE_ANALYSIS_RATE } from '../core/tune';
import type { Song, Take } from '../core/types';
import { readPitch } from './notePitch';
import type { Storage } from './storage';
import { drive, failed, readTake, saveAsTake, type MakeResult, type Progress } from './synth';

/**
 * Making a harmony from a take (src/core/harmony.ts decides how): its pitch is followed once a session
 * (notePitch.ts), as for tuning, the engine reads its samples at the rate it's written at, and the
 * harmony is saved as a new take as long as the take.
 */

/** Why a harmony can't be made here, or null when it can. */
export function harmonyUnavailable(): string | null {
  return SongAudio ? null : 'Harmonies work in the iPhone and Mac app.';
}

export async function makeHarmony(song: Song, take: Take, settings: HarmonySettings, storage: Storage, progress: Progress): Promise<MakeResult> {
  const engine = SongAudio;
  const refusal = harmonyUnavailable() ?? harmonyRefusal(take);
  if (!engine || refusal) return { ok: false, reason: refusal ?? harmonyUnavailable()! };
  try {
    const path = storage.library.path(song.id, take.file);
    await storage.ensureDownloaded(path);
    const pitch = await readPitch(path, 0, (p) => storage.ensureDownloaded(p), (done) => progress.onProgress(0.05 + 0.4 * done));
    const full = await readTake(path, 0, 0);
    const out = await drive(harmonyWithPitch(pitch, TUNE_ANALYSIS_RATE, full.channels, full.rate, settings), progress, 0.45, 0.95);
    return { ok: true, take: await saveAsTake(song, out, full.rate, harmonyTakeName(take, settings), harmonyTakeNote(take, settings), storage, take) };
  } catch (e) {
    return failed(e);
  }
}
