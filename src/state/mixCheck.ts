import { useCallback, useSyncExternalStore } from 'react';
import { EXPORT_RATE, SongAudio } from '../../modules/song-audio';
import { stillCleaning } from '../core/clean';
import { withoutReference } from '../core/cover';
import { errorDetail, failureText } from '../core/failure';
import { kWeightingList, truePeakFilter } from '../core/loudness';
import { songSegments, withFades } from '../core/loop';
import { addHeard, checkMix, checkReads, clippedPlaces, mixCheckKey, nothingHeard, savedMixCheck, type Heard, type MixCheckResult, type TrackHeard } from '../core/mixCheck';
import { masterPlan, mixReport, PLAIN_MASTER, stemsPlan } from '../core/mixdown';
import { nativeSongReverb } from '../core/songReverb';
import { READ_RATE } from '../core/spectrum';
import { mixLength, mixOf, scheduleOf, songLength } from '../core/timeline';
import { SILENT } from '../core/muteSolo';
import { stillTuning } from '../core/tune';
import type { Settings, Song } from '../core/types';
import { trackGain } from '../core/volume';
import { nativeWholeMix } from '../core/wholeMix';
import { demoMixCheck } from './demo';
import { beginJob } from './jobs';
import { duckLevels } from './levels';
import { PEAK_BUCKET, readPeaks } from './peaks';
import { engineMix, engineWholeMix, ensurePluginStates, lateForRender } from './plugins';
import { readAudio } from './samples';
import type { Storage } from './storage';

/**
 * Check the mix (src/core/mixCheck.ts) on the phone: each track that's heard rendered alone through its
 * effects and group (as Share, each track does it), then the whole mix, each to a temporary file read
 * in short pieces spread through it and deleted after. Takes about as long as sharing each track.
 *
 * The last check of each song is kept for the session with the mix it was made of (`mixCheckKey`), so
 * the panel can say when the mix has changed since; a check running goes on with the panel closed.
 */

export type MixCheckState =
  | { kind: 'idle' }
  | { kind: 'checking'; step: string; done: number; of: number }
  | { kind: 'done'; results: MixCheckResult[]; key: string; at: Date; applied: AppliedFixes }
  | { kind: 'failed'; reason: string };

/**
 * The fixes made from the panel, by the row they belong to (`fixId`): each is how to put it back, or null for
 * one that only shows controls (a pan). A row in here shows its controls in place of its button.
 */
export type AppliedFixes = Record<string, ((s: Song) => Song) | null>;

/** A row's id in `AppliedFixes`: its check, and which of its findings when it lists several. */
export const fixId = (kind: string, item?: number) => (item === undefined ? kind : `${kind}:${item}`);

const IDLE: MixCheckState = { kind: 'idle' };
const states = new Map<string, MixCheckState>();
const stops = new Set<string>();
const listeners = new Set<() => void>();

