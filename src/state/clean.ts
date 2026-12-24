import { useEffect, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { HUM_READ_RATE, cleanRefusal, cleanSamples, cleanedAs, learnNoise, cleanedTakeName, cleanedTakeNote, cleansAnything, findHum, noiseReads, nothingToCleanText, quietMoments, type QuietMoment } from '../core/clean';
import { energyOf, fadedExcerpt, loudestStretch, PREVIEW_SECONDS, type Energy, type Stretch } from '../core/cleanPreview';
import { asLong, madeInParts, partFrames } from '../core/takeParts';
import { readMono, writeAudio, writeParts } from './samples';
import type { CleanSettings, HumAt, Song, Take, TakePart } from '../core/types';
import type { Storage } from './storage';
import { drive, failed, readTake, saveAsTake, type MakeResult, type Progress, type TakeAudio } from './synth';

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

/** The file cleaned, at its own rate, one array per channel (two for a stereo file). Throws when stopped through `progress`, or when the engine fails. */
export async function renderCleaned(path: string, settings: CleanSettings, storage: Storage, progress: Progress): Promise<TakeAudio> {
  const engine = SongAudio;
  if (!engine) throw new Error(cleanUnavailable()!);
  await storage.ensureDownloaded(path);
  // Only the hiss is learned from the quiet moments: a hum comes out without listening for them.
  const quiet = settings.hiss > 0 ? (await listen(path, storage)).quiet : [];
  const full = await readTake(path, 0, 0);
  return { channels: await drive(cleanSamples(full.channels, full.rate, settings, quiet), progress, 0.05, 0.95), rate: full.rate };
}

/**
 * A track's copy of a take, cleaned as `renderCleaned` cleans it, in a temporary file whose path it
 * returns. With `parts`, only those parts of the take, one after another, each held on its own and
 * cleaned by the hiss of the whole take.
 */
export async function writeCleaned(path: string, parts: readonly TakePart[] | null, settings: CleanSettings, storage: Storage, progress: Progress): Promise<string> {
  if (!parts) {
    const out = await renderCleaned(path, settings, storage, progress);
    return writeAudio(out.channels, out.rate);
  }
  if (!SongAudio) throw new Error(cleanUnavailable()!);
  await storage.ensureDownloaded(path);
  const quiet = settings.hiss > 0 ? (await listen(path, storage)).quiet : [];
  const noise = quiet.length > 0 ? await learnedNoise(path, settings.hum, storage) : null;
  const read = (p: TakePart) => readTake(path, p.from, p.to - p.from);
  let first: TakeAudio | null = await read(parts[0]);
  const { rate } = first;
  const frames = partFrames(parts, rate);
  const share = 0.9 / parts.length;
  return writeParts(rate, first.channels.length, parts.length, async (i) => {
    const full = first ?? (await read(parts[i]));
    first = null;
    const channels = full.channels.map((c) => asLong(c, frames[i]));
    return drive(cleanSamples(channels, rate, settings, quiet, noise), progress, 0.05 + share * i, 0.05 + share * (i + 1));
  });
}

/** The loudest few seconds of the file at `path` that lie in `within` (all of it when null), at the file's own rate, one array per channel, faded at both ends; null when the file is silent. */
export async function readPreview(path: string, within: readonly Stretch[] | null, storage: Storage): Promise<TakeAudio | null> {
  const engine = SongAudio;
  if (!engine) throw new Error(cleanUnavailable()!);
  const loud = loudestStretch((await listen(path, storage)).energy, PREVIEW_SECONDS, within);
  if (!loud) return null;
  const got = await readTake(path, loud.from, loud.to - loud.from);
  return { channels: fadedExcerpt(got.channels, got.rate), rate: got.rate };
}

/** `pieces` one after another. */
function joined(pieces: readonly Float32Array[]): Float32Array {
  const out = new Float32Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pieces) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The hiss of the whole file at `path` (with `hum` taken out first), at the file's own rate, by file and hum: it is learned once, as the real clean learns it. */
const learned = new Map<string, Promise<Float64Array | null>>();

function learnedNoise(path: string, hum: HumAt | null, storage: Storage): Promise<Float64Array | null> {
  const key = `${path}:${hum ?? 0}`;
  let noise = learned.get(key);
  if (!noise) {
    noise = (async () => {
      const engine = SongAudio;
      if (!engine) throw new Error(cleanUnavailable()!);
      const { quiet, energy } = await listen(path, storage);
      const learn = (from: TakeAudio, at: readonly QuietMoment[]) => drive(learnNoise(from.channels, from.rate, hum, at), { onProgress: () => undefined, cancelled: () => false }, 0, 1);
      if (!madeInParts({ duration: energy.frame * energy.frames.length })) return learn(await readTake(path, 0, 0), quiet);
      if (quiet.length === 0) return null;
      // Too long to hold: pieces of its quiet from all through it, joined.
      const some = noiseReads(quiet);
      const got: TakeAudio[] = [];
      for (const r of some.reads) got.push(await readTake(path, r.from, r.to - r.from));
      const { rate } = got[0];
      const frames = partFrames(some.reads, rate);
      return learn({ channels: got[0].channels.map((_, c) => joined(got.map((g, i) => asLong(g.channels[c], frames[i])))), rate }, some.quiet);
    })();
    learned.set(key, noise);
    noise.catch(() => learned.delete(key));
  }
  return noise;
}

/** `excerpt`, a stretch of the file at `path` read at its own rate (`readPreview`), cleaned with `settings` and the hiss the whole file has, so it matches the made version. */
export async function cleanedPreview(path: string, excerpt: TakeAudio, settings: CleanSettings, storage: Storage): Promise<TakeAudio> {
  const { quiet } = await listen(path, storage);
  const noise = cleanedAs(settings, quiet).hiss > 0 ? await learnedNoise(path, settings.hum, storage) : null;
  const channels = await drive(cleanSamples(excerpt.channels, excerpt.rate, settings, quiet, noise), { onProgress: () => undefined, cancelled: () => false }, 0, 1);
  return { channels, rate: excerpt.rate };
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
    return { ok: true, take: await saveAsTake(song, out.channels, out.rate, cleanedTakeName(take), cleanedTakeNote(take, made), storage, take) };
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
      const samples = await readMono(path, HUM_READ_RATE, 0, 0);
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
