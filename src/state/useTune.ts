import { useEffect, useMemo, useRef } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { errorDetail } from '../core/failure';
import { placeTuned, tuneRefusal, tuneWork } from '../core/tune';
import type { MadeCopy, Song } from '../core/types';
import { beginJob, type RunningJob } from './jobs';
import { statusStore } from './statusStore';
import type { Storage } from './storage';
import { writeTuned } from './tune';
import type { Change } from './useSong';

/**
 * Keeps each track's pitch correction up to date (src/core/tune.ts decides what it does): a short
 * while after its settings or its clips last changed, every take the track plays is tuned in the
 * background, found where the same take was tuned the same way before (on this device or the other),
 * or tuned here and written by the engine, then listed on the track (`placeTuned`), which plays it in
 * the take's place. Not while recording, as with drums (useDrums.ts): while the song plays, the
 * transport swaps the new copy in (`followEdits`), so a note changed while it loops is heard on its next pass.
 *
 * Tuning never becomes an undo step: undoing a setting brings back the old setting, and this puts the
 * matching copy back (its file is kept until the song is next opened, `Library.cleanTuned`).
 */

/** How long after the last change to wait, so a slider moved a few times tunes once. */
const SETTLE_MS = 700;

/** `done` is how far along it is, 0 to 1, once the work says. */
export type TuneStatus = { making: true; done?: number } | { making: false; failed: string };

const status = statusStore<TuneStatus>();

/** Whether a track's takes are being tuned, or why one couldn't be; null when they're up to date. */
export function useTuneStatus(trackId: string): TuneStatus | null {
  return status.use(trackId);
}

/** Reports each whole percent to the job list and to the track's row, not every step the work takes. */
function onProgress(trackId: string, job: RunningJob): (done: number) => void {
  let shown = -1;
  return (done) => {
    job.progress(done);
    const percent = Math.round(done * 100);
    if (percent === shown) return;
    shown = percent;
    status.set(trackId, { making: true, done });
  };
}

export function useTune(song: Song | null, change: Change, storage: Storage | null, busy: boolean): void {
  const latest = useRef(song);
  latest.current = song;
  // Tuned files known to be there this session, so a placed copy isn't checked again and again.
  const present = useRef(new Set<string>());
  const cleaned = useRef<string | null>(null);

  // The tuning there is to do, as one string, so the effect below runs again only when it changes.
  const work = useMemo(
    () =>
      (song?.tracks ?? [])
        .flatMap((t) =>
          tuneWork(song!, t).flatMap(({ take, key }) => {
            const placed = t.tuned?.[take.id]?.key === key;
            return placed && present.current.has(key) ? [] : [`${t.id}:${take.id}:${key}:${placed ? 'check' : 'make'}`];
          }),
        )
        .join(','),
    [song],
  );
  const songId = song?.id ?? null;

  useEffect(() => {
    const engine = SongAudio;
    if (!songId || !storage || !engine || busy) return;
    let stopped = false;
    const timer = setTimeout(async () => {
      // Copies tuned with settings since changed are cleared out once, when the song opens.
      const opened = latest.current;
      if (cleaned.current !== songId && opened) {
        cleaned.current = songId;
        await storage.library.cleanTuned(opened).catch(() => undefined);
      }
      for (const item of work ? work.split(',') : []) {
        const [trackId, takeId, key] = item.split(':');
        if (stopped) return;
        const now = latest.current;
        const track = now?.tracks.find((t) => t.id === trackId);
        const wanted = now && track ? tuneWork(now, track).find((w) => w.take.id === takeId && w.key === key) : undefined;
        if (!now || !track?.tune || !wanted) continue;
        // Shown on the jobs list while it's made (src/state/jobs.ts); nothing is left there when it works.
        let job: RunningJob | null = null;
        try {
          let file = await storage.library.findTuned(now.id, key, wanted.reads);
          if (!file) {
            const refusal = tuneRefusal(wanted.take, track);
            if (refusal) {
              status.set(trackId, { making: false, failed: refusal });
              continue;
            }
            status.set(trackId, { making: true });
            job = beginJob({ kind: 'tuneTrack', songId: now.id, songTitle: now.title, takeId: null, target: track.name, tab: 'layers', stoppable: false });
            // Reading and decoding the file reports nothing, so start at 0% instead of showing a bar with no fill.
            job.progress(0);
            const temp = await writeTuned(storage.library.path(now.id, wanted.file), wanted.reads, wanted.take.duration, track.tune, storage, { onProgress: onProgress(trackId, job), cancelled: () => stopped }, track.tune.notes?.[takeId]);
            file = await storage.library.importTuned(now.id, temp, key, wanted.reads);
          }
          present.current.add(key);
          const made: MadeCopy = { key, file, ...(wanted.reads ? { parts: wanted.reads.map(({ from, to }) => ({ from, to })) } : {}) };
          change(
            (s) => {
              // Only if the track still wants this copy: its settings or clips may have changed meanwhile.
              const t = s.tracks.find((x) => x.id === trackId);
              if (!t || !tuneWork(s, t).some((w) => w.take.id === takeId && w.key === key)) return s;
              if (t.tuned?.[takeId]?.key === key && t.tuned[takeId].file === made.file) return s;
              return placeTuned(s, trackId, takeId, made, new Date());
            },
            { now: true, history: false },
          );
          job?.finish();
          status.set(trackId, null);
        } catch (e) {
          if (stopped) return job?.cancel();
          job?.fail(errorDetail(e));
          status.set(trackId, { making: false, failed: errorDetail(e) });
        }
      }
    }, SETTLE_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
      // Started again with what's changed, or not at all once tuning's off: nothing is being made now.
      status.clear();
    };
  }, [work, songId, storage, busy, change]);

  // Nothing is being made once the song is closed.
  useEffect(() => () => status.clear(), []);
}
