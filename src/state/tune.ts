import { SongAudio } from '../../modules/song-audio';
import { TUNE_ANALYSIS_RATE, tuneRefusal, tuneWithPitch, tunedTakeName, tunedTakeNote } from '../core/tune';
import { asLong, partFrames, type PartRead } from '../core/takeParts';
import type { Song, Take, TakeNotes, TuneSettings } from '../core/types';
import { readPitch } from './notePitch';
import type { Storage } from './storage';
import { writeAudio, writeParts } from './samples';
import { drive, failed, readTake, saveAsTake, type MakeResult, type Progress, type TakeAudio } from './synth';

/**
 * Tuning a take (src/core/tune.ts decides how): its pitch is followed once a session (notePitch.ts),
 * the engine reads its samples at the rate it's written at, and writes the tuned file. Used for a tuned
 * version of a take (a new take, `makeTunedVersion`) and for a track's pitch correction (useTune.ts).
 */

/** Why pitch correction can't be made here, or null when it can. */
export function tuneUnavailable(): string | null {
  return SongAudio ? null : 'Pitch correction works in the iPhone and Mac app.';
}

/**
 * The take's file tuned, with any of its notes changed by hand, at the file's own rate, one array per
 * channel (two for a stereo file). Throws when stopped through `progress`, or when the engine fails.
 */
export async function renderTuned(path: string, settings: TuneSettings, storage: Storage, progress: Progress, notes?: TakeNotes): Promise<TakeAudio> {
  const engine = SongAudio;
  if (!engine) throw new Error(tuneUnavailable()!);
  await storage.ensureDownloaded(path);
  const pitch = await readPitch(path, 0, (p) => storage.ensureDownloaded(p), (done) => progress.onProgress(0.05 + 0.4 * done));
  const full = await readTake(path, 0, 0);
  return { channels: await drive(tuneWithPitch(pitch, TUNE_ANALYSIS_RATE, full.channels, full.rate, settings, notes), progress, 0.45, 0.95), rate: full.rate };
}

/**
 * A track's copy of a take, tuned as `renderTuned` tunes it, in a temporary file whose path it returns.
 * With `reads`, only those parts of a take `duration` seconds long, one after another, each held on its own.
 */
export async function writeTuned(path: string, reads: readonly PartRead[] | null, duration: number, settings: TuneSettings, storage: Storage, progress: Progress, notes?: TakeNotes): Promise<string> {
  if (!reads) {
    const out = await renderTuned(path, settings, storage, progress, notes);
    return writeAudio(out.channels, out.rate);
  }
  if (!SongAudio) throw new Error(tuneUnavailable()!);
  const pitch = await readPitch(path, duration, (p) => storage.ensureDownloaded(p), (done) => progress.onProgress(0.05 + 0.4 * done), reads);
  const read = (r: PartRead) => readTake(path, r.at, r.to - r.from);
  let first: TakeAudio | null = await read(reads[0]);
  const { rate } = first;
  const frames = partFrames(reads, rate);
  const share = 0.5 / reads.length;
  return writeParts(rate, first.channels.length, reads.length, async (i) => {
    const full = first ?? (await read(reads[i]));
    first = null;
    const channels = full.channels.map((c) => asLong(c, frames[i]));
    return drive(tuneWithPitch(pitch, TUNE_ANALYSIS_RATE, channels, rate, settings, notes, { from: reads[i].from, duration }), progress, 0.45 + share * i, 0.45 + share * (i + 1));
  });
}

/** The take tuned with `settings`, as a new take as long as the take. */
export async function makeTunedVersion(song: Song, take: Take, settings: TuneSettings, storage: Storage, progress: Progress): Promise<MakeResult> {
  const refusal = tuneUnavailable() ?? tuneRefusal(take);
  if (refusal) return { ok: false, reason: refusal };
  try {
    const out = await renderTuned(storage.library.path(song.id, take.file), settings, storage, progress);
    return { ok: true, take: await saveAsTake(song, out.channels, out.rate, tunedTakeName(take), tunedTakeNote(take, settings), storage, take) };
  } catch (e) {
    return failed(e);
  }
}
