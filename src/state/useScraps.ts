import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { SongAudio, type FinishedRecording } from '../../modules/song-audio';
import { recordingBoost } from './boost';
import { storedTakeDb } from '../core/boost';
import { failureText, stoppedMessage } from '../core/failure';
import { heardLevel, startLoudWatch } from '../core/levels';
import { markUsed, newScrap, scrapColor, scrapTakeName, songFromScrap, type Scrap } from '../core/scraps';
import { addTake } from '../core/song';
import { randomSongName } from '../core/songNames';
import { shouldMonitor } from '../core/timeline';
import { boostable } from '../core/recordingInput';
import type { Song, Take } from '../core/types';
import { useApp } from './AppState';
import { useFilePlayer } from './useFilePlayer';
import { useStartGate } from './useStartGate';
import { engineLoaded } from './engineLoad';
import { onEngineTaken, ownsEngine, takeEngine } from './engineOwner';
import { withGuitarSound } from './guitar';
import { startingFresh } from './playback';
import { scrapMix, scrapTrack } from './scrapSound';
import type { Storage } from './storage';
import { noteRecording } from './recoveryNote';
import { keepInScraps, NO_ENGINE, NO_MICROPHONE } from './useTransport';
import { NO_SONG_REVERB } from '../core/songReverb';
import { NO_WHOLE_MIX } from '../core/wholeMix';

/** Each open bin's way of being told that another one wrote to it. */
const openBins = new Set<() => void>();

/** Has every open bin read its scraps again, for a change made outside one (a scrap brought back from Recently Deleted). */
export function rereadScraps(): void {
  openBins.forEach((wake) => wake());
}

/**
 * The rummage bin's scraps (src/core/scraps.ts), read again whenever the app comes to the front (the
 * Mac may have added some), and saving or deleting one. Each screen that shows the bin holds its own, and
 * reads it again when another has written to it: a scrap put in a song shows as used on the Scraps tab.
 */
export function useScraps(): {
  scraps: Scrap[];
  /** Scrap files that couldn't be read (still downloading from iCloud, or damaged). */
  unreadable: number;
  loaded: boolean;
  /** Saves `scrap`, changed from `base` (null for a new one), keeping what another device changed since. */
  save(scrap: Scrap, base: Scrap | null): Promise<void>;
  remove(scrap: Scrap): Promise<void>;
  reload(): Promise<void>;
} {
  const { storage } = useApp();
  const [scraps, setScraps] = useState<Scrap[]>([]);
  const [unreadable, setUnreadable] = useState(0);
  const [loaded, setLoaded] = useState(false);
  /** The saves, one after another. */
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  /** For a scrap whose last save failed, the version its file still has: what the next save is changed from. */
  const unwritten = useRef(new Map<string, Scrap | null>()).current;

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
            await storage.library.saveScrap(scrap, null);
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

  // Read after this bin's own saves, so a change still being written isn't shown undone.
  const wake = useCallback(() => void chain.current.then(reload), [reload]);
  useEffect(() => {
    openBins.add(wake);
    return () => void openBins.delete(wake);
  }, [wake]);
  const tellOthers = useCallback(() => openBins.forEach((w) => w !== wake && w()), [wake]);

  const save = useCallback(
    async (scrap: Scrap, base: Scrap | null) => {
      if (!storage) throw new Error('Songs aren’t open yet.');
      // Shown at once; the list is read again after, in case another device changed it meanwhile.
      setScraps((cur) => (cur.some((s) => s.id === scrap.id) ? cur.map((s) => (s.id === scrap.id ? scrap : s)) : [scrap, ...cur]));
      // One at a time, as a song's saves go: a second change made while the first is still being written
      // would find the file without it, and take that for the other device having undone it.
      const mine = chain.current.then(async () => {
        const from = unwritten.has(scrap.id) ? unwritten.get(scrap.id)! : base;
        try {
          const saved = await storage.library.saveScrap(scrap, from);
          unwritten.delete(scrap.id);
          return saved;
        } catch (e) {
          unwritten.set(scrap.id, from);
          throw e;
        }
      });
      chain.current = mine.catch(() => undefined);
      const written = await mine;
      // What a merge brought in is shown, unless the scrap was changed again since.
      setScraps((cur) => cur.map((s) => (s === scrap ? written : s)));
      tellOthers();
    },
    [storage, unwritten, tellOthers],
  );

  const remove = useCallback(
    async (scrap: Scrap) => {
      if (!storage) return;
      setScraps((cur) => cur.filter((s) => s.id !== scrap.id));
      // After any save of it still being written, which would bring it back.
      const mine = chain.current.then(() => storage.library.deleteScrap(scrap));
      chain.current = mine.catch(() => undefined);
      await mine;
      tellOthers();
    },
    [storage, tellOthers],
  );

  return { scraps, unreadable, loaded, save, remove, reload };
}

