import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { errorDetail } from '../core/failure';
import { clearNotes, notePlan, notesPlaced, noteTakeId, placeNotes, renderNotes, type NotePlan } from '../core/noteSound';
import { OUTPUT_RATE } from '../core/synth';
import type { Song } from '../core/types';
import { nativeBeat } from '../core/songBeat';
import { instrumentInstalled, renderInstrument } from './instrumentSound';
import { writeAudio } from './samples';
import type { Storage } from './storage';
import { beginJob, type RunningJob } from './jobs';
import { statusStore } from './statusStore';
import type { Change } from './useSong';

/**
 * Keeps each note track's sound up to date with its notes and voice, or the instrument from another app they
 * play on, which a device without it leaves as it last sounded (instrumentSound.ts; src/core/noteSound.ts decides what
 * it plays), as useDrums.ts does for beats: a short while after the notes or the voice last changed, the
 * sound is made again in the background (found where the same notes were made before, on this device or
 * the other, or rendered here and written by the engine) and put on the track. Not while a recording runs.
 * While the song plays the transport swaps the new clip in (`swapMadeTakes`). Making the sound never becomes
 * an undo step: undoing an edit brings back the old notes, and this puts the matching sound back (its
 * file is kept until the song is next opened, `Library.cleanMadeTakes`).
 */

/** How long after the last change to wait, so a run of edits makes the sound once. */
const SETTLE_MS = 700;

/** `done` is how far along it is, 0 to 1, once the work says. */
export type NotesStatus = { making: true; done?: number } | { making: false; failed: string };

const status = statusStore<NotesStatus>();
const setStatus = status.set;

/** Whether a note track's sound is being made, or why it couldn't be; null when it's up to date. */
export function useNotesStatus(trackId: string): NotesStatus | null {
  return status.use(trackId);
}

/** Why a note track can't be heard here, or null when it can. */
export function notesUnavailable(): string | null {
  return SongAudio ? null : 'Notes are heard in the iPhone and Mac app.';
}

const breather = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** `plan` on its synth voice as a temporary file, letting the screen draw between pieces. Null when `stopped` says so first. */
async function writeVoice(plan: NotePlan, stopped: () => boolean, progress: (done: number) => void): Promise<string | null> {
  const render = renderNotes(plan.notes, plan.voice, plan.seconds, OUTPUT_RATE);
  let step = render.next();
  while (!step.done) {
    if (stopped()) return null;
    progress(step.value);
    await breather();
    step = render.next();
  }
  return writeAudio(step.value, OUTPUT_RATE);
}

/** Makes the sound of `plan` and moves the file into the song's `drums/` folder. Null when `stopped` says so first. */
async function makeNotesFile(storage: Storage, songId: string, plan: NotePlan, stopped: () => boolean, progress: (done: number) => void): Promise<string | null> {
  if (!SongAudio) return null;
  const temp = plan.instrument ? await renderInstrument(songId, storage, { ...plan, instrument: plan.instrument }, stopped, progress) : await writeVoice(plan, stopped, progress);
  if (!temp) return null;
  // Stopped while it was written (a recording started): the sound is made again once it ends.
  if (stopped()) {
    void storage.files.remove(temp).catch(() => undefined);
    return null;
  }
  return storage.library.importMadeTake(songId, temp, plan.key);
}

export function useNoteSound(song: Song | null, change: Change, storage: Storage | null, busy: boolean): void {
  const latest = useRef(song);
  latest.current = song;
  // Files known to be there this session, so a placed track isn't checked again and again.
  const present = useRef(new Set<string>());
  // Whether a track is waiting for an instrument this device hasn't got: looked for again when the app comes
  // back to the front, since that's how one just installed is found.
  const waiting = useRef(false);
  const [looks, setLooks] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && waiting.current) setLooks((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  // What each note track should play, and whether it does, as one string, so the effect below runs again
  // only when the work changes. Worked out again only when the song changes, not on every redraw of the playhead.
  const work = useMemo(
    () =>
      (song?.tracks ?? [])
        .flatMap((t) => {
          if (!song || !t.notes) return [];
          const plan = notePlan(t, nativeBeat(song));
          // Notes that can't be heard now (none, or too long) are taken off rather than left playing out of date.
          if (!plan) return t.clips.length > 0 ? [`${t.id}::clear`] : [];
          const placed = notesPlaced(song, t, plan);
          return placed && present.current.has(plan.key) ? [] : [`${t.id}:${plan.key}:${placed ? 'check' : 'make'}`];
        })
        .join(','),
    [song],
  );
  const songId = song?.id ?? null;

  useEffect(() => {
    const engine = SongAudio;
    if (!songId || !storage || !engine || busy) return;
    let stopped = false;
    const timer = setTimeout(async () => {
      waiting.current = false;
      for (const item of work ? work.split(',') : []) {
        const [trackId, key, what] = item.split(':');
        if (stopped) return;
        if (what === 'clear') {
          change(
            (s) => {
              const t = s.tracks.find((x) => x.id === trackId);
              return t && !notePlan(t, nativeBeat(s)) ? clearNotes(s, trackId, new Date()) : s;
            },
            { now: true, history: false },
          );
          continue;
        }
        const now = latest.current;
        const track = now?.tracks.find((t) => t.id === trackId);
        const plan = now && track ? notePlan(track, nativeBeat(now)) : null;
        if (!now || !plan || plan.key !== key) continue;
        let job: RunningJob | null = null;
        try {
          let file = await storage.library.findMadeTake(now.id, plan.key);
          if (!file && plan.instrument && !(await instrumentInstalled(plan.instrument))) {
            // The track's Sound says so (src/core/instruments.ts `instrumentNotice`), and what it last sounded like is left on it.
            waiting.current = true;
            setStatus(trackId, null);
            continue;
          }
          if (stopped) return;
          if (!file) {
            setStatus(trackId, { making: true });
            // Only each whole percent is passed on to the track's row.
            let shown = -1;
            job = beginJob({ kind: 'notes', songId: now.id, songTitle: now.title, takeId: null, target: track?.name ?? '', tab: 'layers', stoppable: false });
            file = await makeNotesFile(storage, now.id, plan, () => stopped, (done) => {
              job?.progress(done);
              const percent = Math.round(done * 100);
              if (percent === shown) return;
              shown = percent;
              setStatus(trackId, { making: true, done });
            });
          }
          if (!file) {
            job?.cancel();
            return setStatus(trackId, null);
          }
          present.current.add(plan.key);
          const made = file;
          change(
            (s) => {
              // Only if the notes still make this sound: they may have changed while it was made.
              const t = s.tracks.find((x) => x.id === trackId);
              const p = t ? notePlan(t, nativeBeat(s)) : null;
              if (!t || !p || p.key !== plan.key) return s;
              if (notesPlaced(s, t, p) && s.takes.find((x) => x.id === noteTakeId(p.key))?.file === made) return s;
              return placeNotes(s, trackId, p, made, new Date());
            },
            { now: true, history: false },
          );
          job?.finish();
          setStatus(trackId, null);
        } catch (e) {
          job?.fail(errorDetail(e));
          setStatus(trackId, { making: false, failed: errorDetail(e) });
        }
      }
    }, SETTLE_MS);

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [work, songId, storage, busy, change, looks]);

  // Nothing is being made once the song is closed.
  useEffect(() => () => status.clear(), []);
}
