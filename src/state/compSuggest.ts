import { SongAudio } from '../../modules/song-audio';
import { lanesOf } from '../core/comp';
import { barOneOf } from '../core/grid';
import { NOTHING_TO_COMP, suggestComp, type LaneReading, type SuggestedPhrase } from '../core/compSuggest';
import { errorDetail, failureText } from '../core/failure';
import { tuneOf } from '../core/tune';
import type { Song, Track } from '../core/types';
import { beginJob } from './jobs';
import { readPitch } from './notePitch';
import { PEAK_BUCKET, readPeaks } from './peaks';
import type { Storage } from './storage';

/**
 * Suggest a comp on a track (src/core/compSuggest.ts decides what): each recording's pitch is followed
 * once a session (notePitch.ts), as for tuning, and its loudness read as for its waveform. Run as a job,
 * so it can be stopped and shows on Activity; what's running is kept here by track, so the track's
 * panel shows it again when it's opened.
 */

const running = new Map<string, string>();

/** The job suggesting a comp on this track, if one is running. */
export function suggestingOn(songId: string, trackId: string): string | null {
  return running.get(`${songId}\n${trackId}`) ?? null;
}

export type SuggestResult = { ok: true; phrases: SuggestedPhrase[] } | { ok: false; reason: string } | { cancelled: true };

export async function suggestCompOn(song: Song, track: Track, storage: Storage): Promise<SuggestResult> {
  const key = `${song.id}\n${track.id}`;
  const job = beginJob({ kind: 'suggestComp', songId: song.id, songTitle: song.title, takeId: null, target: track.name, tab: 'layers', stoppable: true });
  running.set(key, job.id);
  try {
    const lanes = lanesOf(song, track);
    const readings: LaneReading[] = [];
    for (let i = 0; i < lanes.length; i++) {
      if (job.stopped()) {
        job.cancel();
        return { cancelled: true };
      }
      const lane = lanes[i];
      const take = song.takes.find((t) => t.id === lane.takeId);
      if (!take) continue;
      const path = storage.library.path(song.id, take.file);
      const ensure = (p: string) => storage.ensureDownloaded(p);
      const pitch = await readPitch(path, take.duration, ensure, (done) => job.progress((i + done) / lanes.length));
      // The web preview has no engine to read loudness with: there, nothing is left out for it.
      const peaks = SongAudio ? await readPeaks(path, ensure, PEAK_BUCKET) : null;
      readings.push({ laneKey: lane.key, pitch, peaks, peakBucket: PEAK_BUCKET });
    }
    if (job.stopped()) {
      job.cancel();
      return { cancelled: true };
    }
    const tune = tuneOf(track, song.key);
    const phrases = suggestComp(lanes, readings, { tonic: tune.tonic, scale: tune.scale, bpm: song.bpm, barOne: barOneOf(song) });
    if (phrases.length === 0) {
      job.fail(NOTHING_TO_COMP);
      return { ok: false, reason: NOTHING_TO_COMP };
    }
    job.finish();
    return { ok: true, phrases };
  } catch (e) {
    // Activity shows the reason under "Couldn't suggest a comp"; the panel says both.
    job.fail(errorDetail(e));
    return { ok: false, reason: failureText("Couldn't suggest a comp.", e) };
  } finally {
    running.delete(key);
  }
}
