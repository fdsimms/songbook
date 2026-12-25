import { useEffect, useRef, useState } from 'react';
import type { Sound } from '../../core/ear';
import { failureText } from '../../core/failure';
import { playSound, stopSound } from '../../state/earAudio';

/**
 * Plays a drill's sounds, and says which is sounding now by the name it was played under, from the moment it can be
 * heard until it has died away: the ring around Play, and the ball walking home. Stops with the screen.
 */
export function useEarSound<Name extends string>(): {
  play: (name: Name, s: Sound) => void;
  /** What's sounding; `n` is different each time, for something that starts over when the same sound is played again. */
  sounding: { name: Name; n: number } | null;
  /** What was asked for and can't be heard yet: a sound is made the first time it's played. */
  making: Name | null;
  error: string | null;
} {
  const [sounding, setSounding] = useState<{ name: Name; n: number } | null>(null);
  const [making, setMaking] = useState<Name | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const over = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      latest.current++;
      clearTimeout(over.current);
      void stopSound();
    },
    [],
  );

  function play(name: Name, s: Sound) {
    const n = ++latest.current;
    clearTimeout(over.current);
    setSounding(null);
    setMaking(() => name);
    setError(null);
    playSound(s).then(
      () => {
        // Another sound has taken its place, or the screen has gone.
        if (latest.current !== n) return;
        setMaking(null);
        setSounding({ name, n });
        over.current = setTimeout(() => setSounding(null), s.duration * 1000);
      },
      (e: unknown) => {
        if (latest.current !== n) return;
        setMaking(null);
        setError(failureText("Couldn't play the sound.", e));
      },
    );
  }

  return { play, sounding, making, error };
}
