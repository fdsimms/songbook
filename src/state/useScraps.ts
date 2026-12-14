import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { failureText, stoppedMessage } from '../core/failure';
import { tooLoud } from '../core/levels';
import { newScrap, scrapTakeName, type Scrap } from '../core/scraps';
import { startGate } from '../core/starting';
import { shouldMonitor } from '../core/timeline';
import type { Take } from '../core/types';
import { useApp } from './AppState';
import { engineLoaded } from './engineLoad';
import type { Storage } from './storage';
import { keepInScraps, NO_ENGINE, NO_MICROPHONE } from './useTransport';
import { NO_SONG_REVERB } from '../core/songReverb';
import { NO_WHOLE_MIX } from '../core/wholeMix';

/**
 * The rummage bin's scraps (src/core/scraps.ts), read again whenever the app comes to the front (the
 * Mac may have added some), and saving or deleting one. Each screen that shows the bin holds its own.
 */
export function useScraps(): {
  scraps: Scrap[];
  /** Scrap files that couldn't be read (still downloading from iCloud, or damaged). */
  unreadable: number;
  loaded: boolean;
  save(scrap: Scrap): Promise<void>;
  remove(scrap: Scrap): Promise<void>;
  reload(): Promise<void>;
} {
  const { storage } = useApp();
  const [scraps, setScraps] = useState<Scrap[]>([]);
  const [unreadable, setUnreadable] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!storage) return;
    try {
      const r = await storage.library.listScraps();
      setScraps(r.scraps);
      setUnreadable(r.unreadable);
      // Recordings found with no scrap saved for them (`listScraps`, `rescueRecordings`): measure each
      // and save it, so it plays and can go into a song like any other.
      if (r.found.length > 0 && SongAudio) {
        const measured: Scrap[] = [];
        for (const f of r.found) {
          try {
            const path = storage.library.scrapPath(f.audio!);
            await storage.ensureDownloaded(path);
            const scrap = { ...f, duration: await SongAudio.duration(path) };
            // One being saved this moment (a recording that just stopped has its file a step before its
            // scrap) is left to that save, which has the words typed for it.
            if (await storage.library.loadScrap(f.id)) continue;
            await storage.library.saveScrap(scrap);
            measured.push(scrap);
          } catch {
            // Left as found; tried again next time.
          }
        }
        if (measured.length > 0) setScraps((cur) => cur.map((s) => measured.find((m) => m.id === s.id) ?? s));
      }
    } catch {
      setScraps([]);
    }
    setLoaded(true);
  }, [storage]);

  useEffect(() => {
    void reload();
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void reload());
    return () => sub.remove();
  }, [reload]);

  const save = useCallback(
    async (scrap: Scrap) => {
      if (!storage) throw new Error('Songs aren’t open yet.');
      // Shown at once; the list is read again after, in case another device changed it meanwhile.
      setScraps((cur) => (cur.some((s) => s.id === scrap.id) ? cur.map((s) => (s.id === scrap.id ? scrap : s)) : [scrap, ...cur]));
      await storage.library.saveScrap(scrap);
    },
    [storage],
  );

  const remove = useCallback(
    async (scrap: Scrap) => {
      if (!storage) return;
      setScraps((cur) => cur.filter((s) => s.id !== scrap.id));
      await storage.library.deleteScrap(scrap);
    },
    [storage],
  );

  return { scraps, unreadable, loaded, save, remove, reload };
}

/**
 * Puts a recorded scrap into a song as a new take, leaving the scrap's own recording in the bin. The
 * engine copies it to a temporary file (`extract`, the whole length), which is then moved into the
 * song like any recording (`importRecording`).
 */
export async function scrapToTake(storage: Storage, scrap: Scrap, songId: string, now: Date): Promise<Take> {
  if (!SongAudio) throw new Error(NO_ENGINE);
  if (!scrap.audio) throw new Error('This scrap has no recording.');
  const from = storage.library.scrapPath(scrap.audio);
  await storage.ensureDownloaded(from);
  const temp = await SongAudio.extract(from, 0, scrap.duration);
  return storage.library.importRecording(songId, temp, scrap.duration, scrapTakeName(scrap), now);
}

type Mode = 'stopped' | 'playing' | 'recording';

/**
 * Recording a scrap and playing one back, on the rummage bin's own screen (no song is open there, so
 * nothing else is using the engine). A recording is moved into the bin and saved as a scrap the moment
 * it stops, with the words and tags typed for it, and leaving the screen mid-recording stops and saves
 * it rather than losing it.
 */
