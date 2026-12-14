import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { placeOf, type Playing } from '../core/nowPlaying';
import { AS_RECORDED } from '../core/speed';
import { startGate } from '../core/starting';
import { useApp } from './AppState';
import { carryOn, takeBack } from './carried';
import { letGoOfEngine, onEngineTaken, ownsEngine, takeEngine } from './engineOwner';
import { clearNowPlaying, nowPlayingOf, showNowPlaying, updateNowPlaying, type NowPlayingSource, type PlaybackControls } from './nowPlaying';
import { startOne, type OneRecording } from './playback';

/** One recording to play outside a song screen. */
export interface FileToPlay {
  /** What the lock screen and the bar call it and open; its `key` ("latest:<song id>", "scrap:<id>") says what plays. */
  source: NowPlayingSource;
  path: string;
  duration: number;
  /** The second line on the lock screen: the take's name, or "A recording from Scraps". */
  label: string;
}

type Held = { file: FileToPlay; at: number };

/**
 * Playing one recording on its own, from a screen where no song is open: the song list's newest song
 * plays its latest take, and Scraps plays a scrap. It shows on the lock screen like a song does
 * (src/state/nowPlaying.ts), and when `active` turns false (another screen opened over this one) or the
 * screen closes, it goes on playing (src/state/carried.ts) until it ends or something else plays. When
 * the screen is active again, it takes back what `claims` says is its own. Stops at the end of the file
 * and when another screen takes the engine.
 */
