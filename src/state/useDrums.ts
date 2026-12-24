import { addStems } from '../core/drumEffects';
import { throughEffects } from './drumEffects';
import { useEffect, useMemo, useRef } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { clearDrums, drumPlan, drumsPlaced, drumTakeId, placeDrums, renderDrums, type DrumPlan } from '../core/drums';
import { errorDetail } from '../core/failure';
import { OUTPUT_RATE } from '../core/synth';
import type { Song } from '../core/types';
import { instrumentInstalled, renderInstrument, useWaitingInstrument } from './instrumentSound';
import { drumVoicing } from './drumSamples';
import { writeAudio } from './samples';
import type { Storage } from './storage';
import { beginJob, type RunningJob } from './jobs';
import { statusStore } from './statusStore';
import type { Change } from './useSong';

/**
 * Keeps each Drums track's sound up to date with its beats (src/core/drums.ts decides what it plays).
 * A short while after the beats, the tempo or the song's length last changed, the drums are made
 * again in the background: found where the same beats were made before (on this device or the
 * other), or rendered here and written by the engine (`writeAudio`), then put on the track. Not
 * while a recording runs, which shouldn't share the phone with it. While the song plays they are made
 * too: the engine hears a changed clip only when it is loaded, so once the new drums are on the track
 * the transport swaps them in at the next step (`swapMadeTakes`), or plays on from where it is.
 *
 * Making drums never becomes an undo step: undoing a beat brings back the old beat, and this puts
 * the matching drums back (their file is kept until the song is next opened, `Library.cleanMadeTakes`).
 */

/** How long after the last change to wait, so a run of taps on the grid makes the drums once. */
const SETTLE_MS = 700;

/** `done` is how far along it is, 0 to 1, while another app's drums play it. */
export type DrumsStatus = { making: true; done?: number } | { making: false; failed: string };

const status = statusStore<DrumsStatus>();
const setStatus = status.set;

/** Whether a Drums track's sound is being made, or why it couldn't be; null when it's up to date. */
export function useDrumsStatus(trackId: string): DrumsStatus | null {
  return status.use(trackId);
}

/** Why drums can't be made here, or null when they can. */
export function drumsUnavailable(): string | null {
  return SongAudio ? null : 'Drums are made in the iPhone and Mac app.';
}

const breather = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Renders `plan` on Tinpan's kit or the app's drums it's played on, letting the screen draw between pieces, and moves the file into the song's drums.
 * Null when `stopped` says so first. Also how a beatboxed beat is heard before it's kept
 * (src/ui/song/BeatboxPanel.tsx): the file it makes is found again if the beat is then kept, and
 * cleaned up with other unused drums if it isn't.
 */
export async function makeDrumsFile(storage: Storage, songId: string, plan: DrumPlan, stopped: () => boolean, progress?: (done: number) => void): Promise<string | null> {
  if (!SongAudio) return null;
  const temp = plan.instrument ? await renderInstrument(songId, storage, { ...plan, instrument: plan.instrument }, stopped, progress ?? (() => undefined)) : await writeKit(storage, songId, plan, stopped);
  if (!temp) return null;
  // Stopped while it was written (a recording started): the drums are made again once it ends.
  if (stopped()) {
    void storage.files.remove(temp).catch(() => undefined);
    return null;
  }
  return storage.library.importMadeTake(songId, temp, plan.key);
}

