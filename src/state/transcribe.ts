import { SongAudio } from '../../modules/song-audio';
import { errorDetail } from '../core/failure';
import { transcriptLines } from '../core/transcript';
import type { Song, Take } from '../core/types';
import type { Storage } from './storage';

export type WriteDownResult = { ok: true; text: string } | { ok: false; reason: string };

/**
 * The words sung in a take, as lyric lines (src/core/transcript.ts), from speech recognition run on
 * this device only (modules/song-audio `transcribe`). Nothing is sent anywhere.
 */
export async function writeDownTake(song: Song, take: Take, storage: Storage): Promise<WriteDownResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Writing down the words works in the iPhone and Mac app.' };
  if (!(await engine.requestSpeech())) {
    return { ok: false, reason: "Tinpan can't use speech recognition. Turn it on in the Settings app, under Tinpan." };
  }
  const path = storage.library.path(song.id, take.file);
  try {
    await storage.ensureDownloaded(path);
    const lines = transcriptLines(await engine.transcribe(path));
    if (lines.length === 0) return { ok: false, reason: `No words were heard in ${take.name}.` };
    return { ok: true, text: lines.join('\n') };
  } catch (e) {
    return { ok: false, reason: errorDetail(e) };
  }
}
