import { EXPORT_RATE, SongAudio, type NativeMix } from '../../modules/song-audio';
import { withoutReference } from '../core/cover';
import { songSegments, withFades } from '../core/loop';
import { kWeightingList, truePeakFilter } from '../core/loudness';
import { liveMaster, MATCHED_LOUDNESS, masterPlan, NO_MASTER, PLAIN_MASTER, type MasterPlan } from '../core/mixdown';
import { mixCheckKey } from '../core/mixCheck';
import { mixLength, scheduleOf } from '../core/timeline';
import type { Comparing } from '../core/reference';
import type { NativeSongReverb } from '../core/songReverb';
import type { NativeWholeMix } from '../core/wholeMix';
import type { Song } from '../core/types';
import { lateForRender } from './plugins';
import type { Storage } from './storage';

type Engine = NonNullable<typeof SongAudio>;
type Sound = { mix: NativeMix[]; songReverb: NativeSongReverb; wholeMix: NativeWholeMix };

/**
 * Playback that matches loudness: the song is measured once with the offline renderer Share mix uses,
 * the gain and limiter that bring it to `MATCHED_LOUDNESS` are worked out as Share mix works them out
 * (src/core/mixdown.ts `masterPlan`), and the engine plays through them (`setMaster`). Nothing is
 * written: it only changes what is heard, on this device.
 */

/** The plans already worked out, by what the song is made of (`mixCheckKey`), so a second Play doesn't measure again. Kept for the session. */
const plans = new Map<string, MasterPlan>();
const KEPT = 20;

/**
 * Sets the engine's master for the song about to play. `sound` is what the engine plays (src/state/playback.ts
 * `soundOf`), measured as it is heard. Matched to streaming loudness when `on`, none
 * when not, while comparing with a reference (which has its own loudness matching), or when the song
 * can't be measured. Resolves once it is set, and never rejects: a song that can't be measured plays as
 * it is.
 */
export async function applyMaster(engine: Engine, setup: { song: Song; storage: Storage | null; comparing: Comparing | null; sound: Sound }, on: boolean): Promise<void> {
  const plan = on && !setup.comparing ? await planFor(engine, setup.song, setup.storage, setup.sound).catch(() => null) : null;
  await engine.setMaster(plan ? liveMaster(plan) : NO_MASTER).catch(() => undefined);
}

async function planFor(engine: Engine, full: Song, storage: Storage | null, sound: Sound): Promise<MasterPlan | null> {
  const song = withoutReference(full);
  if (!storage || mixLength(song) <= 0) return null;
  const key = `${song.id}|${mixCheckKey(song)}`;
  const known = plans.get(key);
  if (known) return known;
  const schedule = scheduleOf(song);
  const clips = schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
  for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
  // As playback hears it: the same sound, each track started early by the delay its plugins add (`lateForRender`).
  const { mix, songReverb, wholeMix } = sound;
  const { segments, render } = await lateForRender(mix, wholeMix, withFades(songSegments(schedule), schedule), clips, { length: mixLength(song), from: 0, kWeights: kWeightingList(EXPORT_RATE), truePeak: truePeakFilter() });
  const first = await engine.measure(clips, mix, segments, PLAIN_MASTER, songReverb, wholeMix, render);
  const plan = masterPlan(MATCHED_LOUDNESS, first);
  if (plans.size >= KEPT) plans.delete(plans.keys().next().value!);
  plans.set(key, plan);
  return plan;
}
