import { EXPORT_RATE, SongAudio } from '../../modules/song-audio';
import { stillCleaning } from '../core/clean';
import { stillTuning } from '../core/tune';
import { kWeightingList } from '../core/loudness';
import { songSegments, withFades } from '../core/loop';
import { addMerge, mergedName, mergeGain, mergePlan, PLAIN_MASTER } from '../core/mixdown';
import type { Song } from '../core/types';
import { nativeWholeMix } from '../core/wholeMix';
import { duckLevels } from './levels';
import type { ShareResult } from './share';
import { engineMix, ensurePluginStates, lateForRender } from './plugins';
import { withJob } from './jobs';
import type { Storage } from './storage';
import type { Change } from './useSong';

/**
 * Merges tracks into one: mixes them (effects, volume, pan and their share of the song reverb included) to a lossless file, moves it into
 * the song as a take, and puts that on a new track with the merged ones muted (src/core/mixdown.ts).
 * Not undoable, like a recording: the new take's file is already in the song by then.
 */
export function mergeTracks(song: Song, trackIds: readonly string[], storage: Storage, change: Change): Promise<ShareResult> {
  return withJob({ kind: 'merge', songId: song.id, songTitle: song.title, takeId: null, target: '', tab: 'layers' }, () => merged(song, trackIds, storage, change));
}

async function merged(song: Song, trackIds: readonly string[], storage: Storage, change: Change): Promise<ShareResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Merging tracks works in the iPhone and Mac app.' };
  const plan = mergePlan(song, trackIds, await duckLevels(song, storage));
  if (!plan) return { ok: false, reason: 'Those tracks have nothing on them to merge.' };
  const tuning = stillCleaning(song, trackIds) ?? stillTuning(song, trackIds);
  if (tuning) return { ok: false, reason: tuning };
  const clips = plan.schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
  for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
  const mix = engineMix(song, plan.mix, storage);
  await ensurePluginStates(mix, storage);
  const k = kWeightingList(EXPORT_RATE);
  // Only the sample peak matters to a merge (`mergeGain`), so no true peak.
  // Not the whole mix's effects: the merge becomes a track, which goes through them again when it plays.
  const wholeMix = nativeWholeMix(song, 'none');
  const { segments, render } = await lateForRender(mix, wholeMix, withFades(songSegments(plan.schedule), plan.schedule), clips, { length: plan.length, from: plan.start, kWeights: k, truePeak: [] as number[] });
  const { peak } = await engine.measure(clips, mix, segments, PLAIN_MASTER, plan.songReverb, wholeMix, render);
  const master = { ...PLAIN_MASTER, gain: mergeGain(peak) };
  const { path: temp } = await engine.export(clips, mix, segments, master, plan.songReverb, wholeMix, { ...render, name: `merge-${Date.now()}`, format: 'lossless' });
  const duration = await engine.duration(temp);
  const name = mergedName(song.tracks.filter((t) => trackIds.includes(t.id)));
  const now = new Date();
  const take = await storage.library.importRecording(song.id, temp, duration, name, now);
  change((s) => addMerge(s, trackIds, take, plan.start, master.gain, now), { now: true, history: false });
  return { ok: true };
}
