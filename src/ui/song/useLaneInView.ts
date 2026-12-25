import { useCallback, useEffect, useRef, useState } from 'react';

/** How much of a lane can be past the edge of the page before it counts as out of view, in points. */
const SLACK = 8;

/**
 * Whether a lane of the Tracks page can be seen, told to `onShown` as the page scrolls or changes size: what was just played
 * is offered in its lane, and in a message while that's scrolled away (src/ui/song/HeardToasts.tsx). `lane` says where it is on
 * the page when it's asked, or null while there is none. Back at false when the pane goes.
 */
export function useLaneInView(lane: () => { top: number; height: number } | null, onShown: (shown: boolean) => void): { scrolled: (y: number) => void; sized: (height: number) => void } {
  const latest = useRef(lane);
  latest.current = lane;
  const page = useRef({ y: 0, height: 0 });
  const [shown, setShown] = useState(false);
  const look = useCallback(() => {
    const at = latest.current();
    const { y, height } = page.current;
    setShown(!!at && at.top >= y - SLACK && at.top + at.height <= y + height + SLACK);
  }, []);
  // The rows above it can grow, shrink or go with any change to the song.
  useEffect(look);
  useEffect(() => onShown(shown), [onShown, shown]);
  useEffect(() => () => onShown(false), [onShown]);
  return {
    scrolled: (y) => {
      page.current.y = y;
      look();
    },
    sized: (height) => {
      page.current.height = height;
      look();
    },
  };
}
