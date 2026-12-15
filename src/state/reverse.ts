import { SongAudio } from '../../modules/song-audio';
import { pcmFromBase64, splitChannels } from '../core/pcm';
import { reverseRefusal, reverseSamples, reversedTakeName, reversedTakeNote } from '../core/reverse';
import { OUTPUT_RATE } from '../core/synth';
import type { Clip, Song, Take } from '../core/types';
import type { Storage } from './storage';
import { failed, saveAsTake, type MakeResult, type Progress } from './synth';

/**
 * A reversed version of a clip (src/core/reverse.ts): the engine reads the samples of the clip's own
 * stretch of its take, a channel each, and writes them backward, which is added as a new take. The take
 * itself is untouched.
 */

/** Why a reversed version can't be made here, or null when it can. */
export function reverseUnavailable(): string | null {
  return SongAudio ? null : 'A reversed version works in the iPhone and Mac app.';
}

/** The clip's stretch of `take` played backward, as a new take as long as the clip. */
export async function makeReversedVersion(song: Song, clip: Clip, take: Take, storage: Storage, progress: Progress): Promise<MakeResult> {
  const engine = SongAudio;
  const refusal = reverseUnavailable() ?? reverseRefusal(clip, take);
  if (!engine || refusal) return { ok: false, reason: refusal ?? reverseUnavailable()! };
  try {
    if (progress.cancelled()) return { ok: false, cancelled: true };
    const path = storage.library.path(song.id, take.file);
    await storage.ensureDownloaded(path);
    progress.onProgress(0.1);
    const part = await engine.readChannels(path, OUTPUT_RATE, clip.offset, clip.length);
    const channels = splitChannels(pcmFromBase64(part.samples), part.channels);
    if (channels[0].length === 0) return { ok: false, reason: `Nothing of ${take.name} plays in this clip.` };
    if (progress.cancelled()) return { ok: false, cancelled: true };
    progress.onProgress(0.5);
    return { ok: true, take: await saveAsTake(song, reverseSamples(channels), reversedTakeName(take), reversedTakeNote(take), storage) };
  } catch (e) {
    return failed(e);
  }
}
