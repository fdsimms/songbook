import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder } from 'react-native';
import { useScrollHold } from './ScrollHold';

/** How long a finger is held still before what's under it is picked up, and how far it can stray before then. */
const LIFT_MS = 250;
const MOVE_SLOP = 10;

/** Where the finger is in the window, and how far it has gone since it landed. */
export interface LiftAt {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface LiftHandlers {
  onTap: () => void;
  onLift: (at: LiftAt) => void;
  onMove: (at: LiftAt) => void;
  onDrop: () => void;
  /** The touch was taken away, or what was held left the screen. */
  onCancel: () => void;
}

/**
 * Something a tap opens and a finger held on it picks up to drag: a track's name in the mixer (SendDrag.tsx), an
 * effect's card (CardDrag.tsx). Picking it up holds the page and the row it's in still (ScrollHold.tsx), so the drag
 * isn't taken over as a scroll; a finger that moves before then is a scroll, and is let go.
 */
export function useLift(handlers: LiftHandlers) {
  const holdDown = useScrollHold('down');
  const holdAcross = useScrollHold('across');
  const [pressed, setPressed] = useState(false);
  const latest = useRef(handlers);
  latest.current = handlers;
  const gesture = useRef({ timer: null as ReturnType<typeof setTimeout> | null, lifted: false, last: { x: 0, y: 0, dx: 0, dy: 0 } });
  const responder = useMemo(() => {
    const g = gesture.current;
    const clear = () => {
      if (g.timer) clearTimeout(g.timer);
      g.timer = null;
    };
    const end = () => {
      clear();
      g.lifted = false;
      holdDown(false);
      holdAcross(false);
      setPressed(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => !g.lifted,
      onPanResponderGrant: (e) => {
        g.lifted = false;
        g.last = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, dx: 0, dy: 0 };
        setPressed(true);
        clear();
        g.timer = setTimeout(() => {
          g.timer = null;
          g.lifted = true;
          holdDown(true);
          holdAcross(true);
          latest.current.onLift(g.last);
        }, LIFT_MS);
      },
      onPanResponderMove: (_e, s) => {
        g.last = { x: s.moveX, y: s.moveY, dx: s.dx, dy: s.dy };
        if (g.lifted) latest.current.onMove(g.last);
        else if (Math.hypot(s.dx, s.dy) > MOVE_SLOP) clear();
      },
      onPanResponderRelease: (_e, s) => {
        const wasLifted = g.lifted;
        end();
        if (wasLifted) latest.current.onDrop();
        else if (Math.hypot(s.dx, s.dy) <= MOVE_SLOP) latest.current.onTap();
      },
      onPanResponderTerminate: () => {
        const wasLifted = g.lifted;
        end();
        if (wasLifted) latest.current.onCancel();
      },
    });
  }, [holdDown, holdAcross]);
  useEffect(
    () => () => {
      if (gesture.current.timer) clearTimeout(gesture.current.timer);
      if (gesture.current.lifted) latest.current.onCancel();
    },
    [],
  );
  return { pressed, handlers: responder.panHandlers };
}
