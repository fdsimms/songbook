import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { StepDone } from '../../state/useSong';
import { useAnnounced } from '../announce';
import { IconButton, pressDim } from '../kit';
import { Toast, useShownFor } from '../Toast';
import { dim, size, space, useColors, weight } from '../theme';

/** How long the toast stays up after an undo or redo (ms). */
export const UNDO_SHOWN_MS = 4000;

/**
 * Says what an undo or redo just did ("Undid" over "Moved a clip on Track 1"), with a button that
 * reverses it again. `step` is useSong's `lastStep`, whose `n` is new for each one, so a second undo
 * straight after the first restarts the timer. `bottom` is how far above the screen's bottom it sits,
 * which clears the transport. It goes away on its own, by the X, or by swiping it sideways or down.
 */
export function UndoToast({ step, bottom, disabled, onUndo, onRedo }: { step: StepDone | null; bottom: number; disabled: boolean; onUndo: () => void; onRedo: () => void }) {
  const c = useColors();
  const [shown, hide] = useShownFor(step?.n, UNDO_SHOWN_MS);
  useAnnounced(step ? `${step.kind === 'undo' ? 'Undid' : 'Redid'} ${step.what}` : null, step?.n);
  if (!step || !shown) return null;
  const undone = step.kind === 'undo';
  return (
    <Toast bottom={bottom} onDismiss={hide}>
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.bold }}>{undone ? 'Undid' : 'Redid'}</Text>
        <Text style={{ color: c.ink, fontSize: size.small }}>{step.what}</Text>
      </View>
      <Pressable onPress={undone ? onRedo : onUndo} disabled={disabled} accessibilityRole="button" accessibilityLabel={undone ? 'Redo' : 'Undo'} hitSlop={8} style={pressDim({ paddingVertical: space.sm, paddingHorizontal: space.xs, opacity: disabled ? dim.disabled : 1 })}>
        <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.bold }}>{undone ? 'Redo' : 'Undo'}</Text>
      </Pressable>
      <IconButton icon="xmark" label="Dismiss" color={c.inkSoft} diameter={32} onPress={hide} fallback="×" />
    </Toast>
  );
}