/**
 * Puts a recorded scrap into a song as a new take, leaving the scrap's own recording in the bin. The
 * engine copies it to a temporary file (`extract`, the whole length), which is then moved into the
 * song like any recording (`importRecording`).
 */
export async function scrapToTake(storage: Storage, scrap: Scrap, songId: string, now: Date): Promise<Take> {
  const temp = await scrapCopy(storage, scrap);
  return asScrapPlays(scrap, await storage.library.importRecording(songId, temp, scrap.duration, scrapTakeName(scrap), now));
}

/** A take made from a scrap's recording, set to play in the song as loud as it did in Scraps. */
function asScrapPlays(scrap: Scrap, take: Take): Take {
  return scrap.db !== undefined ? { ...take, db: scrap.db } : take;
}

/** A copy of a recorded scrap's audio in a temporary file, ready to be moved into a song. */
async function scrapCopy(storage: Storage, scrap: Scrap): Promise<string> {
  if (!SongAudio) throw new Error(NO_ENGINE);
  if (!scrap.audio) throw new Error('This scrap has no recording.');
  const from = storage.library.scrapPath(scrap.audio);
  await storage.ensureDownloaded(from);
  return SongAudio.extract(from, 0, scrap.duration);
}

/**
 * Starts a song from a scrap (`songFromScrap`): its words as the lyrics, or its recording as the first
 * take, copied so the scrap keeps its own. The recording is copied before the song is made, so one that
 * can't be read doesn't leave an empty song behind. Returns the song as saved.
 */
export async function scrapToNewSong(storage: Storage, scrap: Scrap, now: Date): Promise<Song> {
  const temp = scrap.audio ? await scrapCopy(storage, scrap) : null;
  const song = await storage.library.saveSong(songFromScrap(scrap, randomSongName(), now), null);
  if (!temp) return song;
  const take = asScrapPlays(scrap, await storage.library.importRecording(song.id, temp, scrap.duration, scrapTakeName(scrap), now));
  const onTrack = await scrapTrack(storage, song, scrap, now);
  const taken = addTake(song, take, now);
  return storage.library.saveSong(onTrack ? onTrack(taken, take.id) : taken, song);
}

/**
 * Notes on a scrap that it went into `song`. Onto the scrap as its file has it now: the other device may have
 * changed it since the list it came from was read, or deleted it (then there's nothing to note).
 */
export async function noteScrapUsed(storage: Storage | null, save: (scrap: Scrap, base: Scrap | null) => Promise<void>, scrap: Scrap, song: Pick<Song, 'id' | 'title'>): Promise<void> {
  const fresh = storage ? await storage.library.loadScrap(scrap.id).catch(() => scrap) : scrap;
  if (fresh) await save(markUsed(fresh, { id: song.id, title: song.title }, new Date()), fresh);
}

/** `scrap` with the recording that just finished moved into the Scraps folder for it, and the guitar's sound when that's what was recorded. Still to be saved. */
export async function recordedScrap(storage: Storage, scrap: Scrap, result: FinishedRecording): Promise<Scrap> {
  const made = await withGuitarSound(scrap, result);
  // Turned up as it plays, the file kept exactly as recorded (`recordingBoost`); an interface's inputs keep their level.
  const db = boostable(result) ? storedTakeDb(await recordingBoost(result.path)) : undefined;
  const file = await storage.library.importScrapRecording(scrap.id, result.path);
  return { ...made, audio: file, duration: result.duration, ...(db !== undefined ? { db } : {}) };
}

