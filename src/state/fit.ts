import { SongAudio } from '../../modules/song-audio';
import { fitPlan, fitRefusal, fittedTakeName, fittedTakeNote, type FitSettings } from '../core/fit';
import type { Clip, Song, Take } from '../core/types';
import type { Storage } from './storage';
import { failed, type MakeResult, type Progress } from './synth';
import { withLevelOf } from '../core/boost';

/**
 * A fitted version of a clip (src/core/fit.ts decides the rate, the pitch and how long it comes out):
 * the engine renders the clip's own stretch of its take through Apple's time-pitch to a new file
 * (Stretch.swift), which is added as a new take. The take itself is untouched.
 */

/** Why a fitted version can't be made here, or null when it can. */
export function fitUnavailable(): string | null {
  return SongAudio ? null : 'A fitted version works in the iPhone and Mac app.';
}

/** The clip's stretch of `take` fitted with `settings`, as a new take. */
export async function makeFittedVersion(song: Song, clip: Clip, take: Take, settings: FitSettings, storage: Storage, progress: Progress): Promise<MakeResult> {
  const engine = SongAudio;
  const refusal = fitUnavailable() ?? fitRefusal(clip, take, settings, song.bpm);
  if (!engine || refusal) return { ok: false, reason: refusal ?? fitUnavailable()! };
  try {
    if (progress.cancelled()) return { ok: false, cancelled: true };
    const path = storage.library.path(song.id, take.file);
    await storage.ensureDownloaded(path);
    progress.onProgress(0.1);
    const plan = fitPlan(clip, settings, song.bpm);
    const temp = await engine.stretch(path, clip.offset, clip.length, plan.rate, plan.cents, plan.length);
    if (progress.cancelled()) return { ok: false, cancelled: true };
    progress.onProgress(0.9);
    const made = await storage.library.importRecording(song.id, temp, plan.length, fittedTakeName(take), new Date());
    return { ok: true, take: withLevelOf({ ...made, note: fittedTakeNote(take, settings, song.bpm) }, take) };
  } catch (e) {
    return failed(e);
  }
}
