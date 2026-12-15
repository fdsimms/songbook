import { createContext, useContext, useEffect, useRef } from 'react';

/**
 * Holds a scroll view still while something inside it is dragged. iOS hands a touch to the scroll
 * view as soon as the finger moves along the way the view scrolls, whatever is under the finger asks
 * for (`onPanResponderTerminationRequest` is never put to it), so a drag along that direction only
 * works with the scroll view switched off for as long as the finger is down.
 *
 * The Layers tab provides it: `down` is the page (the track panels scroll up and down), `across` the
 * timeline. A touch on a selected clip holds the timeline for as long as the finger is down. A panel
 * under or beside the timeline (PanelDock.tsx) scrolls on its own, so it provides its own `down`.
 */
export interface ScrollHolds {
  down(held: boolean): void;
  across(held: boolean): void;
}

export const ScrollHoldContext = createContext<ScrollHolds>({ down: () => undefined, across: () => undefined });

/**
 * `hold(true)` when a drag starts and `hold(false)` when it ends or is taken away. Lets go by itself
 * when what was being dragged leaves the screen mid-drag, so the page is never left unable to scroll.
 */
export function useScrollHold(which: keyof ScrollHolds): (held: boolean) => void {
  const holds = useContext(ScrollHoldContext);
  const latest = useRef(holds);
  latest.current = holds;
  const holding = useRef(false);
  const hold = useRef((held: boolean) => {
    if (holding.current === held) return;
    holding.current = held;
    latest.current[which](held);
  }).current;
  useEffect(() => () => hold(false), [hold]);
  return hold;
}

/**
 * The timeline's horizontal scroll, for something dragged that has to carry it along: a section lifted
 * to be moved scrolls the timeline when it nears an edge. `get` is where it is now (`x`), how wide the
 * view is and how far it can go (`max`); `to` scrolls there at once.
 */
export interface TimelineScroll {
  get(): { x: number; viewW: number; max: number };
  to(x: number): void;
}

export const TimelineScrollContext = createContext<TimelineScroll>({ get: () => ({ x: 0, viewW: 0, max: 0 }), to: () => undefined });

export function useTimelineScroll(): TimelineScroll {
  return useContext(TimelineScrollContext);
}
