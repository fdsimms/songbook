import { EXPORT_RATE, SongAudio } from '../../modules/song-audio';
import { OUTPUT_RATE } from '../core/synth';
import type { RowSong } from '../core/drumEffects';
import { kWeightingList } from '../core/loudness';
import { PLAIN_MASTER } from '../core/mixdown';
import { NO_SONG_REVERB } from '../core/songReverb';
import type { MixEntry } from '../core/timeline';
import { nativeWholeMix } from '../core/wholeMix';
import { lateForRender } from './plugins';
import { readAudio, writeAudio } from './samples';
import type { Storage } from './storage';
import { newId } from '../core/id';

/**
 * One row of drums played through its effects (src/core/drumEffects.ts): the row alone is written to a
 * temporary file, rendered offline by the engine as Share mix renders a track, and read back. Playback
 * is never touched: what comes back is added into the drums' one file, or played as a tap on the row.
 */
export async function throughEffects(storage: Storage, song: RowSong, channels: readonly Float32Array[], mix: MixEntry, seconds: number): Promise<Float32Array[]> {
  const engine = SongAudio!;
  const dry = await writeAudio(channels, OUTPUT_RATE);
  let wet: string | null = null;
  try {
    const clips = [{ trackId: mix.trackId, file: dry, path: dry, start: 0, offset: 0, length: channels[0].length / OUTPUT_RATE }];
    const segments = [{ clip: 0, at: 0, offset: 0, length: channels[0].length / OUTPUT_RATE }];
    const whole = nativeWholeMix(song, 'none');
    // Saturation gives its sound back a moment late, which is taken off as Share mix takes it off.
    const late = await lateForRender([mix], whole, segments, clips, { length: seconds, from: 0, kWeights: kWeightingList(EXPORT_RATE), truePeak: [] as number[] });
    const { path } = await engine.export(clips, [mix], late.segments, PLAIN_MASTER, NO_SONG_REVERB, whole, { ...late.render, name: `row-${newId(new Date())}`, format: 'wav' });
    wet = path;
    const read = await readAudio(path, OUTPUT_RATE, 0, 0, true);
    return Array.from({ length: read.channels }, (_, c) => read.channels === 1 ? read.samples : read.samples.filter((_v, i) => i % read.channels === c));
  } finally {
    for (const file of [dry, wet]) if (file) void storage.files.remove(file).catch(() => undefined);
  }
}
