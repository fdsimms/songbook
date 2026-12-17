import { SongAudio } from '../../modules/song-audio';
import { DETECT_RATE, DETECT_SECONDS, detectKey, detectTempo, type KeyGuess, type TempoGuess } from '../core/detect';
import { errorDetail } from '../core/failure';
import { pcmFromBase64 } from '../core/pcm';
import type { Song, Take } from '../core/types';
import type { Storage } from './storage';

/**
 * Listening to a take for its tempo and key (src/core/detect.ts decides what it hears). The engine only
 * reads the samples. Nothing is written: the person taps Use on what it found.
 */

export type Heard =
  | { ok: true; take: Take; tempo: TempoGuess | { reason: string }; key: KeyGuess | { reason: string } }
  | { ok: false; reason: string };

/** Why the tempo and key can't be worked out here, or null when they can. */
export function detectUnavailable(): string | null {
  return SongAudio ? null : 'Working out the tempo and key works in the iPhone and Mac app.';
}

/** The first minute of `take` (or of the stretch from `from`, `length` long, that a clip plays), listened to for its tempo and its key. The first strong beat is in the take's own time. */
export async function listenToTake(song: Song, take: Take, storage: Storage, from = 0, length = DETECT_SECONDS): Promise<Heard> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: detectUnavailable()! };
  try {
    const path = storage.library.path(song.id, take.file);
    await storage.ensureDownloaded(path);
    const samples = pcmFromBase64(await engine.readSamples(path, DETECT_RATE, from, Math.min(length, DETECT_SECONDS)));
    const tempo = detectTempo(samples, DETECT_RATE);
    // The first strong beat in the take's own time, not the stretch's.
    if ('firstBeat' in tempo && tempo.firstBeat !== undefined) tempo.firstBeat += from;
    return { ok: true, take, tempo, key: detectKey(samples, DETECT_RATE) };
  } catch (e) {
    return { ok: false, reason: `Couldn't listen to ${take.name}. ${errorDetail(e)}`.trim() };
  }
}
