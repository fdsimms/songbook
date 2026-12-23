import { Share } from 'react-native';
import { EXPORT_RATE, SongAudio, type NativeClip, type NativeMix, type NativeSegment } from '../../modules/song-audio';
import { SongFiles } from '../../modules/song-files';
import { withoutReference } from '../core/cover';
import { fileUrlOf } from '../core/library';
import { exportFileName } from '../core/song';
import { nothingHeardReason } from '../core/muteSolo';
import { kWeightingList, truePeakFilter } from '../core/loudness';
import { songSegments, withFades } from '../core/loop';
import { correctedPlan, masterPlan, mixExportFormat, mixReport, PLAIN_MASTER, stemFileName, stemRenders, stemsPlan, type MixFormat, type MixReport, type StemSound } from '../core/mixdown';
import { tempoFile, tempoFileName, tempoMidi } from '../core/roundTrip';
import { saveMidiFile } from './midiFiles';
import { sectionClipLength, sectionClipName, sectionClipSegments } from '../core/sectionClip';
import { nativeSongReverb, type NativeSongReverb } from '../core/songReverb';
import { nativeWholeMix, type NativeWholeMix } from '../core/wholeMix';
import { mixLength, mixOf, scheduleOf, songLength } from '../core/timeline';
import { stillCleaning } from '../core/clean';
import { stillTuning } from '../core/tune';
import type { Section, Settings, Song, Take } from '../core/types';
import { duckLevels } from './levels';
import { engineMix, engineWholeMix, ensurePluginStates, lateForRender } from './plugins';
import { withJob } from './jobs';
import type { Storage } from './storage';

/**
 * Sending recordings out of the app with the share sheet: a whole song mixed down to one file, one
 * section of it as a short clip for an alarm sound, each track as a file of its own (stems), or a
 * single take as it was recorded. A reference (someone else's recording, src/core/cover.ts) is for listening to and
 * is never in any of them (src/core/cover.ts `withoutReference`).
 */

/** A file:// URL for the share sheet (src/core/library.ts `fileUrlOf`). */
export function fileUrl(path: string): string {
  return fileUrlOf(path);
}

export type ShareResult = { ok: true } | { ok: false; reason: string };

export type MixShareResult = { ok: true; report: MixReport } | { ok: false; reason: string };

/**
 * Writes a mix at the loudness picked (src/core/mixdown.ts `masterPlan`) and opens the share sheet with
 * it: rendered once to measure it, again with the limiter when it holds the loudest moments down
 * (`correctedPlan`), then written. The report says what the written file came out as.
 */
async function shareRendered(
  args: {
    clips: NativeClip[];
    mix: NativeMix[];
    songReverb: NativeSongReverb;
    wholeMix: NativeWholeMix;
    length: number;
    segments: NativeSegment[];
    from: number;
    name: string;
    title: string;
    format: MixFormat;
  },
  settings: Pick<Settings, 'mixLoudness'>,
): Promise<MixShareResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Sharing a mix works in the iPhone and Mac app.' };
  const { clips, mix, songReverb, wholeMix, length, from } = args;
  // Each track started early by the delay its plugins add, as in playback.
  const k = kWeightingList(EXPORT_RATE);
  const tp = truePeakFilter();
  const { segments, render } = await lateForRender(mix, wholeMix, args.segments, clips, { length, from, kWeights: k, truePeak: tp });
  const first = await engine.measure(clips, mix, segments, PLAIN_MASTER, songReverb, wholeMix, render);
  let plan = masterPlan(settings.mixLoudness, first);
  if (plan.limiter) {
    const limited = await engine.measure(clips, mix, segments, plan, songReverb, wholeMix, render);
    plan = correctedPlan(settings.mixLoudness, plan, first, limited) ?? plan;
  }
  const written = await engine.export(clips, mix, segments, plan, songReverb, wholeMix, { ...render, name: args.name, format: mixExportFormat(args.format) });
  await Share.share({ url: fileUrl(written.path), title: args.title });
  return { ok: true, report: mixReport(plan, first, written) };
}

/** Mixes the song as it sounds now (mute and solo included) and opens the share sheet with it (`shareRendered`). */
export function shareMix(full: Song, storage: Storage, settings: Pick<Settings, 'mixLoudness' | 'mixFormat'>): Promise<MixShareResult> {
  return withJob({ kind: 'shareMix', songId: full.id, songTitle: full.title, takeId: null, target: '', tab: 'layers' }, () => mixForSharing(full, storage, settings));
}