function set(songId: string, state: MixCheckState) {
  states.set(songId, state);
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The song's check: idle, running, done or failed. */
export function useMixCheck(songId: string): MixCheckState {
  return useSyncExternalStore(subscribe, useCallback(() => states.get(songId) ?? IDLE, [songId]));
}

/**
 * A fix made or put back from the panel (or a control it shows): the check now describes the mix as it is, so
 * the other rows' buttons stay usable. `applied` says which rows show controls; `key` is the mix after the change.
 * Does nothing when the mix had already changed some other way, which the panel keeps saying.
 */
export function acceptMixChange(songId: string, key: string, applied?: (was: AppliedFixes) => AppliedFixes): void {
  const state = states.get(songId);
  if (state?.kind !== 'done') return;
  set(songId, { ...state, key, applied: applied ? applied(state.applied) : state.applied });
}

/** Stops a check after the step it's on. */
export function stopMixCheck(songId: string): void {
  if (states.get(songId)?.kind === 'checking') stops.add(songId);
}

class Stopped extends Error {}

/** Checks the song's mix as it sounds now. A check already running for it is left to finish. */
export async function startMixCheck(full: Song, storage: Storage, settings: Pick<Settings, 'mixLoudness'>): Promise<void> {
  if (states.get(full.id)?.kind === 'checking') return;
  // The web preview has no engine: it shows what a check of the sample song might find.
  if (!SongAudio) return set(full.id, { kind: 'done', results: demoMixCheck(full), key: mixCheckKey(full), at: new Date(), applied: {} });
  stops.delete(full.id);
  const key = mixCheckKey(full);
  // On the jobs list too (src/state/jobs.ts), where Stop works as it does on the panel.
  const job = beginJob({ kind: 'mixCheck', songId: full.id, songTitle: full.title, takeId: null, target: '', tab: 'layers', stoppable: true });
  try {
    const results = await check(full, storage, settings, (step, done, of) => {
      if (stops.has(full.id) || job.stopped()) throw new Stopped();
      set(full.id, { kind: 'checking', step, done, of });
      job.progress(done / of);
    });
    const at = new Date();
    set(full.id, typeof results === 'string' ? { kind: 'failed', reason: results } : { kind: 'done', results, key, at, applied: {} });
    // Kept beside the song so an agent reading it through the MCP can see the result; the check itself is already shown.
    if (typeof results !== 'string') await storage.library.saveMixCheck(full.id, savedMixCheck(results, key, settings.mixLoudness, at)).catch(() => undefined);
    if (typeof results === 'string') job.fail(results);
    else job.finish();
  } catch (e) {
    set(full.id, e instanceof Stopped ? IDLE : { kind: 'failed', reason: failureText("Couldn't check the mix.", e) });
    if (e instanceof Stopped) job.cancel();
    else job.fail(errorDetail(e));
  } finally {
    stops.delete(full.id);
  }
}

/** The results, or why it couldn't check. `step` is told before each render, and throws to stop. */
async function check(
  full: Song,
  storage: Storage,
  settings: Pick<Settings, 'mixLoudness'>,
  step: (text: string, done: number, of: number) => void,
): Promise<MixCheckResult[] | string> {
  const engine = SongAudio!;
  const song = withoutReference(full);
  if (songLength(song) <= 0) return 'There are no tracks to check yet. Record one, or put a take on a track.';
  if (mixLength(song) <= 0) return `${SILENT}, so there's nothing to check. Unmute a track or turn solo off on the Tracks tab, then check again.`;
  const waiting = stillCleaning(song) ?? stillTuning(song);
  if (waiting) return waiting;
  const levels = await duckLevels(song, storage);
  // Every track that's heard: not a group (its tracks are checked through it), and not muted or soloed away.
  const heardIds = song.tracks.filter((t) => !t.isGroup && t.clips.length > 0 && trackGain(t, song.tracks) > 0).map((t) => t.id);
  const plan = stemsPlan(song, heardIds, 'mix', levels);
  const stems = plan?.stems ?? [];
  const of = stems.length + 1;
  const k = kWeightingList(EXPORT_RATE);
  const made: string[] = [];

  // Reads a render in pieces, then deletes it.
  async function hear(path: string, length: number): Promise<Heard> {
    let heard = nothingHeard(READ_RATE);
    for (const r of checkReads(length)) {
      const { channels, samples } = await readAudio(path, READ_RATE, r.from, r.length, true);
      heard = addHeard(heard, samples, channels);
    }
    return heard;
  }

  try {
    const tracks: TrackHeard[] = [];
    for (const [i, stem] of stems.entries()) {
      const track = song.tracks.find((t) => t.id === stem.trackId)!;
      step(`Checking ${track.name} (${i + 1} of ${of})`, i, of);
      const clips = stem.schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
      for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
      const mix = engineMix(song, stem.mix, storage);
      await ensurePluginStates(mix, storage);
      const late = await lateForRender(mix, plan!.wholeMix, withFades(songSegments(stem.schedule), stem.schedule), clips, { length: plan!.length, from: 0, kWeights: k, truePeak: [] as number[] });
      const written = await engine.export(clips, mix, late.segments, PLAIN_MASTER, plan!.songReverb, plan!.wholeMix, { ...late.render, name: `Mix check ${i + 1}`, format: 'wav' });
      made.push(written.path);
      tracks.push({ track, heard: await hear(written.path, plan!.length) });
    }

    step(`Checking the whole mix (${of} of ${of})`, of - 1, of);
    const schedule = scheduleOf(song);
    const clips = schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
    for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
    const length = mixLength(song);
    const mix = engineMix(song, mixOf(song, levels), storage);
    const wholeMix = engineWholeMix(song, nativeWholeMix(song, 'mix'), storage);
    await ensurePluginStates([...mix, wholeMix], storage);
    const late = await lateForRender(mix, wholeMix, withFades(songSegments(schedule), schedule), clips, { length, from: 0, kWeights: k, truePeak: truePeakFilter() });
    const written = await engine.export(clips, mix, late.segments, PLAIN_MASTER, nativeSongReverb(song), wholeMix, { ...late.render, name: 'Mix check', format: 'wav' });
    made.push(written.path);
    const mixHeard = await hear(written.path, length);
    // How hard Share mix's limiter would work on this mix, measured untouched as Share mix measures it first.
    const limitedDb = mixReport(masterPlan(settings.mixLoudness, written), written, written).limited;

    // Clipping is in the recordings themselves, so it's read from each take's waveform.
    const peaks = new Map<string, number[]>();
    const clipped = [];
    for (const t of tracks) {
      for (const c of t.track.clips) {
        if (peaks.has(c.takeId)) continue;
        const take = song.takes.find((x) => x.id === c.takeId);
        if (!take) continue;
        const read = await readPeaks(storage.library.path(song.id, take.file), storage.ensureDownloaded).catch(() => null);
        if (read) peaks.set(c.takeId, read);
      }
      clipped.push({ track: t.track, places: clippedPlaces(t.track.clips, peaks, PEAK_BUCKET) });
    }

    return checkMix({ tracks, mix: mixHeard, clipped, loudness: settings.mixLoudness, limitedDb });
  } finally {
    for (const path of made) await storage.files.remove(path).catch(() => undefined);
  }
}
