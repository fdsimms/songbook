import React, { useMemo, useRef } from 'react';
import { PanResponder, View, type ViewStyle } from 'react-native';
import { DRAG_SLOP } from '../../core/noteEntry';

/**
 * One note's block on the Notes editor's rows (NotesEditor.tsx), a tap to pick it or a drag to move it.
 * What a drag does is `dragNote` (src/core/notes.ts); this only reports where the finger is.
 *
 * Like the piano roll's notes (NotePianoRoll.tsx), a touch that starts on a note is the note's, and
 * `onHold` tells the roll to hold its sideways scroll still until it's let go, since iOS hands a
 * touch along the scroll's direction to the scroll view whatever is under the finger.
 */
export function DraggableNote({
  label,
  picked,
  style,
  onHold,
  onTap,
  onDrag,
  onDrop,
}: {
  label: string;
  picked: boolean;
  style: ViewStyle;
  /** A touch started (true) or ended (false). */
  onHold: (held: boolean) => void;
  /** A touch let go without having moved. */
  onTap: () => void;
  /** The finger has moved this far from where it started, in points. */
  onDrag: (dx: number, dy: number) => void;
  /** The finger was let go after a drag, this far from where it started. */
  onDrop: (dx: number, dy: number) => void;
}) {
  const latest = useRef({ onHold, onTap, onDrag, onDrop });
  latest.current = { onHold, onTap, onDrag, onDrop };
  const moved = useRef(false);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          moved.current = false;
          latest.current.onHold(true);
        },
        onPanResponderMove: (_e, s) => {
          if (!moved.current && Math.hypot(s.dx, s.dy) < DRAG_SLOP) return;
          moved.current = true;
          latest.current.onDrag(s.dx, s.dy);
        },
        onPanResponderRelease: (_e, s) => {
          latest.current.onHold(false);
          if (moved.current) latest.current.onDrop(s.dx, s.dy);
          else latest.current.onTap();
        },
        onPanResponderTerminate: () => {
          latest.current.onHold(false);
          // Let go as if it hadn't moved: nothing is changed.
          if (moved.current) latest.current.onDrop(0, 0);
        },
      }),
    [],
  );
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: picked }}
      onAccessibilityTap={() => latest.current.onTap()}
      style={style}
    />
  );
}
