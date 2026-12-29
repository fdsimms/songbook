import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { heardPosition, outputLag } from '../core/heard';
import { placeOf, restartAt, type Playing } from '../core/nowPlaying';
import { AS_RECORDED } from '../core/speed';
import { playbackEnd } from '../core/timeline';
import type { Settings, Song } from '../core/types';
import { useApp } from './AppState';
import { carryOn, takeBack } from './carried';
import { EngineTakenError, letGoOfEngine, onEngineTaken, ownsEngine, takeEngine } from './engineOwner';
import { clearNowPlaying, nowPlayingOf, showNowPlaying, updateNowPlaying, type NowPlayingSource, type PlaybackControls } from './nowPlaying';
import { playsOnAfter } from './output';
import { seekOne, startOne, startSong, type OneRecording } from './playback';
import { seekSong } from './runs';
import type { PlaybackSetup } from './songSound';
import { useStartGate } from './useStartGate';

/** One recording, or one song's mix, to play outside a song screen. */
export interface FileToPlay {
  /** What the lock screen and the bar call it and open; its `key` ("latest:<song id>", "mix:<song id>", "scrap:<id>") says what plays. */
  source: NowPlayingSource;
  /** The recording's file; unused for a mix, which plays what the song's file says when Play is tapped. */
  path: string;
  /** Seconds the recording or the mix runs. */
  duration: number;
  /** The second line on the lock screen: the take's name, or "A recording from Scraps". */
  label: string;
  /** Set to play the whole song (the id of the song to load) instead of one recording. */
  mixOf?: string;
  /** How far the recording plays turned up, in dB (`Take.db`, `Scrap.db`). Absent is 0. */
  db?: number;
  /** The effects it plays through (`OneRecording.mix`). Absent is none. */
  mix?: OneRecording['mix'];
}

/** `ended` once it played to its end, rather than being paused partway. */
type Held = { file: FileToPlay; at: number; ended: boolean };

