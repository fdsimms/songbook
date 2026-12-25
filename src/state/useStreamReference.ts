import { useCallback, useEffect, useRef, useState } from 'react';
import { AppleMusic } from '../../modules/apple-music';
import { failureText } from '../core/failure';
import { myTime, theirTime } from '../core/streamReference';
import type { Section, StreamReference } from '../core/types';
import { canPlayOriginal, NO_APPLE_MUSIC, stopOriginal } from './appleMusic';

/** How often the player is asked where it is while the reference plays, in milliseconds. */
const POLL = 100;

export interface StreamTransport {
  /** Whether this build can play from Apple Music at all. */
  available: boolean;
  /** Whether the reference is what's playing, or starting to. */
  playing: boolean;
  /** Which of the two was switched to and isn't heard yet, null when neither is waiting. */
  switching: 'mix' | 'reference' | null;
  /** Seconds into the reference, and its length (0 until it has been loaded). */
  position: number;
  duration: number;
  /** Stops the mix and plays the reference from the matching place, or the other way round. */
  flip(): Promise<void>;
  /** Moves the reference to `seconds` into it, loading it (paused) if it hasn't been. */
  seek(seconds: number): Promise<void>;
  /** Pauses the reference. Safe to call when it isn't playing. */
  pause(): void;
}

/**
 * Taking turns between the mix and the song's reference on Apple Music (src/core/streamReference.ts),
 * for `useTransport`. Apple's player is one for the whole app, so everything here checks it still holds
 * this reference before touching it.
 */
export function useStreamReference(
  reference: StreamReference | undefined,
  mix: {
    recording: boolean;
    /** Where the mix is now, and what it's going round. */
    where(): { at: number; loop: Section | null };
    stop(): Promise<void>;
    play(from: number, loop: Section | null): Promise<void>;
    showAt(at: number): void;
    fail(message: string): void;
  },
): StreamTransport {
  const [playing, setPlaying] = useState(false);
  const [switching, setSwitching] = useState<StreamTransport['switching']>(null);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const ref = useRef(reference);
  ref.current = reference;
  const m = useRef(mix);
  m.current = mix;
  /** Goes up with every pause, so a start still waiting on Apple knows it was called off. */
  const turn = useRef(0);
  const busy = useRef(false);
  const on = useRef(false);
  /** What the mix was going round when it handed over, for the reference to go round too and the mix to go back to. */
  const loop = useRef<Section | null>(null);

  const pause = useCallback(() => {
    turn.current++;
    if (!on.current) return;
    on.current = false;
    setPlaying(false);
    AppleMusic?.pause();
  }, []);

  /** Gets the reference into Apple's player, paused. False when called off while waiting. */
  const load = useCallback(async (r: StreamReference, mine: number): Promise<boolean> => {
    if (!AppleMusic) throw new Error('Playing from Apple Music works in the iPhone and Mac app.');
    if (AppleMusic.status() !== 'authorized' && (await AppleMusic.authorize()) !== 'authorized') throw new Error(NO_APPLE_MUSIC);
    if (mine !== turn.current) return false;
    if (AppleMusic.playerState().songId !== r.id) {
      stopOriginal();
      await AppleMusic.playSong(r.id);
      AppleMusic.pause();
    }
    return mine === turn.current;
  }, []);

  const flip = useCallback(async () => {
    const r = ref.current;
    if (!r || busy.current || m.current.recording) return;
    busy.current = true;
    setSwitching(on.current ? 'mix' : 'reference');
    try {
      if (on.current) {
        const theirs = AppleMusic?.playerState().position ?? 0;
        pause();
        await m.current.play(myTime(r, theirs), loop.current);
        return;
      }
      const from = m.current.where();
      loop.current = from.loop;
      await m.current.stop();
      const mine = turn.current;
      if (!(await load(r, mine))) return;
      AppleMusic!.seek(theirTime(r, from.at));
      on.current = true;
      setPlaying(true);
      await AppleMusic!.resume();
      if (mine !== turn.current) AppleMusic!.pause();
    } catch (e) {
      pause();
      m.current.fail(failureText("Couldn't play the reference.", e));
    } finally {
      busy.current = false;
      setSwitching(null);
    }
  }, [load, pause]);

  const seek = useCallback(
    async (to: number) => {
      const r = ref.current;
      if (!r) return;
      loop.current = null;
      try {
        if (!(await load(r, turn.current))) return;
        AppleMusic!.seek(to);
        setPosition(to);
      } catch (e) {
        m.current.fail(failureText("Couldn't play the reference.", e));
      }
    },
    [load],
  );

  useEffect(() => {
    if (!playing) return;
    const started = Date.now();
    const timer = setInterval(() => {
      const r = ref.current;
      const s = AppleMusic?.playerState();
      if (!r || !s || !on.current) return;
      // Something else took the player, it was paused from the lock screen, or the song ended. A moment's grace while it starts.
      if (s.songId !== r.id || (!s.playing && !busy.current && Date.now() - started > 1500)) {
        on.current = false;
        setPlaying(false);
        return;
      }
      setPosition(s.position);
      setDuration(s.duration);
      const at = myTime(r, s.position);
      const l = loop.current;
      if (l && at >= l.end) AppleMusic!.seek(theirTime(r, l.start));
      else m.current.showAt(at);
    }, POLL);
    return () => clearInterval(timer);
  }, [playing]);

  // A reference that was removed or changed, and a song screen that closed, leave nothing playing.
  const id = reference?.id;
  useEffect(() => {
    if (!id) return;
    return () => {
      turn.current++;
      on.current = false;
      loop.current = null;
      setPlaying(false);
      setPosition(0);
      setDuration(0);
      if (AppleMusic?.playerState().songId === id) AppleMusic.stop();
    };
  }, [id]);

  return { available: canPlayOriginal, playing, switching, position, duration, flip, seek, pause };
}
