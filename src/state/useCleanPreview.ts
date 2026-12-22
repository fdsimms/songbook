import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { passPosition, previewSegments, previewSilentText, type Stretch } from '../core/cleanPreview';
import { AS_RECORDED } from '../core/speed';
import type { CleanSettings } from '../core/types';
import { letGoOfEngine, onEngineTaken, ownsEngine } from './engineOwner';
import { cleanedPreview, readPreview } from './clean';
import { playsOnAfter } from './output';
import { startOne } from './playback';
import type { Storage } from './storage';
import { writeAudio } from './samples';
import type { TakeAudio } from './synth';

/**
 * Hearing Clean up before it's made (src/core/cleanPreview.ts says which seconds): the excerpt is read
 * once, cleaned with the settings as they are, and the two copies are played as one recording on the
 * engine, round and round with no gap (src/core/cleanPreview.ts `previewSegments`), so Before and After can be switched while it plays. Changing a setting while it
 * plays makes the After again and carries on from the same moment. It plays like a one-off recording
 * (src/state/playback.ts `startOne`), so it stops when the song or anything else takes the engine.
 */

/** How long after the last change to wait before the After is made again, so a few chips tapped in a row clean once. */
const SETTLE_MS = 400;

export type Hearing = 'before' | 'after';

interface Excerpt {
  seconds: number;
  before: string;
  audio: TakeAudio;
}

const excerptKey = (path: string, within: readonly Stretch[] | null) => `${path}:${JSON.stringify(within)}`;
const keyOf = (excerpt: string, s: CleanSettings) => `${excerpt}:${s.hiss}:${s.hum ?? 0}`;

export function useCleanPreview(path: string | null, within: readonly Stretch[] | null, name: string, db: number | undefined, settings: CleanSettings, storage: Storage | null): {
  available: boolean;
  /** Which copy is playing, null when nothing is. */
  hearing: Hearing | null;
  /** True from tapping Hear it until it plays. */
  preparing: boolean;
  message: string | null;
  start(which: Hearing): Promise<void>;
  pick(which: Hearing): Promise<void>;
  stop(): Promise<void>;
} {
  const engine = SongAudio;
  const [hearing, setHearing] = useState<Hearing | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const owner = useRef({}).current;
  const excerpts = useRef(new Map<string, Promise<Excerpt | null>>());
  const afters = useRef(new Map<string, Promise<string>>());
  /** Counts Play and Stop, so what finishes after a later one is dropped. */
  const run = useRef(0);
  /** How long the excerpt playing is. */
  const seconds = useRef(0);
  const latest = useRef({ path, within, settings, storage, hearing, name, db });
  latest.current = { path, within, settings, storage, hearing, name, db };

  const excerptOf = useCallback((p: string, w: readonly Stretch[] | null, st: Storage): Promise<Excerpt | null> => {
    const key = excerptKey(p, w);
    let made = excerpts.current.get(key);
    if (!made) {
      made = (async () => {
        await st.ensureDownloaded(p);
        const read = await readPreview(p, w, st);
        if (!read) return null;
        return { seconds: read.channels[0].length / read.rate, before: await writeAudio(read.channels, read.rate), audio: read };
      })();
      excerpts.current.set(key, made);
      made.catch(() => excerpts.current.delete(key));
    }
    return made;
  }, []);

  const afterOf = useCallback(
    (p: string, w: readonly Stretch[] | null, s: CleanSettings, x: Excerpt, st: Storage): Promise<string> => {
      const key = keyOf(excerptKey(p, w), s);
      let made = afters.current.get(key);
      if (!made) {
        made = (async () => {
          const after = await cleanedPreview(p, x.audio, s, st);
          return writeAudio(after.channels, after.rate);
        })();
        afters.current.set(key, made);
        made.catch(() => afters.current.delete(key));
      }
      return made;
    },
    [],
  );

  const stop = useCallback(async () => {
    run.current++;
    seconds.current = 0;
    setHearing(null);
    setPreparing(false);
    if (engine && ownsEngine(owner)) await engine.stop().catch(() => undefined);
  }, [engine, owner]);

  /** Plays `which` from `from` seconds in, with what the settings are now. */
  const play = useCallback(
    async (which: Hearing, from: number) => {
      const { path: p, within: w, settings: s, storage: st, name: n, db } = latest.current;
      if (!engine || !p || !st) return;
      const mine = ++run.current;
      setMessage(null);
      setPreparing(true);
      try {
        const x = await excerptOf(p, w, st);
        if (mine !== run.current) return;
        if (!x) {
          setMessage(previewSilentText(n));
          setPreparing(false);
          return;
        }
        seconds.current = x.seconds;
        const file = which === 'before' ? x.before : await afterOf(p, w, s, x, st);
        if (mine !== run.current) return;
        await startOne(engine, owner, { song: null, storage: st, practice: AS_RECORDED }, { id: 'clean-preview', name: n, duration: x.seconds, file, path: file, label: n, db }, from, previewSegments(x.seconds));
        // Not when something else has started since (src/state/engineOwner.ts): that may be a recording.
        if (mine !== run.current) return void (ownsEngine(owner) && (await engine.stop().catch(() => undefined)));
        setHearing(which);
      } catch (e) {
        if (mine !== run.current) return;
        setHearing(null);
        setMessage(failureText("Couldn't play the preview.", e));
      } finally {
        if (mine === run.current) {
          setPreparing(false);
              }
      }
    },
    [engine, owner, excerptOf, afterOf],
  );

  const start = useCallback((which: Hearing) => play(which, 0), [play]);
  const pick = useCallback((which: Hearing) => play(which, engine ? passPosition(engine.position(), seconds.current) : 0), [engine, play]);

  // The engine stopped by itself (a call, headphones unplugged). A speaker that was picked or plugged
  // in plays it on from where it stopped (src/core/output.ts).
  useEffect(() => {
    if (!engine || !hearing) return;
    const stopped = engine.addListener('onStopped', (e) => {
      if (playsOnAfter(e)) {
        void play(hearing, passPosition(engine.position(), seconds.current));
        return;
      }
      run.current++;
      setHearing(null);
    });
    return () => stopped.remove();
  }, [engine, hearing, play]);

  // A change to the settings while it plays: the After is made again, from where it was.
  const settingsKey = keyOf(excerptKey(path ?? '', within), settings);
  const first = useRef(settingsKey);
  useEffect(() => {
    if (first.current === settingsKey) return;
    first.current = settingsKey;
    if (!latest.current.hearing || !engine) return;
    const timer = setTimeout(() => {
      const now = latest.current.hearing;
      if (now) void play(now, passPosition(engine.position(), seconds.current));
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settingsKey, engine, play]);

  // Another part of the app took the engine (the song played, something was recorded).
  useEffect(
    () =>
      onEngineTaken(owner, () => {
        run.current++;
        setHearing(null);
        setPreparing(false);
      }),
    [owner],
  );

  // Closing the panel stops it.
  useEffect(
    () => () => {
      run.current++;
      if (engine && ownsEngine(owner)) void engine.stop().catch(() => undefined);
      letGoOfEngine(owner);
    },
    [engine, owner],
  );

  return { available: !!engine, hearing, preparing, message, start, pick, stop };
}