/**
 * Playing one recording on its own, or a song's mix, from a screen where no song is open: the song list
 * plays a song's mix (its latest take while it has no tracks), and Scraps plays a scrap. It shows on the lock screen like a song does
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
  /** The source key of what was tapped and isn't heard yet (its file coming from iCloud, a song's mix loading), null when nothing is. */
  startingKey: string | null;
  /** The source key of what is paused partway through, null when nothing is. Playing it again goes on from there. */
  pausedKey: string | null;
  /** Seconds into what is playing or paused. */
  position: number;
  message: string | null;
  clearMessage(): void;
  play(file: FileToPlay): Promise<void>;
  /** Moves what plays on to `to` seconds without stopping it, or where Play will go on from while it is paused. */
  seek(to: number): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
} {
  const engine = SongAudio;
  const { storage, settings } = useApp();
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [pausedKey, setPausedKey] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const owner = useRef({}).current;
  // How far what's heard trails the engine, and where playing started (src/core/heard.ts).
  const lag = useRef({ seconds: 0, from: 0 });
  const listenFrom = useCallback((from: number) => {
    lag.current = { seconds: engine ? outputLag(engine.route(), latest.current.settings) : 0, from };
  }, [engine]);
  const heardNow = useCallback((p: number) => heardPosition(p, lag.current.from, lag.current.seconds, 1), []);
  // What plays now, and what the lock screen paused (to go on from where it was).
  const playing = useRef<FileToPlay | null>(null);
  const paused = useRef<Held | null>(null);
  /** One Play starting at a time, which Stop and leaving the screen call off (src/core/starting.ts). */
  const { gate, begin, starting: startingKey } = useStartGate<string>();
  const latest = useRef({ storage, settings, active, claims });
  latest.current = { storage, settings, active, claims };

  /** The song a mix is playing, loaded when Play was tapped; handed on with it (src/state/carried.ts). */
  const mixSong = useRef<Song | null>(null);
  const whatOf = (file: FileToPlay): Extract<Playing, { kind: 'take' | 'song' }> =>
    file.mixOf ? { kind: 'song', loop: null } : { kind: 'take', takeId: file.source.key, until: file.duration };
  /**
   * The settings a list plays with, here and once handed on (`handOff`). The metronome is for the song screen's own
   * Play: a mix played from a list is heard without it. And at streaming loudness, whatever the Tracks tab is set
   * to: a list is for listening, next to other music.
   */
  const listSettings = (): Settings => ({ ...latest.current.settings, metronome: false, matchLoudness: true });
  /** A mix as a list plays it. */
  const mixSetup = (song: Song, st: NonNullable<PlaybackSetup['storage']>): PlaybackSetup => ({
    song,
    storage: st,
    settings: listSettings(),
    practice: AS_RECORDED,
    mono: false,
    comparing: null,
  });
  const oneOf = (file: FileToPlay): OneRecording => ({ id: file.source.key, name: file.label, duration: file.duration, file: file.path, path: file.path, label: file.label, db: file.db, mix: file.mix });

  const show = useCallback(
    (file: FileToPlay, at: number, isPlaying: boolean) =>
      showNowPlaying(
        owner,
        controls.current,
        nowPlayingOf({ source: file.source, what: whatOf(file), label: file.label, at, length: file.duration, speed: 1, playing: isPlaying, bar: false }),
      ),
    [owner],
  );

  /** Lets go of what plays, on screen; the engine is stopped only if this player still owns it. */
  const stop = useCallback(async () => {
    await gate.cancel();
    paused.current = null;
    setPausedKey(null);
    setPosition(0);
    clearNowPlaying(owner);
    if (!playing.current) return;
    playing.current = null;
    setPlayingKey(null);
    // Not when something else has started since (src/state/engineOwner.ts).
    if (engine && ownsEngine(owner)) await engine.stop().catch(() => undefined);
  }, [engine, gate, owner]);

  /** Playing reached the end: held paused at the start, so the lock screen's Play starts it again. */
  const finish = useCallback(
    async (file: FileToPlay) => {
      const at = restartAt(whatOf(file));
      playing.current = null;
      setPlayingKey(null);
      setPosition(0);
      paused.current = { file, at, ended: true };
      show(file, at, false);
      // Not when something else has started since (src/state/engineOwner.ts).
      if (engine && ownsEngine(owner)) await engine.stop().catch(() => undefined);
    },
    [engine, owner, show],
  );

  const start = useCallback(
    (file: FileToPlay, from: number) =>
      begin(file.source.key, async (gone) => {
        const st = latest.current.storage;
        if (!engine || !st) return;
        try {
          let at: number;
          if (file.mixOf) {
            const song = await st.library.loadSong(file.mixOf);
            if (!song) throw new Error('The song is gone.');
            if (gone()) return;
            mixSong.current = song;
            at = await startSong(engine, owner, mixSetup(song, st), from, null);
          } else {
            await st.ensureDownloaded(file.path);
            // The screen went under another while the file was fetched: what plays there is left alone.
            if (gone()) return;
            at = await startOne(engine, owner, { song: null, storage: st, practice: AS_RECORDED }, oneOf(file), from);
          }
          // Called off as it started. Not when something else has the engine since: that may be a recording.
          if (gone()) return void (ownsEngine(owner) && (await engine.stop().catch(() => null)));
          listenFrom(at);
          paused.current = null;
          setPausedKey(null);
          playing.current = file;
          setPlayingKey(file.source.key);
          setPosition(at);
          show(file, at, true);
        } catch (e) {
          playing.current = null;
          paused.current = null;
          setPlayingKey(null);
          setPausedKey(null);
          setPosition(0);
          clearNowPlaying(owner);
          if (!(e instanceof EngineTakenError)) setMessage(failureText("Couldn't play the recording.", e));
        }
      }),
    [begin, engine, listenFrom, owner, show],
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
      const at = placeOf(whatOf(file), heardNow(engine.position()));
      playing.current = null;
      paused.current = { file, at, ended: false };
      setPlayingKey(null);
      setPausedKey(file.source.key);
      setPosition(at);
      show(file, at, false);
      if (ownsEngine(owner)) await engine.stop().catch(() => undefined);
    },
    play: async () => {
      const held = paused.current;
      if (held && !playing.current) await api.current.start(held.file, held.at);
    },
    seek: async (to: number) => {
      const file = playing.current;
      if (file && engine) {
        // On from there without a stop when the engine still holds it (`seekSong`), else played again from there.
        const st = latest.current.storage;
        const song = mixSong.current;
        const at = !st ? null : file.mixOf ? (song ? await seekSong(engine, owner, mixSetup(song, st), to, null) : null) : await seekOne(engine, owner, { song: null, storage: st }, oneOf(file), to);
        if (playing.current !== file) return;
        if (at == null) return api.current.start(file, to);
        listenFrom(at);
        setPosition(at);
        updateNowPlaying(owner, { at }, true);
        return;
      }
      const held = paused.current;
      if (!held) return;
      paused.current = { ...held, at: to, ended: false };
      setPausedKey(held.file.source.key);
      setPosition(to);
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
      setPosition(Math.max(0, heardNow(p)));
      if (p > file.duration + 0.2) void finish(file);
      else updateNowPlaying(owner, { at: Math.max(0, p) }, false);
    }, 100);
    return () => clearInterval(timer);
  }, [engine, heardNow, owner, playingKey, finish]);

  // A call, Siri or headphones unplugged stops the engine: held paused, to go on from the lock screen.
  // A speaker that was picked or plugged in plays it on from where it stopped (src/core/output.ts).
  useEffect(() => {
    if (!engine) return;
    const sub = engine.addListener('onStopped', (e) => {
      const file = playing.current;
      if (!file) return;
      if (playsOnAfter(e)) void api.current.start(file, placeOf(whatOf(file), heardNow(engine.position())));
      else void controls.current.pause();
    });
    return () => sub.remove();
  }, [engine, heardNow]);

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
    const { storage: st } = latest.current;
    const what = file ?? held!.file;
    const at = file ? placeOf(whatOf(file), engine.position()) : held!.at;
    playing.current = null;
    paused.current = null;
    setPlayingKey(null);
    setPausedKey(null);
    setPosition(0);
    clearNowPlaying(owner);
    const song = what.mixOf ? mixSong.current : null;
    carryOn({ source: what.source, song, storage: st, settings: listSettings(), practice: AS_RECORDED, mono: false, comparing: null, what: whatOf(what), one: what.mixOf ? null : oneOf(what), playing: !!file, at, ended: !file && held!.ended });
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
    if (!h) return;
    let file: FileToPlay;
    if (h.what.kind === 'song' && h.song) {
      mixSong.current = h.song;
      file = { source: h.source, path: '', duration: playbackEnd(h.song), label: '', mixOf: h.song.id };
    } else if (h.one?.path) {
      file = { source: h.source, path: h.one.path, duration: h.one.duration, label: h.one.label, db: h.one.db };
    } else return;
    takeEngine(owner);
    if (!h.playing) {
      paused.current = { file, at: h.at, ended: h.ended };
      if (h.at > 0) setPausedKey(file.source.key);
      setPosition(h.at);
      show(file, h.at, false);
      return;
    }
    playing.current = file;
    listenFrom(0);
    setPlayingKey(file.source.key);
    setPosition(h.at);
    show(file, h.at, true);
  });

  // Leaving the screen: what plays goes on.
  useEffect(() => () => handOff(), [handOff]);

  const pause = useCallback(() => controls.current.pause(), []);
  const seek = useCallback((to: number) => controls.current.seek(to), []);

  return { available: !!engine, playingKey, startingKey, pausedKey, position, message, clearMessage: () => setMessage(null), play, seek, pause, stop };
}
