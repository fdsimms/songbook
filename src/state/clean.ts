import { useEffect, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { HUM_READ_RATE, cleanRefusal, cleanSamples, cleanedAs, learnNoise, cleanedTakeName, cleanedTakeNote, cleansAnything, findHum, nothingToCleanText, quietMoments, type QuietMoment } from '../core/clean';
import { energyOf, fadedExcerpt, loudestStretch, PREVIEW_SECONDS, type Energy, type Stretch } from '../core/cleanPreview';
import { pcmFromBase64, splitChannels } from '../core/pcm';
import { OUTPUT_RATE } from '../core/synth';
import type { CleanSettings, HumAt, Song, Take } from '../core/types';
import type { Storage } from './storage';
import { drive, failed, saveAsTake, type MakeResult, type Progress } from './synth';

/**
 * Cleaning a take (src/core/clean.ts decides how): the engine reads its samples, a channel each, and
 * writes the cleaned file. Used for a cleaned version of a take (a new take, `makeCleanedVersion`) and
 * for a track's Clean up (useClean.ts). `useHeard` listens to a recording's quiet parts for a hum,
 * and the same listening finds the quiet moments its hiss is learned from, which the
 * cleaning then goes by, so the screen and the cleaned file can't disagree about whether there are any.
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
  // Only the hiss is learned from the quiet moments: a hum comes out without listening for them.
  const quiet = settings.hiss > 0 ? (await listen(path, storage)).quiet : [];
  const full = await engine.readChannels(path, OUTPUT_RATE, 0, 0);
  return drive(cleanSamples(splitChannels(pcmFromBase64(full.samples), full.channels), OUTPUT_RATE, settings, quiet), progress, 0.05, 0.95);
}

/** The loudest few seconds of the file at `path` that lie in `within` (all of it when null), at `OUTPUT_RATE`, one array per channel, faded at both ends; null when the file is silent. */
export async function readPreview(path: string, within: readonly Stretch[] | null, storage: Storage): Promise<Float32Array[] | null> {
  const engine = SongAudio;
  if (!engine) throw new Error(cleanUnavailable()!);
  const loud = loudestStretch((await listen(path, storage)).energy, PREVIEW_SECONDS, within);
  if (!loud) return null;
  const got = await engine.readChannels(path, OUTPUT_RATE, loud.from, loud.to - loud.from);
  return fadedExcerpt(splitChannels(pcmFromBase64(got.samples), got.channels), OUTPUT_RATE);
}

/** The hiss of the whole file at `path` (with `hum` taken out first), by file and hum: it is learned once, as the real clean learns it. */
const learned = new Map<string, Promise<Float64Array | null>>();

function learnedNoise(path: string, hum: HumAt | null, storage: Storage): Promise<Float64Array | null> {
  const key = `${path}:${hum ?? 0}`;
  let noise = learned.get(key);
  if (!noise) {
    noise = (async () => {
      const engine = SongAudio;
      if (!engine) throw new Error(cleanUnavailable()!);
      const { quiet } = await listen(path, storage);
      const full = await engine.readChannels(path, OUTPUT_RATE, 0, 0);
      return drive(learnNoise(splitChannels(pcmFromBase64(full.samples), full.channels), OUTPUT_RATE, hum, quiet), { onProgress: () => undefined, cancelled: () => false }, 0, 1);
    })();
    learned.set(key, noise);
    noise.catch(() => learned.delete(key));
  }
  return noise;
}

/** `excerpt`, a stretch of the file at `path`, cleaned with `settings` and the hiss the whole file has, so it matches the made version. */
export async function cleanedPreview(path: string, excerpt: readonly Float32Array[], settings: CleanSettings, storage: Storage): Promise<Float32Array[]> {
  const { quiet } = await listen(path, storage);
  const noise = cleanedAs(settings, quiet).hiss > 0 ? await learnedNoise(path, settings.hum, storage) : null;
  return drive(cleanSamples(excerpt, OUTPUT_RATE, settings, quiet, noise), { onProgress: () => undefined, cancelled: () => false }, 0, 1);
}

/** The take cleaned with `settings`, as a new take as long as the take. */
export async function makeCleanedVersion(song: Song, take: Take, settings: CleanSettings, storage: Storage, progress: Progress): Promise<MakeResult> {
  const refusal = cleanUnavailable() ?? cleanRefusal(take);
  if (refusal) return { ok: false, reason: refusal };
  try {
    const path = storage.library.path(song.id, take.file);
    // What's really taken out: no hiss from a take with no quiet moment to learn it from.
    const made = settings.hiss > 0 ? cleanedAs(settings, (await listen(path, storage)).quiet) : settings;
    if (!cleansAnything(made)) return { ok: false, reason: nothingToCleanText(take.name) };
    const out = await renderCleaned(path, settings, storage, progress);
    return { ok: true, take: await saveAsTake(song, out, cleanedTakeName(take), cleanedTakeNote(take, made), storage) };
  } catch (e) {
    return failed(e);
  }
}

/** What listening to a recording finds: its hum, and the quiet moments its hiss can be learned from (none when it's played all the way through). */
export interface Heard {
  hum: HumAt | null;
  quiet: QuietMoment[];
  /** How loud it is along its length, for picking what Clean up's preview plays (src/core/cleanPreview.ts). */
  energy: Energy;
}

/** What was heard in each file this session, by path: a recording doesn't change, so it's listened to once. */
const heard = new Map<string, Promise<Heard>>();

/** The file at `path` listened to, once a session. A failed read is tried again next time rather than remembered. */
export function listen(path: string, storage: Storage): Promise<Heard> {
  let listening = heard.get(path);
  if (!listening) {
    listening = (async () => {
      const engine = SongAudio;
      if (!engine) throw new Error(cleanUnavailable()!);
      await storage.ensureDownloaded(path);
      const samples = pcmFromBase64(await engine.readSamples(path, HUM_READ_RATE, 0, 0));
      return { hum: findHum(samples, HUM_READ_RATE), quiet: quietMoments(samples, HUM_READ_RATE), energy: energyOf(samples, HUM_READ_RATE) };
    })();
    heard.set(path, listening);
    listening.catch(() => heard.delete(path));
  }
  return listening;
}

/**
 * What was heard in each of the files at `paths`, by path: a file is missing until it's been listened
 * to (or when it can't be, as in the web preview).
 */
export function useHeard(paths: readonly string[], storage: Storage | null): ReadonlyMap<string, Heard> {
  const [found, setFound] = useState<ReadonlyMap<string, Heard>>(new Map());
  const key = paths.join('\n');
  useEffect(() => {
    if (!key || !storage || !SongAudio) return;
    let current = true;
    for (const path of key.split('\n')) {
      listen(path, storage).then(
        (h) => current && setFound((was) => (was.get(path) === h ? was : new Map(was).set(path, h))),
        () => undefined,
      );
    }
    return () => {
      current = false;
    };
  }, [key, storage]);
  return found;
}
