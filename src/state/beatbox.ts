import { SongAudio } from '../../modules/song-audio';
import { BEATBOX_RATE, MAX_BEATBOX_SECONDS, beatboxHits, beatboxPasses, gridOf, type BeatboxPass, type BeatboxRecording } from '../core/beatbox';
import { errorDetail } from '../core/failure';
import { pcmFromBase64 } from '../core/pcm';
import type { Song } from '../core/types';
import type { Storage } from './storage';

/**
 * Listening to a beatbox take for the hits in it (src/core/beatbox.ts decides what it hears). The
 * engine only reads the samples. Nothing is written: the person picks Add or Replace on what it found.
 */

export type Beatboxed = { ok: true; passes: BeatboxPass[] } | { ok: false; reason: string };

/** The passes of a beatbox take, each its bars of steps. */
export async function listenToBeatbox(song: Song, recording: BeatboxRecording, storage: Storage): Promise<Beatboxed> {
  const engine = SongAudio;
  const take = song.takes.find((t) => t.id === recording.takeId);
  if (!engine || !take) return { ok: false, reason: "Couldn't find the beatbox recording." };
  try {
    const path = storage.library.path(song.id, take.file);
    await storage.ensureDownloaded(path);
    const samples = pcmFromBase64(await engine.readSamples(path, BEATBOX_RATE, 0, Math.min(recording.duration, MAX_BEATBOX_SECONDS)));
    const hits = beatboxHits(samples, BEATBOX_RATE);
    const passes = beatboxPasses({ hits, origin: recording.origin, duration: samples.length / BEATBOX_RATE, bars: recording.bars, ...gridOf(song) });
    return { ok: true, passes };
  } catch (e) {
    return { ok: false, reason: `Couldn't listen to ${take.name}. ${errorDetail(e)}`.trim() };
  }
}
