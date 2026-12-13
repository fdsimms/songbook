import { useEffect, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { HUM_READ_RATE, cleanRefusal, cleanSamples, cleanedTakeName, cleanedTakeNote, findHum } from '../core/clean';
import { pcmFromBase64, splitChannels } from '../core/pcm';
import { OUTPUT_RATE } from '../core/synth';
import type { CleanSettings, HumAt, Song, Take } from '../core/types';
import type { Storage } from './storage';
import { drive, failed, saveAsTake, type MakeResult, type Progress } from './synth';

/**
 * Cleaning a take (src/core/clean.ts decides how): the engine reads its samples, a channel each, and
 * writes the cleaned file. Used for a cleaned version of a take (a new take, `makeCleanedVersion`) and
 * for a track's Clean up (useClean.ts). `useFoundHum` listens to a recording's quiet parts for a hum.
 */

/** Why Clean up can't be made here, or null when it can. */
export function cleanUnavailable(): string | null {
  return SongAudio ? null : 'Clean up works in the iPhone and Mac app.';
}

/** The file cleaned, at `OUTPUT_RATE`, one array per channel (two for a stereo file). Throws when stopped through `progress`, or when the engine fails. */
export async function renderCleaned(path: string, settings: CleanSettings, storage: Storage, progress: Progress): Promise<Float32Array[]> {
  const engine = SongAudio;
  if (!engine) throw new Error(cleanUnavailable()!);
  await storage.ensureDownloaded(path);
  const full = await engine.readChannels(path, OUTPUT_RATE, 0, 0);
  return drive(cleanSamples(splitChannels(pcmFromBase64(full.samples), full.channels), OUTPUT_RATE, settings), progress, 0.05, 0.95);
}

/** The take cleaned with `settings`, as a new take as long as the take. */
export async function makeCleanedVersion(song: Song, take: Take, settings: CleanSettings, storage: Storage, progress: Progress): Promise<MakeResult> {
  const refusal = cleanUnavailable() ?? cleanRefusal(take);
  if (refusal) return { ok: false, reason: refusal };
  try {
    const out = await renderCleaned(storage.library.path(song.id, take.file), settings, storage, progress);
    return { ok: true, take: await saveAsTake(song, out, cleanedTakeName(take), cleanedTakeNote(take, settings), storage) };
  } catch (e) {
    return failed(e);
  }
}

/** Hum found in each file this session, by path: a recording doesn't change, so it's listened to once. */
const found = new Map<string, Promise<HumAt | null>>();

async function listenForHum(path: string, storage: Storage): Promise<HumAt | null> {
  const engine = SongAudio;
  if (!engine) return null;
  await storage.ensureDownloaded(path);
  return findHum(pcmFromBase64(await engine.readSamples(path, HUM_READ_RATE, 0, 0)), HUM_READ_RATE);
}

/**
 * The hum found in the quiet parts of the file at `path`: undefined until it's been listened to (or
 * when it can't be, as in the web preview), then the hum's note or null for none.
 */
export function useFoundHum(path: string | null, storage: Storage | null): HumAt | null | undefined {
  const [hum, setHum] = useState<{ path: string; hum: HumAt | null } | null>(null);
  useEffect(() => {
    if (!path || !storage || !SongAudio) return;
    let current = true;
    let listening = found.get(path);
    if (!listening) {
      listening = listenForHum(path, storage);
      found.set(path, listening);
      // A failed read is tried again next time rather than remembered as no hum.
      listening.catch(() => found.delete(path));
    }
    listening.then(
      (h) => current && setHum({ path, hum: h }),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [path, storage]);
  return hum && hum.path === path ? hum.hum : undefined;
}
