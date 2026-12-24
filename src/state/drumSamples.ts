import { SongAudio } from '../../modules/song-audio';
import { soundLabel } from '../core/drumRows';
import { panned, shapeSample, type DrumVoicing } from '../core/drumSamples';
import { sampleRefusal } from '../core/drumTracks';
import type { DrumPlan } from '../core/drums';
import { errorDetail } from '../core/failure';
import { takeName } from '../core/inbox';
import { skippedMessage, splitPicked, type PickedFile } from '../core/pickedAudio';
import { OUTPUT_RATE } from '../core/synth';
import type { DrumSample, DrumSound, Drums } from '../core/types';
import { pickAudioFiles } from './pickAudio';
import { readAudio } from './samples';
import type { Storage } from './storage';

/**
 * The person's own drum sounds on this device: picked from Files and copied into the song, and read back
 * as samples for the drums to be made from (src/core/drumSamples.ts says how each is heard).
 */

/** Each file's samples at `OUTPUT_RATE`, read once a session: a song's samples never change in place. */
const read = new Map<string, Promise<Float32Array[]>>();

function channelsOf(storage: Storage, path: string): Promise<Float32Array[]> {
  let pending = read.get(path);
  if (!pending) {
    pending = storage.ensureDownloaded(path).then(async () => {
      const { samples, channels } = await readAudio(path, OUTPUT_RATE, 0, 0, true);
      if (channels === 1) return [samples];
      return Array.from({ length: channels }, (_, c) => Float32Array.from({ length: samples.length / channels }, (_, i) => samples[i * channels + c]));
    });
    read.set(path, pending);
    pending.catch(() => read.delete(path));
  }
  return pending;
}

/** `sample` as it's to be heard, from the song's folder. Fails naming the sound when it can't be read. */
export async function shapedSample(storage: Storage, songId: string, sample: DrumSample): Promise<Float32Array[]> {
  try {
    return shapeSample(await channelsOf(storage, storage.library.path(songId, sample.file)), OUTPUT_RATE, sample);
  } catch (e) {
    throw new Error(`Couldn't read the sound ${sample.name}. ${errorDetail(e)}`);
  }
}

/** What `renderDrums` needs for `plan`: every sample a row that hits plays. */
export async function drumVoicing(storage: Storage, songId: string, plan: Pick<DrumPlan, 'hits' | 'rows'>): Promise<DrumVoicing> {
  const samples = new Map<DrumSound, Float32Array[]>();
  for (const sound of new Set(plan.hits.map((h) => h.sound))) {
    const sample = plan.rows[sound]?.sample;
    if (sample) samples.set(sound, await shapedSample(storage, songId, sample));
  }
  return { rows: plan.rows, samples };
}

/** A row's own sound as a tap plays it, sat where the row is. */
export async function rowSample(storage: Storage, songId: string, drums: Drums, sound: DrumSound): Promise<readonly Float32Array[]> {
  const row = drums.rows?.[sound];
  if (!row?.sample) throw new Error(`${soundLabel(drums, sound)} has no sound.`);
  return panned(await shapedSample(storage, songId, row.sample), row.pan ?? 0);
}

export interface PickedSounds {
  added: DrumSample[];
  /** Why each file left out was, as sentences. */
  refused: string[];
}

/**
 * Copies audio files (from the picker, or dropped on the track) into the song. A file that isn't audio, or is
 * too long to be a drum sound, is named in `refused` and not copied. With `one`, only the first usable one is taken.
 */
export async function importDrumSounds(storage: Storage, songId: string, files: PickedFile[], now: Date, one = false): Promise<PickedSounds> {
  const engine = SongAudio;
  if (!engine) throw new Error('Adding your own sounds works in the iPhone and Mac app.');
  const { usable, skipped } = splitPicked(files);
  const unread = skippedMessage(skipped);
  const out: PickedSounds = { added: [], refused: unread ? [unread] : [] };
  for (const file of one ? usable.slice(0, 1) : usable) {
    try {
      const duration = await engine.duration(file.path);
      const refusal = sampleRefusal(file.name, duration);
      if (refusal) {
        out.refused.push(refusal);
        continue;
      }
      const copied = await storage.library.importSample(songId, file.path, file.name, now);
      out.added.push({ file: copied, name: takeName(file.name) || 'Your sound', duration: Math.round(duration * 1000) / 1000 });
    } catch (e) {
      out.refused.push(`Couldn't add ${file.name}. ${errorDetail(e)}`);
    }
  }
  if (one && usable.length > 1) out.refused.push('A row plays one sound, so only the first file was used.');
  return out;
}

/** Shows the Files picker and copies what's chosen into the song (`importDrumSounds`). */
export async function pickDrumSounds(storage: Storage, songId: string, now: Date, one = false): Promise<PickedSounds> {
  return importDrumSounds(storage, songId, await pickAudioFiles(), now, one);
}