/** `plan` on Tinpan's kit as a temporary file. Null when `stopped` says so first. */
async function writeKit(storage: Storage, songId: string, plan: DrumPlan, stopped: () => boolean): Promise<string | null> {
  const voicing = await drumVoicing(storage, songId, plan);
  async function run(render: ReturnType<typeof renderDrums>): Promise<Float32Array[] | null> {
    let step = render.next();
    while (!step.done) {
      if (stopped()) return null;
      await breather();
      step = render.next();
    }
    return step.value;
  }
  // The rows with effects of their own are left out, then rendered one at a time through them and added back.
  const fx = new Set(plan.fx.map((f) => f.sound));
  let out = await run(renderDrums(plan.hits, plan.bass, plan.bassSound, plan.seconds, OUTPUT_RATE, voicing, (s) => !fx.has(s)));
  if (!out) return null;
  const stems: Float32Array[][] = [];
  for (const { sound, mix } of plan.fx) {
    const dry = await run(renderDrums(plan.hits, [], plan.bassSound, plan.seconds, OUTPUT_RATE, voicing, (s) => s === sound));
    if (!dry || stopped()) return null;
    stems.push(await throughEffects(storage, plan.song, dry, mix, plan.seconds));
  }
  if (stems.length > 0) out = addStems(out, stems);
  return writeAudio(out, OUTPUT_RATE);
}

export function useDrums(song: Song | null, change: Change, storage: Storage | null, busy: boolean): void {
  const latest = useRef(song);
  latest.current = song;
  // Drums files known to be there this session, so a placed track isn't checked again and again.
  const present = useRef(new Set<string>());
  const cleaned = useRef<string | null>(null);
  const { looks, waitFor } = useWaitingInstrument();

  // What each Drums track should play, and whether it does: the work there is, as one string, so the
  // effect below runs again only when it changes.
  // Worked out again only when the song changes, not on every redraw of the playhead.
  const work = useMemo(
    () =>
      (song?.tracks ?? [])
        .flatMap((t) => {
          if (!song || !t.drums) return [];
          const plan = drumPlan(song, t);
          // Drums that can't be made now (no tempo) are taken off rather than left playing out of date.
          if (!plan) return t.clips.length > 0 ? [`${t.id}::clear`] : [];
          const placed = drumsPlaced(song, t, plan);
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
      // Drums made from beats since changed are cleared out once, when the song opens.
      const opened = latest.current;
      if (cleaned.current !== songId && opened) {
        cleaned.current = songId;
        await storage.library.cleanMadeTakes(opened).catch(() => undefined);
      }
      waitFor(false);
      for (const item of work ? work.split(',') : []) {
        const [trackId, key, what] = item.split(':');
        if (stopped) return;
        if (what === 'clear') {
          change((s) => {
            const t = s.tracks.find((x) => x.id === trackId);
            return t && !drumPlan(s, t) ? clearDrums(s, trackId, new Date()) : s;
          }, { now: true, history: false });
          continue;
        }
        const now = latest.current;
        const track = now?.tracks.find((t) => t.id === trackId);
        const plan = now && track ? drumPlan(now, track) : null;
        if (!now || !plan || plan.key !== key) continue;
        let job: RunningJob | null = null;
        try {
          let file = await storage.library.findMadeTake(now.id, plan.key);
          if (!file && plan.instrument && !(await instrumentInstalled(plan.instrument))) {
            // The track's Sound says so (src/core/instruments.ts `instrumentNotice`), and what it last sounded like is left on it.
            waitFor(true);
            setStatus(trackId, null);
            continue;
          }
          if (stopped) return;
          if (!file) {
            setStatus(trackId, { making: true });
            // Only each whole percent is passed on to the card.
            let shown = -1;
            job = beginJob({ kind: 'drums', songId: now.id, songTitle: now.title, takeId: null, target: track?.name ?? '', tab: 'layers', stoppable: false });
            file = await makeDrumsFile(storage, now.id, plan, () => stopped, (done) => {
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
              // Only if the beats still make these drums: they may have changed while they were made.
              const t = s.tracks.find((x) => x.id === trackId);
              const p = t ? drumPlan(s, t) : null;
              if (!t || !p || p.key !== plan.key) return s;
              if (drumsPlaced(s, t, p) && s.takes.find((x) => x.id === drumTakeId(p.key))?.file === made) return s;
              return placeDrums(s, trackId, p, made, new Date());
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
  }, [work, songId, storage, busy, change, looks, waitFor]);

  // Nothing is being made once the song is closed.
  useEffect(() => () => status.clear(), []);
}
