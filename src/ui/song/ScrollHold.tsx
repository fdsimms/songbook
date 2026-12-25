import React, { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Animated, type ScrollViewInstance, type ScrollViewProps } from 'react-native';
import { SettledScrollView } from '../SettledScrollView';

/**
 * Holds a scroll view still while something inside it is dragged. iOS hands a touch to the scroll
 * view as soon as the finger moves along the way the view scrolls, whatever is under the finger asks
 * for (`onPanResponderTerminationRequest` is never put to it), so a drag along that direction only
 * works with the scroll view switched off for as long as the finger is down.
 *
 * The Layers tab provides it: `down` is the page (the track panels scroll up and down), `across` the
 * timeline, or the mixer's strips (Mixer.tsx provides its own). A touch on a selected clip holds the timeline for as long as the finger is down. A panel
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
/** How many holders are holding each way, per provider's `holds`. */
const holders = new WeakMap<ScrollHolds, { down: number; across: number }>();

export function useScrollHold(which: keyof ScrollHolds): (held: boolean) => void {
  const holds = useContext(ScrollHoldContext);
  const latest = useRef(holds);
  latest.current = holds;
  const holding = useRef(false);
  const hold = useRef((held: boolean) => {
    if (holding.current === held) return;
    holding.current = held;
    // Several faders can be held at once (a finger on each): the scroll view is let go when the last one lets go.
    let counts = holders.get(latest.current);
    if (!counts) holders.set(latest.current, (counts = { down: 0, across: 0 }));
    const before = counts[which];
    counts[which] = Math.max(0, before + (held ? 1 : -1));
    if (held ? before === 0 : counts[which] === 0) latest.current[which](held);
  }).current;
  useEffect(() => () => hold(false), [hold]);
  return hold;
}

/**
 * Whether a scroll view is held, kept outside React state. A hold lands as a finger touches down and a
 * drag can follow at once, while iOS starts scrolling the moment the finger has moved a few points. Held
 * in the state of the screen around it, every hold re-rendered that whole screen before the scroll view
 * heard it, and a quick drag scrolled first. `HeldScrollView` reads the flag itself, so a hold re-renders
 * only the scroll view, whose contents are passed in unchanged and so aren't drawn again.
 */
export interface HoldFlag {
  set(held: boolean): void;
  get(): boolean;
  subscribe(listener: () => void): () => void;
}

export function useHoldFlag(): HoldFlag {
  return useMemo(() => {
    let held = false;
    const listeners = new Set<() => void>();
    return {
      set(next: boolean) {
        if (held === next) return;
        held = next;
        for (const l of listeners) l();
      },
      get: () => held,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    };
  }, []);
}

/** A scroll view that stops scrolling while `flag` is held, and while `enabled` is false. */
export function HeldScrollView({ flag, enabled = true, ref, ...props }: Omit<ScrollViewProps, 'scrollEnabled'> & { flag: HoldFlag; enabled?: boolean; ref?: React.Ref<ScrollViewInstance> }) {
  const held = useSyncExternalStore(flag.subscribe, flag.get);
  return <SettledScrollView ref={ref} {...props} scrollEnabled={enabled && !held} />;
}

/** A scroll view on its own round knobs or sliders, which hold it still while they're turned. */
export function KnobScrollView(props: Omit<ScrollViewProps, 'scrollEnabled'>) {
  const flag = useHoldFlag();
  const holds = useMemo<ScrollHolds>(() => ({ down: (h) => flag.set(h), across: () => undefined }), [flag]);
  return (
    <ScrollHoldContext.Provider value={holds}>
      <HeldScrollView flag={flag} {...props} />
    </ScrollHoldContext.Provider>
  );
}

/** `HeldScrollView` whose `onScroll` is an `Animated.event`, so what moves with it is moved in the same frame (the bar numbers over the piano roll). */
export function HeldAnimatedScrollView({ flag, ref, ...props }: Omit<React.ComponentProps<typeof Animated.ScrollView>, 'scrollEnabled' | 'ref'> & { flag: HoldFlag; ref?: React.Ref<ScrollViewInstance> }) {
  const held = useSyncExternalStore(flag.subscribe, flag.get);
  return <Animated.ScrollView ref={ref as never} {...props} scrollEnabled={!held} />;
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