async function mixForSharing(full: Song, storage: Storage, settings: Pick<Settings, 'mixLoudness' | 'mixFormat'>): Promise<MixShareResult> {
  const ready = await songRender(full, storage);
  if (!ready.ok) return ready;
  const { song, render } = ready;
  return shareRendered({ ...render, from: 0, name: exportFileName(song.title), title: song.title, format: settings.mixFormat }, settings);
}

/** A whole song as Share mix renders it: what the engine is given, and how long it runs. */
export interface SongRender {
  clips: NativeClip[];
  mix: NativeMix[];
  songReverb: NativeSongReverb;
  wholeMix: NativeWholeMix;
  /** As the timeline plays them, before each track is started early for its plugins' delay (`lateFor`, which rendering does). */
  segments: NativeSegment[];
  /** Past the last clip by as long as reverb and echo ring on. */
  length: number;
}

/**
 * Gets a song ready to render as it sounds now (mute and solo included, never its reference): its
 * recordings downloaded, its plugins' settings in place. Refused, with the reason, while a track is
 * still being cleaned up or tuned, when there are no tracks, or where there's no engine (the web).
 */
export async function songRender(full: Song, storage: Storage): Promise<{ ok: true; song: Song; render: SongRender } | { ok: false; reason: string }> {
  const song = withoutReference(full);
  if (!SongAudio) return { ok: false, reason: 'Sharing a mix works in the iPhone and Mac app.' };
  const tuning = stillCleaning(song) ?? stillTuning(song);
  if (tuning) return { ok: false, reason: tuning };
  if (songLength(song) <= 0) return { ok: false, reason: 'There are no tracks to mix yet. Record one, or put a take on a track.' };
  const silent = nothingHeardReason(song);
  if (silent) return { ok: false, reason: silent };
  const schedule = scheduleOf(song);
  const clips = schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
  for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
  const length = mixLength(song);
  const levels = await duckLevels(song, storage);
  const mix = engineMix(song, mixOf(song, levels), storage);
  const wholeMix = engineWholeMix(song, nativeWholeMix(song, 'mix'), storage);
  await ensurePluginStates([...mix, wholeMix], storage);
  return { ok: true, song, render: { clips, mix, songReverb: nativeSongReverb(song), wholeMix, segments: withFades(songSegments(schedule), schedule), length } };
}

/**
 * Mixes one section as it sounds now into a clip of at most 29 seconds that fades out at its end
 * (src/core/sectionClip.ts), named "Song (Chorus)", and opens the share sheet with it: shared to
 * dundundun, it becomes an alarm sound. `label` is the section's name as Share showed it
 * (`sectionLabels`). At the loudness picked for the mix, as AAC.
 */
export function shareSection(full: Song, section: Section, label: string, storage: Storage, settings: Pick<Settings, 'mixLoudness'>): Promise<MixShareResult> {
  return withJob({ kind: 'shareClip', songId: full.id, songTitle: full.title, takeId: null, target: label, tab: 'layers' }, () => clipForSharing(full, section, label, storage, settings));
}

async function clipForSharing(full: Song, section: Section, label: string, storage: Storage, settings: Pick<Settings, 'mixLoudness'>): Promise<MixShareResult> {
  const song = withoutReference(full);
  if (!SongAudio) return { ok: false, reason: 'Sharing a mix works in the iPhone and Mac app.' };
  const tuning = stillCleaning(song) ?? stillTuning(song);
  if (tuning) return { ok: false, reason: tuning };
  const silent = nothingHeardReason(song);
  if (silent) return { ok: false, reason: silent };
  const schedule = scheduleOf(song);
  const segments = sectionClipSegments(schedule, section);
  if (segments.length === 0) return { ok: false, reason: `Nothing plays in ${label} yet. Record on a track there, or move the section.` };
  const clips = schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
  for (const path of new Set(segments.map((s) => clips[s.clip].path))) await storage.ensureDownloaded(path);
  const name = sectionClipName(song.title, label);
  const levels = await duckLevels(song, storage);
  const mix = engineMix(song, mixOf(song, levels), storage);
  const wholeMix = engineWholeMix(song, nativeWholeMix(song, 'mix'), storage);
  await ensurePluginStates([...mix, wholeMix], storage);
  return shareRendered(
    { clips, mix, songReverb: nativeSongReverb(song), wholeMix, length: sectionClipLength(section), segments, from: section.start, name, title: `${song.title} (${label})`, format: 'aac' },
    settings,
  );
}

