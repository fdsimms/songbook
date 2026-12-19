import { useEffect, useState } from 'react';
import { EXPORT_RATE, SongAudio } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { integratedLoudness, kWeightingList } from '../core/loudness';
import { songSegments, withFades } from '../core/loop';
import { PLAIN_MASTER } from '../core/mixdown';
import { compareTrack, matchDb, measuredSound, type Comparing, type Sound } from '../core/reference';
import { nativeSongReverb } from '../core/songReverb';
import { mixLength, mixOf, scheduleOf, songLength } from '../core/timeline';
import type { Song } from '../core/types';
import type { Levels } from '../core/duck';
import { nativeWholeMix } from '../core/wholeMix';
import { engineMix, engineWholeMix, ensurePluginStates, lateForRender } from './plugins';
import type { Storage } from './storage';

/**
 * Same loudness, while comparing the mix with a reference (src/core/reference.ts): the mix and the
 * reference are each rendered as they're heard while comparing and measured the way Share mix
 * measures, and the reference is turned by the difference (`matchDb`). The reference's figure is kept,
 * so only the mix is measured again after a change to it, a moment after the change stops.
 */

/** How loud a sound is in LUFS: rendered from the song's start the way Share mix renders it, and measured. */
async function measureLoudness(song: Song, storage: Storage, sound: Sound): Promise<number> {
  const engine = SongAudio;
  if (!engine) return -Infinity;
  const schedule = scheduleOf(song);
  const clips = schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
  for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
  const mix = engineMix(song, sound.mix, storage);
  const wholeMix = engineWholeMix(song, sound.wholeMix, storage);
  await ensurePluginStates([...mix, wholeMix], storage);
  const { segments, render } = await lateForRender(mix, wholeMix, withFades(songSegments(schedule), schedule), clips, { length: Math.max(songLength(song), mixLength(song)), from: 0, kWeights: kWeightingList(EXPORT_RATE), truePeak: [] as number[] });
  const measured = await engine.measure(clips, mix, segments, PLAIN_MASTER, sound.songReverb, wholeMix, render);
  return integratedLoudness(measured.blocks);
}

/** Loudness already measured, by what was measured. */
const measured = new Map<string, number>();
const KEEP = 16;

async function loudnessOf(key: string, song: Song, storage: Storage, sound: Sound): Promise<number> {
  const known = measured.get(key);
  if (known !== undefined) return known;
  const lufs = await measureLoudness(song, storage, sound);
  measured.set(key, lufs);
  while (measured.size > KEEP) measured.delete(measured.keys().next().value as string);
  return lufs;
}

export interface LoudnessMatch {
  measuring: boolean;
  /** Why it couldn't be measured, to show instead of the match. */
  failure: string | null;
  /** The mix or the reference measured as silent, so the reference plays as recorded. */
  silent: boolean;
}

/** Wait after a change to the mix before measuring it again, so moving a slider measures once. */
const SETTLE_MS = 800;

/**
 * Keeps `comparing.matchDb` up to date while comparing with Same loudness on. Not while `recording`:
 * rendering the whole song at the same time could cost the recording, so it waits until it stops.
 */
export function useLoudnessMatch(
  song: Song | null,
  storage: Storage | null,
  levels: Levels,
  comparing: Comparing | null,
  setComparing: (fn: (c: Comparing | null) => Comparing | null) => void,
  recording: boolean,
): LoudnessMatch {
  const [state, setState] = useState<LoudnessMatch>({ measuring: false, failure: null, silent: false });
  const ref = song && comparing?.sameLoudness ? compareTrack(song, comparing) : null;
  let job: { mixKey: string; refKey: string; mix: Sound; reference: Sound } | null = null;
  if (song && ref) {
    const base: Sound = { mix: mixOf(song, levels), songReverb: nativeSongReverb(song), wholeMix: nativeWholeMix(song, 'mix') };
    const mix = measuredSound(song, base, ref.id, 'mix');
    const reference = measuredSound(song, base, ref.id, 'reference');
    const schedule = scheduleOf(song);
    job = {
      mix,
      reference,
      mixKey: JSON.stringify([song.id, schedule.filter((c) => c.trackId !== ref.id), mix]),
      refKey: JSON.stringify([song.id, schedule.filter((c) => c.trackId === ref.id), reference.mix.find((m) => m.trackId === ref.id)]),
    };
  }
  const key = job ? job.mixKey + job.refKey : '';

  useEffect(() => {
    if (!job || !song || !storage || !SongAudio) {
      setState({ measuring: false, failure: null, silent: false });
      return;
    }
    if (recording) return;
    const { mixKey, refKey, mix, reference } = job;
    let current = true;
    setState((s) => ({ ...s, measuring: true, failure: null }));
    const timer = setTimeout(async () => {
      try {
        const referenceLufs = await loudnessOf(refKey, song, storage, reference);
        const mixLufs = await loudnessOf(mixKey, song, storage, mix);
        if (!current) return;
        const db = matchDb(mixLufs, referenceLufs);
        setComparing((c) => (c ? { ...c, matchDb: db } : c));
        setState({ measuring: false, failure: null, silent: db === null });
      } catch (e) {
        if (current) setState({ measuring: false, failure: failureText("Couldn't measure how loud your mix and the reference are.", e), silent: false });
      }
      // The first match is measured at once: until it's there the reference plays as recorded.
    }, comparing?.matchDb === null ? 0 : SETTLE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // The keys say everything the measuring depends on.
  }, [key, storage, recording]);

  return state;
}
