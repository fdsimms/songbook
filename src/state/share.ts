import { Share } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { exportFileName } from '../core/song';
import { songSegments, withFades } from '../core/loop';
import { withoutReference } from '../core/cover';
import { levelGain } from '../core/mixdown';
import { sectionClipLength, sectionClipName, sectionClipSegments } from '../core/sectionClip';
import { mixLength, mixOf, scheduleOf, songLength } from '../core/timeline';
import type { Section, Settings, Song, Take } from '../core/types';
import type { Storage } from './storage';

/**
 * Sending recordings out of the app with the share sheet: a whole song mixed down to one file, one
 * section of it as a short clip for an alarm sound, or a single take as it was recorded.
 */

/** A file:// URL for the share sheet. Paths in iCloud Drive have spaces and tildes in them. */
export function fileUrl(path: string): string {
  return 'file://' + encodeURI(path);
}

export type ShareResult = { ok: true } | { ok: false; reason: string };

/**
 * Mixes the song as it sounds now (mute and solo included) and opens the share sheet with it. With
 * `levelMix` on, the mix is rendered once to measure it and again at the level `levelGain` gives.
 */
export async function shareMix(full: Song, storage: Storage, settings: Pick<Settings, 'levelMix'>): Promise<ShareResult> {
  // A reference (the original recording of a cover) is for practice, never part of the mix.
  const song = withoutReference(full);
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
  const gain = settings.levelMix ? levelGain(await engine.measureMix(clips, mix, length, segments)) : 1;
  const path = await engine.export(clips, mix, length, exportFileName(song.title), segments, gain, false);
  await Share.share({ url: fileUrl(path), title: song.title });
  return { ok: true };
}

/**
 * Mixes one section as it sounds now into a clip of at most 29 seconds that fades out at its end
 * (src/core/sectionClip.ts), named "Song (Chorus)", and opens the share sheet with it: shared to
 * dundundun, it becomes an alarm sound. `label` is the section's name as Share mix showed it
 * (`sectionLabels`). Leveled like the whole mix when `levelMix` is on.
 */
export async function shareSection(song: Song, section: Section, label: string, storage: Storage, settings: Pick<Settings, 'levelMix'>): Promise<ShareResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Sharing a mix works in the iPhone and Mac app.' };
  const schedule = scheduleOf(song);
  const segments = sectionClipSegments(schedule, section);
  if (segments.length === 0) return { ok: false, reason: `Nothing plays in ${label} yet. Record a layer there, or move the section.` };
  const clips = schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
  for (const path of new Set(segments.map((s) => clips[s.clip].path))) await storage.ensureDownloaded(path);
  const mix = mixOf(song);
  const length = sectionClipLength(section);
  const gain = settings.levelMix ? levelGain(await engine.measureMix(clips, mix, length, segments)) : 1;
  const path = await engine.export(clips, mix, length, sectionClipName(song.title, label), segments, gain, false);
  await Share.share({ url: fileUrl(path), title: `${song.title} (${label})` });
  return { ok: true };
}

export async function shareTake(song: Song, take: Take, storage: Storage): Promise<void> {
  const path = storage.library.path(song.id, take.file);
  await storage.ensureDownloaded(path);
  await Share.share({ url: fileUrl(path), title: take.name });
}