export function useFilePlayer(
  active: boolean,
  claims: (key: string) => boolean,
): {
  available: boolean;
  /** The source key of what is playing, null when nothing is (or it is paused). */
  playingKey: string | null;
  /** Seconds into what is playing. */
  position: number;
  message: string | null;
  clearMessage(): void;
  play(file: FileToPlay): Promise<void>;
  stop(): Promise<void>;
} {
  const engine = SongAudio;
  const { storage, settings } = useApp();
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const owner = useRef({}).current;
  // What plays now, and what the lock screen paused (to go on from where it was).
  const playing = useRef<FileToPlay | null>(null);
  const paused = useRef<Held | null>(null);
  /** One Play starting at a time, which Stop and leaving the screen call off (src/core/starting.ts). */
  const gate = useRef(startGate()).current;
  const latest = useRef({ storage, settings, active, claims });
  latest.current = { storage, settings, active, claims };

  const whatOf = (file: FileToPlay): Extract<Playing, { kind: 'take' }> => ({ kind: 'take', takeId: file.source.key, until: file.duration });
  const oneOf = (file: FileToPlay): OneRecording => ({ id: file.source.key, name: file.label, duration: file.duration, file: file.path, path: file.path, label: file.label });

  const show = useCallback(
    (file: FileToPlay, at: number, isPlaying: boolean) =>
      showNowPlaying(
        owner,
        controls.current,
        nowPlayingOf({ source: file.source, what: whatOf(file), label: file.label, at, length: file.duration, speed: 1, playing: isPlaying, carried: false }),
      ),
    [owner],
  );

  /** Lets go of what plays, on screen; the engine is stopped only if this player still owns it. */
  const stop = useCallback(async () => {
    await gate.cancel();
    paused.current = null;
    clearNowPlaying(owner);
    if (!playing.current) return;
    playing.current = null;
    setPlayingKey(null);
    setPosition(0);
    // Not when something else has started since (src/state/engineOwner.ts).
    if (engine && ownsEngine(owner)) await engine.stop().catch(() => undefined);
  }, [engine, gate, owner]);

  const start = useCallback(
    (file: FileToPlay, from: number) =>
      gate.begin(async (gone) => {
        const st = latest.current.storage;
        if (!engine || !st) return;
        try {
          await st.ensureDownloaded(file.path);
          // The screen went under another while the file was fetched: what plays there is left alone.
          if (gone()) return;
          const at = await startOne(engine, owner, { song: null, storage: st, practice: AS_RECORDED }, oneOf(file), from);
          if (gone()) return void (await engine.stop().catch(() => null));
          paused.current = null;
          playing.current = file;
          setPlayingKey(file.source.key);
          setPosition(at);
          show(file, at, true);
        } catch (e) {
          playing.current = null;
          setPlayingKey(null);
          clearNowPlaying(owner);
          setMessage(failureText("Couldn't play the recording.", e));
        }
      }),
    [engine, gate, owner, show],
  );

  /** Plays `file`, from where the lock screen paused it if it is the one paused. */
  const play = useCallback(
    (file: FileToPlay) => {
      const held = paused.current;
      return start(file, held && held.file.source.key === file.source.key ? held.at : 0);
    },
    [start],
  );

  // What the lock screen's buttons do while this plays, or holds what it paused.
  const controls = useRef<PlaybackControls>(null!);
  const api = useRef({ start, stop });
  api.current = { start, stop };
  controls.current ??= {
    at: () => {
      const file = playing.current;
      if (file && engine) return placeOf(whatOf(file), engine.position());
      return paused.current?.at ?? 0;
    },
    pause: async () => {
      const file = playing.current;
      if (!file || !engine) return;
      const at = placeOf(whatOf(file), engine.position());
      playing.current = null;
      setPlayingKey(null);
      setPosition(0);
      if (ownsEngine(owner)) await engine.stop().catch(() => undefined);
      paused.current = { file, at };
      show(file, at, false);
    },
    play: async () => {
      const held = paused.current;
      if (held && !playing.current) await api.current.start(held.file, held.at);
    },
    seek: async (to: number) => {
      if (playing.current) return api.current.start(playing.current, to);
      const held = paused.current;
      if (!held) return;
      paused.current = { ...held, at: to };
      show(held.file, to, false);
    },
    stop: () => api.current.stop(),
  };

  // Another screen started something: this one stops showing what it had, and leaves the engine be.
  useEffect(() => onEngineTaken(owner, () => void stop()), [owner, stop]);

  // The running time, and stopping at the end.
  useEffect(() => {
    if (!engine || !playingKey) return;
    const timer = setInterval(() => {
      const file = playing.current;
      if (!file) return;
      const p = engine.position();
      setPosition(Math.max(0, p));
      if (p > file.duration + 0.2) void stop();
      else updateNowPlaying(owner, { at: Math.max(0, p) }, false);
    }, 100);
    return () => clearInterval(timer);
  }, [engine, owner, playingKey, stop]);

  // A call, Siri or headphones unplugged stops the engine: held paused, to go on from the lock screen.
  useEffect(() => {
    if (!engine) return;
    const sub = engine.addListener('onStopped', () => {
      if (playing.current) void controls.current.pause();
    });
    return () => sub.remove();
  }, [engine]);

  /** Hands what plays (or is paused) to src/state/carried.ts, so it goes on without this screen. */
  const handOff = useCallback(() => {
    // A Play still starting is called off: the screen it was for has gone.
    if (gate.starting()) void gate.cancel();
    const file = playing.current;
    const held = paused.current;
    if (!engine || !ownsEngine(owner) || (!file && !held)) {
      clearNowPlaying(owner);
      return;
    }
    const { storage: st, settings: set } = latest.current;
    const what = file ?? held!.file;
    const at = file ? placeOf(whatOf(file), engine.position()) : held!.at;
    playing.current = null;
    paused.current = null;
    setPlayingKey(null);
    setPosition(0);
    clearNowPlaying(owner);
    carryOn({ source: what.source, song: null, storage: st, settings: set, practice: AS_RECORDED, mono: false, comparing: null, what: whatOf(what), one: oneOf(what), playing: !!file, at });
    letGoOfEngine(owner);
  }, [engine, gate, owner]);

  // Another screen opened over this one: what plays goes on.
  useEffect(() => {
    if (!active) handOff();
  }, [active, handOff]);

  // Back on this screen (or opened again): what this screen started and left playing comes back to it.
  // Checked on every render, since what it claims (a scrap) may only load after the screen opens.
  useEffect(() => {
    if (!engine || !latest.current.active || playing.current || paused.current) return;
    const h = takeBack(latest.current.claims);
    if (!h || !h.one?.path) return;
    const file: FileToPlay = { source: h.source, path: h.one.path, duration: h.one.duration, label: h.one.label };
    takeEngine(owner);
    if (!h.playing) {
      paused.current = { file, at: h.at };
      show(file, h.at, false);
      return;
    }
    playing.current = file;
    setPlayingKey(file.source.key);
    setPosition(h.at);
    show(file, h.at, true);
  });

  // Leaving the screen: what plays goes on.
  useEffect(() => () => handOff(), [handOff]);

  return { available: !!engine, playingKey, position, message, clearMessage: () => setMessage(null), play, stop };
}
