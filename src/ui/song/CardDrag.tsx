import React, { useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { nearestPlace, type PlacedBox } from '../../core/order';
import { tap } from '../kit';
import { dim, radius, space, stroke, useColors } from '../theme';
import { useLift } from './useLift';

/**
 * Cards put in order by picking one up by its name and dropping it on another's place: a track's effects, two across
 * on a phone or side by side in the drawer (EffectChain.tsx). The rest stay where they are while one is moved, and
 * the place it would take is outlined, since cards of different sizes can't slide past each other tidily.
 */
export interface CardDrag {
  lifted: { id: string; dx: number; dy: number } | null;
  /** The card whose place it would take. */
  over: string | null;
  measured(id: string, box: PlacedBox): void;
  lift(id: string): void;
  move(dx: number, dy: number): void;
  drop(): void;
  cancel(): void;
}

/** `ids` are the cards in order; `onMove` gets the places one was dragged from and to, once it's let go somewhere else. */
export function useCardDrag(ids: readonly string[], onMove: (from: number, to: number) => void): CardDrag {
  const [state, setState] = useState<CardDrag['lifted']>(null);
  // Read when the finger lets go, which can be before the last move has drawn.
  const now = useRef<CardDrag['lifted']>(null);
  const boxes = useRef(new Map<string, PlacedBox>());
  const set = (next: CardDrag['lifted']) => {
    now.current = next;
    setState(next);
  };
  const landing = (at: CardDrag['lifted']): number => {
    if (!at) return -1;
    const from = ids.indexOf(at.id);
    const all = ids.map((id) => boxes.current.get(id));
    return from < 0 || all.some((b) => !b) ? from : nearestPlace(all as PlacedBox[], from, at.dx, at.dy);
  };
  const to = landing(state);
  return {
    lifted: state,
    over: state && to >= 0 && ids[to] !== state.id ? ids[to] : null,
    measured: (id, box) => void boxes.current.set(id, box),
    lift(id) {
      tap();
      set({ id, dx: 0, dy: 0 });
    },
    move: (dx, dy) => now.current && set({ ...now.current, dx, dy }),
    drop() {
      const at = now.current;
      const from = at ? ids.indexOf(at.id) : -1;
      const landed = landing(at);
      set(null);
      if (from >= 0 && landed >= 0 && landed !== from) onMove(from, landed);
    },
    cancel: () => set(null),
  };
}

/** One card's place among them. */
export function DragCard({ drag, id, style, children }: { drag: CardDrag; id: string; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const c = useColors();
  const at = drag.lifted?.id === id ? drag.lifted : null;
  return (
    <View
      onLayout={(e) => {
        const { x, y, width, height } = e.nativeEvent.layout;
        drag.measured(id, { x, y, w: width, h: height });
      }}
      style={[style, at ? { transform: [{ translateX: at.dx }, { translateY: at.dy }], zIndex: 2, opacity: 0.9 } : null]}
    >
      {children}
      {drag.over === id ? <View pointerEvents="none" style={{ position: 'absolute', left: -space.xs, right: -space.xs, top: -space.xs, bottom: -space.xs, borderRadius: radius.lg + space.xs, borderWidth: stroke.ring, borderColor: c.ink }} /> : null}
    </View>
  );
}

/** A card's name: a tap opens it, and a finger held on it picks the card up. VoiceOver moves it a place at a time instead (`onStep`). */
export function CardHandle({ drag, id, label, summary, open, onTap, onStep, children }: { drag: CardDrag; id: string; label: string; summary?: string; open?: boolean; onTap?: () => void; onStep: (by: -1 | 1) => void; children: React.ReactNode }) {
  const lift = useLift({
    onTap: () => onTap?.(),
    onLift: () => drag.lift(id),
    onMove: (at) => drag.move(at.dx, at.dy),
    onDrop: drag.drop,
    onCancel: drag.cancel,
  });
  return (
    <View
      {...lift.handlers}
      accessible
      accessibilityRole={onTap ? 'button' : undefined}
      accessibilityLabel={label}
      accessibilityHint={open ? undefined : summary}
      accessibilityState={onTap ? { expanded: !!open } : undefined}
      accessibilityActions={[...(onTap ? [{ name: 'activate' }] : []), { name: 'earlier', label: 'Play it earlier' }, { name: 'later', label: 'Play it later' }]}
      onAccessibilityAction={(e) => {
        const name = e.nativeEvent.actionName;
        if (name === 'activate') onTap?.();
        else onStep(name === 'earlier' ? -1 : 1);
      }}
      style={{ opacity: lift.pressed && !drag.lifted ? dim.pressed : 1, cursor: 'grab' as never }}
    >
      {children}
    </View>
  );
}