/**
 * Each track or group in `trackIds` as a file of its own (src/core/mixdown.ts `stemsPlan`), all from the song's
 * start, once for each sound picked (`stemRenders`), with the tempo and sections as a MIDI file when
 * `withTempo` (src/core/roundTrip.ts), opened together in one share sheet.
 */
export function shareStems(full: Song, storage: Storage, trackIds: readonly string[], sound: StemSound, withTempo: boolean): Promise<ShareResult> {
  return withJob({ kind: 'shareTracks', songId: full.id, songTitle: full.title, takeId: null, target: '', tab: 'layers' }, () => stemsForSharing(full, storage, trackIds, sound, withTempo));
}

async function stemsForSharing(full: Song, storage: Storage, trackIds: readonly string[], sound: StemSound, withTempo: boolean): Promise<ShareResult> {
  const song = withoutReference(full);
  const engine = SongAudio;
  const files = SongFiles;
  if (!engine || !files) return { ok: false, reason: 'Sharing tracks works in the iPhone and Mac app.' };
  const renders = stemRenders(sound);
  const levels = renders.includes('mix') ? await duckLevels(song, storage) : {};
  const plans = renders.map((render) => ({ render, plan: stemsPlan(song, trackIds, render, render === 'mix' ? levels : {}) }));
  if (plans.some((p) => !p.plan)) return { ok: false, reason: 'Those tracks have nothing on them to share.' };
  // As recorded leaves clean up and pitch correction out, so it needn't wait for them.
  // Every track that plays, a group's included.
  const mixed = plans.find((p) => p.render === 'mix')?.plan;
  const playing = mixed ? [...new Set(mixed.stems.flatMap((stem) => stem.schedule.map((c) => c.trackId)))] : [];
  const tuning = mixed ? (stillCleaning(song, playing) ?? stillTuning(song, playing)) : null;
  if (tuning) return { ok: false, reason: tuning };
  const k = kWeightingList(EXPORT_RATE);
  const paths: string[] = [];
  if (withTempo && tempoFile(song)) paths.push(await saveMidiFile(tempoMidi(song), tempoFileName(song.title)));
  for (const { render, plan } of plans) {
    for (const stem of plan!.stems) {
      const clips = stem.schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
      for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
      const mix = engineMix(song, stem.mix, storage);
      await ensurePluginStates(mix, storage);
      // Stems aren't leveled, so their true peak isn't worth the time it takes to find.
      const late = await lateForRender(mix, plan!.wholeMix, withFades(songSegments(stem.schedule), stem.schedule), clips, { length: plan!.length, from: 0, kWeights: k, truePeak: [] as number[] });
      const written = await engine.export(clips, mix, late.segments, PLAIN_MASTER, plan!.songReverb, plan!.wholeMix, { ...late.render, name: stemFileName(stem.name, render, sound), format: 'wav' });
      paths.push(written.path);
    }
  }
  await files.shareFiles(paths);
  return { ok: true };
}

export async function shareTake(song: Song, take: Take, storage: Storage): Promise<void> {
  // No screen offers it; this is for the next one that would.
  if (take.reference) throw new Error("A reference is someone else's recording, so it isn't shared.");
  const path = storage.library.path(song.id, take.file);
  await storage.ensureDownloaded(path);
  // The share sheet and the receiving app show the file's own name, which on disk is a random id.
  // A copy named after the take goes in the same temporary folder the mixes are written to.
  const temp = (await SongFiles?.folders())?.temp;
  if (!temp) {
    await Share.share({ url: fileUrl(path), title: take.name });
    return;
  }
  const ext = /\.(\w+)$/.exec(take.file)?.[1] ?? 'm4a';
  const folder = `${temp.replace(/\/+$/, '')}/Exports`;
  const named = `${folder}/${exportFileName(take.name)}.${ext}`;
  await storage.files.makeDir(folder);
  await storage.files.remove(named).catch(() => undefined);
  await storage.files.copy(path, named);
  await Share.share({ url: fileUrl(named), title: take.name });
}
