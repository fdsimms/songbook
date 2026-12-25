import { useEffect, useMemo, useRef } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { cleanRefusal, cleanWork, placeCleaned } from '../core/clean';
import { errorDetail } from '../core/failure';
import type { MadeCopy, Song } from '../core/types';
import { writeCleaned } from './clean';
import { beginJob, type RunningJob } from './jobs';
import { statusStore } from './statusStore';
import type { Storage } from './storage';
import type { Change } from './useSong';

/**
 * Keeps each track's Clean up up to date (src/core/clean.ts decides what it does), the way useTune
 * keeps pitch correction: a short while after its settings or its clips last changed, every take the
 * track plays is cleaned in the background, found where the same take was cleaned the same way before
 * (on this device or the other), or cleaned here and written by the engine, then listed on the track
 * (`placeCleaned`). Pitch correction then tunes that copy. Not while the transport runs.
 *
 * Cleaning never becomes an undo step: undoing a setting brings back the old setting, and this puts the
 * matching copy back (its file is kept until the song is next opened, `Library.clearOldCleaned`).
 */

/** How long after the last change to wait, so a few chips tapped in a row clean once. */
const SETTLE_MS = 700;

/** `done` is how far along it is, 0 to 1, once the work says. */
export type CleanStatus = { making: true; done?: number } | { making: false; failed: string };

const status = statusStore<CleanStatus>();

/** Whether a track's takes are being cleaned, or why one couldn't be; null when they're up to date. */
export function useCleanStatus(trackId: string): CleanStatus | null {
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

export function useClean(song: Song | null, change: Change, storage: Storage | null, busy: boolean): void {
  const latest = useRef(song);
  latest.current = song;
  // Cleaned files known to be there this session, so a placed copy isn't checked again and again.
  const present = useRef(new Set<string>());
  const cleared = useRef<string | null>(null);

  // The cleaning there is to do, as one string, so the effect below runs again only when it changes.
  const work = useMemo(
    () =>
      (song?.tracks ?? [])
        .flatMap((t) =>
          cleanWork(song!, t).flatMap(({ take, key }) => {
            const placed = t.cleaned?.[take.id]?.key === key;
            return placed && present.current.has(key) ? [] : [`${t.id}:${take.id}:${key}:${placed ? 'check' : 'make'}`];
          }),
        )
        .join(','),
    [song],
  );
  const songId = song?.id ?? null;

  useEffect(() => {
    if (!songId || !storage || !SongAudio || busy) return;
    let stopped = false;
    const timer = setTimeout(async () => {
      // Copies cleaned with settings since changed are cleared out once, when the song opens.
      const opened = latest.current;
      if (cleared.current !== songId && opened) {
        cleared.current = songId;
        await storage.library.clearOldCleaned(opened).catch(() => undefined);
        // And rooms long deleted (src/core/realRoom.ts).
        await storage.library.clearOldRooms(opened, new Date()).catch(() => undefined);
        // And the sounds of stretches long undone (src/core/stretch.ts).
        await storage.library.clearOldStretched(opened, new Date()).catch(() => undefined);
      }
      for (const item of work ? work.split(',') : []) {
        const [trackId, takeId, key] = item.split(':');
        if (stopped) return;
        const now = latest.current;
        const track = now?.tracks.find((t) => t.id === trackId);
        const wanted = now && track ? cleanWork(now, track).find((w) => w.take.id === takeId && w.key === key) : undefined;
        if (!now || !track?.clean || !wanted) continue;
        // Shown on the jobs list while it's made (src/state/jobs.ts); nothing is left there when it works.
        let job: RunningJob | null = null;
        try {
          let file = await storage.library.findCleaned(now.id, key, wanted.parts);
          if (!file) {
            const refusal = cleanRefusal(wanted.take, track);
            if (refusal) {
              status.set(trackId, { making: false, failed: refusal });
              continue;
            }
            status.set(trackId, { making: true });
            job = beginJob({ kind: 'cleanTrack', songId: now.id, songTitle: now.title, takeId: null, target: track.name, tab: 'layers', stoppable: false });
            const temp = await writeCleaned(storage.library.path(now.id, wanted.take.file), wanted.parts, track.clean, storage, { onProgress: onProgress(trackId, job), cancelled: () => stopped });
            file = await storage.library.importCleaned(now.id, temp, key, wanted.parts);
          }
          present.current.add(key);
          const made: MadeCopy = { key, file, ...(wanted.parts ? { parts: wanted.parts } : {}) };
          change(
            (s) => {
              // Only if the track still wants this copy: its settings or clips may have changed meanwhile.
              const t = s.tracks.find((x) => x.id === trackId);
              if (!t || !cleanWork(s, t).some((w) => w.take.id === takeId && w.key === key)) return s;
              if (t.cleaned?.[takeId]?.key === key && t.cleaned[takeId].file === made.file) return s;
              return placeCleaned(s, trackId, takeId, made, new Date());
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
      // Started again with what's changed, or not at all once Clean up's off: nothing is being made now.
      status.clear();
    };
  }, [work, songId, storage, busy, change]);

  // Nothing is being made once the song is closed.
  useEffect(() => () => status.clear(), []);
}
