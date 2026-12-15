import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { cleanSamples } from '../core/clean';
import { failureText } from '../core/failure';
import { previewSilentText } from '../core/cleanPreview';
import { AS_RECORDED } from '../core/speed';
import { OUTPUT_RATE } from '../core/synth';
import type { CleanSettings } from '../core/types';
import { letGoOfEngine, onEngineTaken, ownsEngine } from './engineOwner';
import { readPreview } from './clean';
import { startOne } from './playback';
import type { Storage } from './storage';
import { drive, writeAudio } from './synth';

/**
 * Hearing Clean up before it's made (src/core/cleanPreview.ts says which seconds): the excerpt is read
 * once, cleaned with the settings as they are, and the two copies are played as one recording on the
 * engine, repeating, so Before and After can be switched while it plays. Changing a setting while it
 * plays makes the After again and carries on from the same moment. It plays like a one-off recording
 * (src/state/playback.ts `startOne`), so it stops when the song or anything else takes the engine.
 */

/** How long after the last change to wait before the After is made again, so a few chips tapped in a row clean once. */
const SETTLE_MS = 400;

export type Hearing = 'before' | 'after';

interface Excerpt {
  seconds: number;
  before: string;
  quiet: { from: number; to: number }[];
  channels: Float32Array[];
}

const keyOf = (path: string, s: CleanSettings) => `${path}:${s.hiss}:${s.hum ?? 0}`;

export function useCleanPreview(path: string | null, name: string, settings: CleanSettings, storage: Storage | null): {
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
  /** Whether a Play is starting, which the repeat leaves alone. */
  const starting = useRef(false);
  const latest = useRef({ path, settings, storage, hearing, name });
  latest.current = { path, settings, storage, hearing, name };

  const excerptOf = useCallback((p: string, st: Storage): Promise<Excerpt | null> => {
    let made = excerpts.current.get(p);
    if (!made) {
      made = (async () => {
        await st.ensureDownloaded(p);
        const read = await readPreview(p, st);
        if (!read) return null;
        return { seconds: read.channels[0].length / OUTPUT_RATE, before: await writeAudio(read.channels), quiet: read.quiet, channels: read.channels };
      })();
      excerpts.current.set(p, made);
      made.catch(() => excerpts.current.delete(p));
    }
    return made;
  }, []);

  const afterOf = useCallback(
    (p: string, s: CleanSettings, x: Excerpt): Promise<string> => {
      const key = keyOf(p, s);
      let made = afters.current.get(key);
      if (!made) {
        made = (async () => {
          const cleaned = await drive(cleanSamples(x.channels, OUTPUT_RATE, s, x.quiet), { onProgress: () => undefined, cancelled: () => false }, 0, 1);
          return writeAudio(cleaned);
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
    starting.current = false;
    setHearing(null);
    setPreparing(false);
    if (engine && ownsEngine(owner)) await engine.stop().catch(() => undefined);
  }, [engine, owner]);

  /** Plays `which` from `from` seconds in, with what the settings are now. */
  const play = useCallback(
    async (which: Hearing, from: number) => {
      const { path: p, settings: s, storage: st, name: n } = latest.current;
      if (!engine || !p || !st) return;
      const mine = ++run.current;
      setMessage(null);
      setPreparing(true);
      starting.current = true;
      try {
        const x = await excerptOf(p, st);
        if (mine !== run.current) return;
        if (!x) {
          setMessage(previewSilentText(n));
          setPreparing(false);
          return;
        }
        seconds.current = x.seconds;
        const file = which === 'before' ? x.before : await afterOf(p, s, x);
        if (mine !== run.current) return;
        await startOne(engine, owner, { song: null, storage: st, practice: AS_RECORDED }, { id: 'clean-preview', name: n, duration: x.seconds, file, path: file, label: n }, from);
        if (mine !== run.current) return void (await engine.stop().catch(() => undefined));
        setHearing(which);
      } catch (e) {
        if (mine !== run.current) return;
        setHearing(null);
        setMessage(failureText("Couldn't play the preview.", e));
      } finally {
        if (mine === run.current) {
          setPreparing(false);
          starting.current = false;
        }
      }
    },
    [engine, owner, excerptOf, afterOf],
  );

  const start = useCallback((which: Hearing) => play(which, 0), [play]);
  const pick = useCallback((which: Hearing) => play(which, engine ? Math.max(0, engine.position()) : 0), [engine, play]);

  // Plays again from the start at the end, so the two can be compared without tapping Hear it again.
  useEffect(() => {
    if (!engine || !hearing) return;
    const timer = setInterval(() => {
      if (!starting.current && ownsEngine(owner) && seconds.current > 0 && engine.position() >= seconds.current - 0.05) void play(hearing, 0);
    }, 100);
    const stopped = engine.addListener('onStopped', () => {
      run.current++;
      setHearing(null);
    });
    return () => {
      clearInterval(timer);
      stopped.remove();
    };
  }, [engine, hearing, owner, play]);

  // A change to the settings while it plays: the After is made again, from where it was.
  const settingsKey = `${path}:${settings.hiss}:${settings.hum ?? 0}`;
  const first = useRef(settingsKey);
  useEffect(() => {
    if (first.current === settingsKey) return;
    first.current = settingsKey;
    if (!latest.current.hearing || !engine) return;
    const timer = setTimeout(() => {
      const now = latest.current.hearing;
      if (now) void play(now, Math.max(0, engine.position()));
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
