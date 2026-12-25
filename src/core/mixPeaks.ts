import { LEVEL_BUCKET, type Levels } from './duck';
import { latestTake } from './song';
import { recordedSchedule, songLength } from './timeline';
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
  for (const clip of recordedSchedule(song)) {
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

/** The recordings a song's picture is drawn from: every one its mix plays, or its latest take when it has no mix, the same choice its play button makes. Empty with nothing recorded. */
export function pictureFiles(song: Song): string[] {
  const mixed = recordedSchedule(song).map((c) => c.file);
  if (mixed.length > 0) return [...new Set(mixed)];
  const take = latestTake(song);
  return take ? [take.file] : [];
}

/** The picture itself, from the levels of `pictureFiles`. */
export function songPicture(song: Song, levels: Levels): readonly number[] {
  if (recordedSchedule(song).length > 0) return mixPeaks(song, levels);
  return levels[latestTake(song)?.file ?? ''] ?? [];
}

/**
 * A song tile's few bars from a waveform's peaks (SongTile): the loudest value in each of `count` even
 * stretches, scaled so the loudest bar is full height, and never under `floor`, so a quiet stretch still
 * shows as a short bar rather than a gap. Empty when there is nothing to draw (no peaks, or silence).
 */
export function tileBars(peaks: readonly number[], count: number, floor = 0.18): number[] {
  if (count <= 0 || peaks.length === 0) return [];
  const bars = Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * peaks.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / count));
    let loudest = 0;
    for (let j = from; j < to && j < peaks.length; j++) loudest = Math.max(loudest, peaks[j]);
    return loudest;
  });
  const top = Math.max(...bars);
  if (top <= 0) return [];
  return bars.map((v) => Math.max(floor, v / top));
}
