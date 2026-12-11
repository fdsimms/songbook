import { Share } from 'react-native';
import { EXPORT_RATE, SongAudio } from '../../modules/song-audio';
import { SongFiles } from '../../modules/song-files';
import { exportFileName } from '../core/song';
import { kWeightingList } from '../core/loudness';
import { songSegments, withFades } from '../core/loop';
import { correctedPlan, masterPlan, mixReport, PLAIN_MASTER, stemsPlan, type MixReport, type StemSound } from '../core/mixdown';
import { mixLength, mixOf, scheduleOf, songLength } from '../core/timeline';
import type { Settings, Song, Take } from '../core/types';
import type { Storage } from './storage';

/**
 * Sending recordings out of the app with the share sheet: a whole song mixed down to one file, or a
 * single take as it was recorded.
 */

/** A file:// URL for the share sheet. Paths in iCloud Drive have spaces and tildes in them. */
export function fileUrl(path: string): string {
  return 'file://' + encodeURI(path);
}

export type ShareResult = { ok: true } | { ok: false; reason: string };

/**
 * Mixes the song as it sounds now (mute and solo included) and opens the share sheet with it, at the
 * loudness picked (src/core/mixdown.ts `masterPlan`): rendered once to measure it, again with the
 * limiter when it holds the loudest moments down (`correctedPlan`), then written. The result says what
 * the written file came out as.
 */
export async function shareMix(
  song: Song,
  storage: Storage,
  settings: Pick<Settings, 'mixLoudness' | 'mixLossless'>,
): Promise<{ ok: true; report: MixReport } | { ok: false; reason: string }> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Sharing a mix works in the iPhone and Mac app.' };
  if (songLength(song) <= 0) return { ok: false, reason: 'There are no layers to mix yet. Record one, or add a take to Layers.' };
  const schedule = scheduleOf(song);
  const clips = schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
  for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
  const mix = mixOf(song);
  // Past the last clip by as long as reverb and echo ring on.
  const length = mixLength(song);
  const segments = withFades(songSegments(schedule), schedule);
  const k = kWeightingList(EXPORT_RATE);
  const first = await engine.measure(clips, mix, length, segments, PLAIN_MASTER, k);
  let plan = masterPlan(settings.mixLoudness, first);
  if (plan.limiter) {
    const limited = await engine.measure(clips, mix, length, segments, plan, k);
    plan = correctedPlan(settings.mixLoudness, plan, first, limited) ?? plan;
  }
  const written = await engine.export(clips, mix, length, exportFileName(song.title), segments, plan, settings.mixLossless ? 'lossless' : 'aac', k);
  await Share.share({ url: fileUrl(written.path), title: song.title });
  return { ok: true, report: mixReport(plan, first, written) };
}

/**
 * Each track in `trackIds` as a file of its own (src/core/mixdown.ts `stemsPlan`), all from the song's
 * start, opened together in one share sheet.
 */
export async function shareStems(song: Song, storage: Storage, trackIds: readonly string[], sound: StemSound): Promise<ShareResult> {
  const engine = SongAudio;
  const files = SongFiles;
  if (!engine || !files) return { ok: false, reason: 'Sharing tracks works in the iPhone and Mac app.' };
  const plan = stemsPlan(song, trackIds, sound);
  if (!plan) return { ok: false, reason: 'Those tracks have nothing on them to share.' };
  const k = kWeightingList(EXPORT_RATE);
  const paths: string[] = [];
  for (const stem of plan.stems) {
    const clips = stem.schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
    for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
    const segments = withFades(songSegments(stem.schedule), stem.schedule);
    const written = await engine.export(clips, stem.mix, plan.length, stem.name, segments, PLAIN_MASTER, 'wav', k);
    paths.push(written.path);
  }
  await files.shareFiles(paths);
  return { ok: true };
}

export async function shareTake(song: Song, take: Take, storage: Storage): Promise<void> {
  const path = storage.library.path(song.id, take.file);
  await storage.ensureDownloaded(path);
  await Share.share({ url: fileUrl(path), title: take.name });
}