type Mode = 'stopped' | 'playing' | 'recording';

/** The source key of a scrap played on its own (src/state/useFilePlayer.ts). */
const scrapKey = (id: string) => `scrap:${id}`;
/** The scrap a source key is, null for anything else. */
const scrapIdOf = (key: string | null) => (key?.startsWith('scrap:') ? key.slice('scrap:'.length) : null);

/**
 * Recording a scrap and playing one back, on the rummage bin's own screen. A recording is moved into
 * the bin and saved as a scrap the moment it stops, with the words and tags typed for it, and leaving the
 * screen mid-recording stops and saves it rather than losing it. Playing a scrap goes through
 * `useFilePlayer`, so it shows on the lock screen and goes on after the screen is left (`active` false,
 * or closed), and comes back to this screen when it is opened again.
 */
export function useScrapAudio(
  active: boolean,
  onRecorded: (scrap: Scrap) => Promise<void>,
): {
  available: boolean;
  mode: Mode;
  /** Whether Record was tapped and the recording hasn't begun yet. */
  starting: boolean;
  /** Whether the recording that just stopped is still being saved. */
  saving: boolean;
  playingId: string | null;
  /** The scrap whose Play was tapped and isn't heard yet. */
  startingId: string | null;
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
  pause(): Promise<void>;
  stop(): Promise<void>;
} {
  const engine = SongAudio;
  const { storage, settings } = useApp();
  const player = useFilePlayer(active, (key) => key.startsWith('scrap:'));
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [position, setPosition] = useState(0);
  const [level, setLevel] = useState(0);
  const [loud, setLoudState] = useState(false);
  // What this recording has heard, for the warning (src/core/levels.ts `heardLevel`).
  const loudWatch = useRef(startLoudWatch(0));
  const startLoud = useCallback(() => {
    loudWatch.current = startLoudWatch(Date.now() / 1000);
    setLoudState(false);
  }, []);
  const [message, setMessage] = useState<string | null>(null);
  const mode: Mode = recording ? 'recording' : player.playingKey ? 'playing' : 'stopped';
  const latest = useRef({ storage, settings, onRecorded, recording });
  latest.current = { storage, settings, onRecorded, recording };
  const details = useRef<(() => { text: string; tags: string[] }) | null>(null);
  const stopping = useRef(false);
  /** This screen's recording, as src/state/engineOwner.ts knows it. */
  const owner = useRef({}).current;
  /** One Record starting at a time, which Stop and leaving the screen call off (src/core/starting.ts). */
  const { gate, begin, starting } = useStartGate<'recording'>();

  /** Stops and saves the recording going on. */
  const stopRecording = useCallback(async () => {
    if (!engine || stopping.current) return;
    stopping.current = true;
    try {
      const result = await engine.stop();
      const asked = details.current;
      details.current = null;
      setRecording(false);
      setSaving(true);
      setLevel(0);
      setPosition(0);
      deactivateKeepAwake('scrap');
      const st = latest.current.storage;
      if (result && asked && st) {
        const { text, tags } = asked();
        await latest.current.onRecorded(await recordedScrap(st, newScrap(text, tags, new Date()), result));
      } else if (result && st) {
        // A recording this screen didn't start (two Scraps screens stacked): kept, never dropped.
        await keepInScraps(st, result);
      }
    } catch (e) {
      setMessage(failureText("Couldn't save the recording.", e));
    } finally {
      stopping.current = false;
      setSaving(false);
    }
  }, [engine]);

  /** Stop, as the screen asks for it: a Record still starting is called off first. */
  const stop = useCallback(async () => {
    if (gate.starting()) await gate.cancel();
    else if (latest.current.recording) await stopRecording();
    else await player.stop();
  }, [gate, stopRecording, player.stop]);

  const record = useCallback(
    (ask: () => { text: string; tags: string[] }) =>
      begin('recording', async (gone) => {
        if (!engine) return setMessage(NO_ENGINE);
        try {
          await player.stop();
          takeEngine(owner);
          if (engine.isRunning()) {
            // Not this screen's (a song playing on from a closed screen): a recording it hands back is kept.
            const result = await engine.stop();
            const st = latest.current.storage;
            if (result && st) await keepInScraps(st, result);
          }
          if (gone()) return;
          if (!(await engine.requestMicrophone())) {
            setMessage(NO_MICROPHONE);
            return;
          }
          if (gone()) return;
          const temp = await startingFresh(engine, owner, async () => {
            engineLoaded(null);
            await engine.load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
            await engine.setSpeed(1, 0);
            if (gone()) return null;
            details.current = ask;
            return engine.record(0, [], shouldMonitor(latest.current.settings.monitor, engine.route().output), [], '', false);
          });
          if (temp === null) {
            details.current = null;
            return;
          }
          void noteRecording(latest.current.storage, temp, { kind: 'scraps' });
          if (gone()) {
            // Stopped, or the screen left, while it was starting: the microphone doesn't stay on behind it.
            // When something else took the engine meanwhile, what runs now is that, and it kept the recording.
            if (ownsEngine(owner)) await stopRecording();
            else details.current = null;
            return;
          }
          void activateKeepAwakeAsync('scrap');
          startLoud();
          setRecording(true);
        } catch (e) {
          details.current = null;
          setMessage(failureText("Couldn't start recording.", e));
        }
      }),
    [begin, engine, owner, player.stop, stopRecording],
  );

  const play = useCallback(
    async (scrap: Scrap) => {
      const st = latest.current.storage;
      if (!engine) return setMessage(NO_ENGINE);
      if (!scrap.audio || !st) return;
      await player.play({
        source: { key: scrapKey(scrap.id), open: '/scraps', title: scrapTakeName(scrap), color: scrapColor(scrap) },
        path: st.library.scrapPath(scrap.audio),
        duration: scrap.duration,
        label: 'A recording from Scraps',
        db: scrap.db,
        mix: scrapMix(st, scrap),
      });
    },
    [engine, player.play],
  );

  // The running time of a recording.
  useEffect(() => {
    if (!engine || !recording) return;
    const timer = setInterval(() => setPosition(Math.max(0, engine.position())), 100);
    return () => clearInterval(timer);
  }, [engine, recording]);

  useEffect(() => {
    if (!engine) return;
    const a = engine.addListener('onLevel', (e) => {
      setLevel(e.level);
      const heard = heardLevel(loudWatch.current, e.level, Date.now() / 1000);
      loudWatch.current = heard.watch;
      setLoudState(heard.warn);
    });
    const b = engine.addListener('onStopped', (e) => {
      // Only a recording of this screen's is collected here; playing is useFilePlayer's.
      if (!latest.current.recording) return;
      setMessage(stoppedMessage(e.reason, true));
      void stopRecording();
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, [engine, stopRecording]);

  // Something else started on the engine (a song on the Songs tab, a sound in ear training, while this screen
  // stays open behind its tab). Its first step is this call and its next is to stop the engine, so the
  // recording is asked for here, ahead of it, with the words typed for it.
  useEffect(
    () =>
      onEngineTaken(owner, () => {
        if (gate.starting()) return void gate.cancel();
        if (!details.current) return;
        setMessage(stoppedMessage('taken', true));
        void stopRecording();
      }),
    [gate, owner, stopRecording],
  );

  // Leaving the screen stops a recording, saved, not dropped, and calls off one still starting. A scrap
  // playing goes on (useFilePlayer).
  useEffect(
    () => () => {
      if (gate.starting()) void gate.cancel();
      else if (latest.current.recording) void stopRecording();
    },
    [gate, stopRecording],
  );

  return {
    available: !!engine,
    mode,
    starting: starting !== null,
    saving,
    playingId: scrapIdOf(player.playingKey),
    startingId: scrapIdOf(player.startingKey),
    position: recording ? position : player.position,
    level,
    tooLoud: loud,
    message: message ?? player.message,
    clearMessage: () => {
      setMessage(null);
      player.clearMessage();
    },
    record,
    play,
    pause: player.pause,
    stop,
  };
}
