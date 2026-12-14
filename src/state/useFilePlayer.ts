import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { useApp } from './AppState';
import { engineLoaded } from './engineLoad';
import { onEngineTaken, ownsEngine, takeEngine } from './engineOwner';
import { NO_SONG_REVERB } from '../core/songReverb';
import { NO_WHOLE_MIX } from '../core/wholeMix';

/**
 * Playing one recording on its own, from a screen where no song is open (the song list's newest song
 * plays its latest take). `key` says what's playing, so the screen can show which. Stops at the end of the
 * file, when another screen takes the engine, and when `active` turns false (the screen went under another).
 */
export function useFilePlayer(active: boolean): {
  available: boolean;
  playingKey: string | null;
  /** Seconds into what is playing. */
  position: number;
  message: string | null;
  clearMessage(): void;
  play(key: string, path: string, duration: number): Promise<void>;
  stop(): Promise<void>;
} {
  const engine = SongAudio;
  const { storage } = useApp();
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const until = useRef(0);
  const playingRef = useRef<string | null>(null);
  playingRef.current = playingKey;
  const owner = useRef({}).current;

  const stop = useCallback(async () => {
    if (!engine || !playingRef.current) return;
    playingRef.current = null;
    setPlayingKey(null);
    setPosition(0);
    // Not when something else has started since (src/state/engineOwner.ts).
    if (ownsEngine(owner)) await engine.stop().catch(() => undefined);
  }, [engine, owner]);

  const play = useCallback(
    async (key: string, path: string, duration: number) => {
      if (!engine || !storage) return;
      try {
        takeEngine(owner);
        if (engine.isRunning()) await engine.stop();
        await storage.ensureDownloaded(path);
        engineLoaded(null);
        await engine.load([{ trackId: 'file', path, start: 0, offset: 0, length: duration }], [{ trackId: 'file', gain: 1, pan: 0 }], NO_SONG_REVERB, NO_WHOLE_MIX);
        await engine.setSpeed(1, 0);
        until.current = duration;
        await engine.play(0, [], [{ clip: 0, at: 0, offset: 0, length: duration }]);
        setPlayingKey(key);
      } catch (e) {
        setPlayingKey(null);
        setMessage(failureText("Couldn't play the recording.", e));
      }
    },
    [engine, owner, storage],
  );

  // Another screen started something: this one stops showing what it had, and leaves the engine be.
  useEffect(() => onEngineTaken(owner, () => void stop()), [owner, stop]);

  // The running time, and stopping at the end.
  useEffect(() => {
    if (!engine || !playingKey) return;
    const timer = setInterval(() => {
      const p = engine.position();
      setPosition(Math.max(0, p));
      if (p > until.current + 0.2) void stop();
    }, 100);
    return () => clearInterval(timer);
  }, [engine, playingKey, stop]);

  useEffect(() => {
    if (!engine) return;
    const sub = engine.addListener('onStopped', () => {
      if (!playingRef.current) return;
      playingRef.current = null;
      setPlayingKey(null);
      setPosition(0);
    });
    return () => sub.remove();
  }, [engine]);

  useEffect(() => {
    if (!active) void stop();
  }, [active, stop]);

  // Leaving the screen stops what's playing.
  useEffect(() => () => void stop(), [stop]);

  return { available: !!engine, playingKey, position, message, clearMessage: () => setMessage(null), play, stop };
}
