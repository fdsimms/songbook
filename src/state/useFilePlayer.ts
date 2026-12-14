import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { startGate } from '../core/starting';
import { useApp } from './AppState';
import { engineLoaded } from './engineLoad';
import { keepInScraps } from './useTransport';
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
  /** One Play starting at a time, which Stop and leaving the screen call off (src/core/starting.ts). */
  const gate = useRef(startGate()).current;

  /** Stops the engine. A recording it hands back was another screen's: kept in Scraps, never dropped. */
  const halt = useCallback(async () => {
    if (!engine) return;
    playingRef.current = null;
    setPlayingKey(null);
    setPosition(0);
    const result = await engine.stop().catch(() => null);
    if (result && storage) await keepInScraps(storage, result).catch(() => undefined);
  }, [engine, storage]);

  const stop = useCallback(async () => {
    await gate.cancel();
    if (playingRef.current) await halt();
  }, [gate, halt]);

  const play = useCallback(
    (key: string, path: string, duration: number) =>
      gate.begin(async (gone) => {
        if (!engine || !storage) return;
        try {
          if (engine.isRunning()) await halt();
          await storage.ensureDownloaded(path);
          // The screen went under another while the file was fetched: that screen has the engine now.
          if (gone()) return;
          engineLoaded(null);
          await engine.load([{ trackId: 'file', path, start: 0, offset: 0, length: duration }], [{ trackId: 'file', gain: 1, pan: 0 }], NO_SONG_REVERB, NO_WHOLE_MIX);
          await engine.setSpeed(1, 0);
          if (gone()) return;
          until.current = duration;
          await engine.play(0, [], [{ clip: 0, at: 0, offset: 0, length: duration }]);
          if (gone()) return void (await halt());
          setPlayingKey(key);
        } catch (e) {
          setPlayingKey(null);
          setMessage(failureText("Couldn't play the recording.", e));
        }
      }),
    [engine, gate, halt, storage],
  );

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
