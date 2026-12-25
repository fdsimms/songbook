import { useEffect, useRef, useState } from 'react';
import type { Part, Sound } from '../../core/ear';
import { failureText } from '../../core/failure';
import { playSound, stopSound } from '../../state/earAudio';

/**
 * Plays a drill's sounds, and says which is sounding now by the name it was played under, from the moment it can be
 * heard until it has died away: the ring around Play, and the ball walking home. `lit` is the part of it sounding now
 * (`Sound.parts`): the step or the answer that lights up. Stops with the screen.
 */
export function useEarSound<Name extends string>(): {
  play: (name: Name, s: Sound) => void;
  /** What's sounding; `n` is different each time, for something that starts over when the same sound is played again. */
  sounding: { name: Name; n: number } | null;
  /** What was asked for and can't be heard yet: a sound is made the first time it's played. */
  making: Name | null;
  lit: Part | null;
  error: string | null;
} {
  const [sounding, setSounding] = useState<{ name: Name; n: number } | null>(null);
  const [making, setMaking] = useState<Name | null>(null);
  const [lit, setLit] = useState<Part | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  /** What's still to change as the sound goes on: each part lighting up and going out, and the end. */
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearTimers = () => timers.current.splice(0).forEach(clearTimeout);

  useEffect(
    () => () => {
      latest.current++;
      clearTimers();
      void stopSound();
    },
    [],
  );

  function play(name: Name, s: Sound) {
    const n = ++latest.current;
    clearTimers();
    setSounding(null);
    setMaking(() => name);
    setLit(null);
    setError(null);
    playSound(s).then(
      () => {
        // Another sound has taken its place, or the screen has gone.
        if (latest.current !== n) return;
        setMaking(null);
        setSounding({ name, n });
        const later = (seconds: number, change: () => void) => void timers.current.push(setTimeout(change, seconds * 1000));
        for (const part of s.parts ?? []) {
          if (part.at === 0) setLit(part);
          else later(part.at, () => setLit(part));
          later(part.at + part.length, () => setLit((now) => (now === part ? null : now)));
        }
        later(s.duration, () => setSounding(null));
      },
      (e: unknown) => {
        if (latest.current !== n) return;
        setMaking(null);
        setError(failureText("Couldn't play the sound.", e));
      },
    );
  }

  return { play, sounding, lit, making, error };
}