export function useScrapAudio(onRecorded: (scrap: Scrap) => Promise<void>): {
  available: boolean;
  mode: Mode;
  playingId: string | null;
  /** Seconds into what is recording or playing. */
  position: number;
  level: number;
  /** Whether the recording going now has been too loud anywhere (src/core/levels.ts). */
  tooLoud: boolean;
  message: string | null;
  clearMessage(): void;
  /** Starts recording; `details` is asked for when it stops, so words typed meanwhile go with it. */
  record(details: () => { text: string; tags: string[] }): Promise<void>;
  play(scrap: Scrap): Promise<void>;
  stop(): Promise<void>;
} {
  const engine = SongAudio;
  const { storage, settings } = useApp();
  const [mode, setMode] = useState<Mode>('stopped');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [level, setLevel] = useState(0);
  const [loud, setLoud] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const latest = useRef({ storage, settings, onRecorded, mode });
  latest.current = { storage, settings, onRecorded, mode };
  const details = useRef<(() => { text: string; tags: string[] }) | null>(null);
  const until = useRef(0);
  const stopping = useRef(false);
  /** One Record or Play starting at a time, which Stop and leaving the screen call off (src/core/starting.ts). */
  const gate = useRef(startGate()).current;

  const halt = useCallback(async () => {
    if (!engine || stopping.current) return;
    stopping.current = true;
    try {
      const result = await engine.stop();
      const asked = details.current;
      details.current = null;
      setMode('stopped');
      setPlayingId(null);
      setLevel(0);
      setPosition(0);
      deactivateKeepAwake('scrap');
      const st = latest.current.storage;
      if (result && asked && st) {
        const now = new Date();
        const { text, tags } = asked();
        const scrap = newScrap(text, tags, now);
        const file = await st.library.importScrapRecording(scrap.id, result.path);
        await latest.current.onRecorded({ ...scrap, audio: file, duration: result.duration });
      } else if (result && st) {
        // A recording this screen didn't start (two Scraps screens stacked): kept, never dropped.
        await keepInScraps(st, result);
      }
    } catch (e) {
      setMessage(failureText("Couldn't save the recording.", e));
    } finally {
      stopping.current = false;
    }
  }, [engine]);

  /** Stop, as the screen asks for it: a Record or Play still starting is called off first. */
  const stop = useCallback(async () => {
    await gate.cancel();
    await halt();
  }, [gate, halt]);

  const record = useCallback(
    (ask: () => { text: string; tags: string[] }) =>
      gate.begin(async (gone) => {
        if (!engine) return setMessage(NO_ENGINE);
        try {
          if (engine.isRunning()) await halt();
          if (gone()) return;
          if (!(await engine.requestMicrophone())) {
            setMessage(NO_MICROPHONE);
            return;
          }
          if (gone()) return;
          engineLoaded(null);
          await engine.load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
          await engine.setSpeed(1, 0);
          if (gone()) return;
          details.current = ask;
          await engine.record(0, [], shouldMonitor(latest.current.settings.monitor, engine.route().output), [], '');
          // Stopped, or the screen left, while it was starting: the microphone doesn't stay on behind it.
          if (gone()) return void (await halt());
          void activateKeepAwakeAsync('scrap');
          setLoud(false);
          setMode('recording');
        } catch (e) {
          details.current = null;
          setMessage(failureText("Couldn't start recording.", e));
        }
      }),
    [engine, gate, halt],
  );

  const play = useCallback(
    (scrap: Scrap) =>
      gate.begin(async (gone) => {
        const st = latest.current.storage;
        if (!engine) return setMessage(NO_ENGINE);
        if (!scrap.audio || !st) return;
        try {
          if (engine.isRunning()) await halt();
          const path = st.library.scrapPath(scrap.audio);
          await st.ensureDownloaded(path);
          if (gone()) return;
          engineLoaded(null);
          await engine.load([{ trackId: 'scrap', path, start: 0, offset: 0, length: scrap.duration }], [{ trackId: 'scrap', gain: 1, pan: 0 }], NO_SONG_REVERB, NO_WHOLE_MIX);
          await engine.setSpeed(1, 0);
          if (gone()) return;
          until.current = scrap.duration;
          await engine.play(0, [], [{ clip: 0, at: 0, offset: 0, length: scrap.duration }]);
          if (gone()) return void (await halt());
          setPlayingId(scrap.id);
          setMode('playing');
        } catch (e) {
          setMessage(failureText("Couldn't play the recording.", e));
        }
      }),
    [engine, gate, halt],
  );

  // The running time, and stopping when a scrap has played to its end.
  useEffect(() => {
    if (!engine || mode === 'stopped') return;
    const timer = setInterval(() => {
      const p = engine.position();
      setPosition(Math.max(0, p));
      if (mode === 'playing' && p > until.current + 0.2) void halt();
    }, 100);
    return () => clearInterval(timer);
  }, [engine, mode, halt]);

  useEffect(() => {
    if (!engine) return;
    const a = engine.addListener('onLevel', (e) => {
      setLevel(e.level);
      if (tooLoud(e.level)) setLoud(true);
    });
    const b = engine.addListener('onStopped', (e) => {
      // Only the screen that started what stopped collects it (a song screen may be open underneath).
      if (latest.current.mode === 'stopped') return;
      setMessage(stoppedMessage(e.reason, latest.current.mode === 'recording'));
      void halt();
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, [engine, halt]);

  // Leaving the screen stops whatever is going; a recording is saved, not dropped.
  useEffect(
    () => () => {
      if (latest.current.mode !== 'stopped' || gate.starting()) void stop();
    },
    [gate, stop],
  );

  return { available: !!engine, mode, playingId, position, level, tooLoud: loud, message, clearMessage: () => setMessage(null), record, play, stop };
}
