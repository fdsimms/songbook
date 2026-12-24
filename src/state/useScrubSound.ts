import { useMemo, useRef } from 'react';
import type { SongAudio } from '../../modules/song-audio';
import type { Segment } from '../core/loop';
import { grainDue, grainOf, type LastGrain } from '../core/scrub';
import { engineRuns } from './engineLoad';
import { heldSegments } from './runs';
import type { PlaybackSetup } from './songSound';

type Engine = NonNullable<typeof SongAudio>;

interface Session {
  /** Bumped when a drag ends, so a drag's late answers are for nothing. */
  gen: number;
  started: boolean;
  segments: Segment[] | null;
  last: LastGrain | null;
  busy: boolean;
}

const fresh = (gen: number): Session => ({ gen, started: false, segments: null, last: null, busy: false });

/**
 * Hearing the song under the finger while the playhead is dragged along the ruler during playback
 * (src/core/scrub.ts). `feed(at)` is called as the finger moves: the first call gets the song's segments as the
 * engine holds them, and each later one plays a grain (`engine.scrub`) when one is due. `end()` is called when the
 * finger lifts, where playback goes on from that spot as it did before. `setup` is null while Scrub to hear is
 * off or nothing is loaded. Nothing here is a rating, a write or a reason to leave a screen: a grain that can't be
 * played is skipped, and the drag stays silent.
 */
export function useScrubSound(engine: Engine | null, owner: object, setup: () => PlaybackSetup | null) {
  const session = useRef(fresh(0));
  const latest = useRef(setup);
  latest.current = setup;
  return useMemo(
    () => ({
      feed(at: number) {
        const s = session.current;
        if (!engine) return;
        if (!s.started) {
          s.started = true;
          const gen = s.gen;
          const given = latest.current();
          if (!given) return;
          void heldSegments(engine, owner, given).then(
            (held) => {
              if (session.current.gen === gen) session.current.segments = held;
            },
            () => {},
          );
          return;
        }
        if (!s.segments || s.busy) return;
        const now = Date.now();
        if (!grainDue(s.last, at, now)) return;
        s.last = { at, time: now };
        s.busy = true;
        const gen = s.gen;
        // The engine holds a grain now, not the song: letting go queues the song again (`seekSong`).
        engineRuns(null);
        engine
          .scrub(at, grainOf(s.segments, at))
          .catch(() => {
            if (session.current.gen === gen) session.current.segments = null;
          })
          .finally(() => {
            if (session.current.gen === gen) session.current.busy = false;
          });
      },
      end() {
        session.current = fresh(session.current.gen + 1);
      },
    }),
    [engine, owner],
  );
}
