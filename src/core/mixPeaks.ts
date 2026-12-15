import { LEVEL_BUCKET, type Levels } from './duck';
import { scheduleOf, songLength } from './timeline';
import type { Song } from './types';
import { trackGain } from './volume';

/**
 * The loudness of a song's mix for drawing its waveform: one value per `bucket` seconds from the song's
 * start, 0 to 1. Each clip's `levels` (by the file it plays) are placed where it plays and scaled by its
 * own volume and its track's level (mute and solo included), and the clips sounding together are added as
 * power, so four layers read louder than one without piling up at the top. It is a picture, not the
 * mix: effects, fades and the volume lines aren't in it.
 */
export function mixPeaks(song: Song, levels: Levels, bucket: number = LEVEL_BUCKET): number[] {
  const out = new Array<number>(Math.ceil(songLength(song) / bucket)).fill(0);
  const gains = new Map(song.tracks.map((t) => [t.id, trackGain(t, song.tracks)]));
  for (const clip of scheduleOf(song)) {
    const peaks = levels[clip.file];
    const gain = (gains.get(clip.trackId) ?? 1) * (clip.gain ?? 1);
    if (!peaks || gain <= 0) continue;
    const last = Math.min(out.length, Math.ceil((clip.start + clip.length) / bucket));
    for (let i = Math.max(0, Math.floor(clip.start / bucket)); i < last; i++) {
      const v = peaks[Math.max(0, Math.floor((i * bucket - clip.start + clip.offset) / bucket))];
      if (v) out[i] += (v * gain) ** 2;
    }
  }
  return out.map((power) => Math.min(1, Math.sqrt(power)));
}
