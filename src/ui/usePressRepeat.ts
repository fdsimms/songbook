import { useEffect, useMemo, useRef } from 'react';

/** How long a button is held before it repeats, and how often it does then. */
const WAIT_MS = 380;
const EVERY_MS = 60;

/**
 * A button that goes on doing what it does while it's held down (− and + on an exact time). `press` is what one press
 * does as the screen is now, or null for a button that doesn't repeat; `held` says whether the press now ending
 * repeated, so letting go doesn't do it once more.
 */
export function usePressRepeat(press: (() => void) | null): { start: () => void; stop: () => void; held: () => boolean } {
  const latest = useRef(press);
  latest.current = press;
  const repeat = useMemo(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let repeated = false;
    const stop = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const again = () => {
      if (!latest.current) return stop();
      repeated = true;
      latest.current();
      timer = setTimeout(again, EVERY_MS);
    };
    return {
      start: () => {
        stop();
        repeated = false;
        if (latest.current) timer = setTimeout(again, WAIT_MS);
      },
      stop,
      held: () => repeated,
    };
  }, []);
  useEffect(() => repeat.stop, [repeat]);
  return repeat;
}
