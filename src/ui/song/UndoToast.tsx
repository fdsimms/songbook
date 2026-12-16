import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { StepDone } from '../../state/useSong';
import { IconButton } from '../kit';
import { SwipeDismiss } from '../SwipeDismiss';
import { radius, size, space, useColors, weight } from '../theme';

/** How long the toast stays up after an undo or redo (ms). */
const SHOWN_MS = 4000;

/**
 * Says what an undo or redo just did ("Undid" over "Moved a clip on Track 1"), with a button that
 * reverses it again. `step` is useSong's `lastStep`, whose `n` is new for each one, so a second undo
 * straight after the first restarts the timer. `bottom` is how far above the screen's bottom it sits,
 * which clears the transport. It goes away on its own, by the X, or by swiping it sideways or down.
 */
export function UndoToast({ step, bottom, disabled, onUndo, onRedo }: { step: StepDone | null; bottom: number; disabled: boolean; onUndo: () => void; onRedo: () => void }) {
  const c = useColors();
  const [shown, setShown] = useState(false);
  const n = step?.n;
  useEffect(() => {
    if (n === undefined) return;
    setShown(true);
    const t = setTimeout(() => setShown(false), SHOWN_MS);
    return () => clearTimeout(t);
  }, [n]);
  if (!step || !shown) return null;
  const undone = step.kind === 'undo';
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: space.lg, right: space.lg, bottom, alignItems: 'center' }}>
      <SwipeDismiss onDismiss={() => setShown(false)}>
      <View
        accessibilityLiveRegion="polite"
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, maxWidth: 520, width: '100%', paddingVertical: space.sm, paddingLeft: space.lg, paddingRight: space.sm, borderRadius: radius.md, backgroundColor: c.raised, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.bold }}>{undone ? 'Undid' : 'Redid'}</Text>
          <Text style={{ color: c.ink, fontSize: size.small }}>{step.what}</Text>
        </View>
        <Pressable onPress={undone ? onRedo : onUndo} disabled={disabled} accessibilityRole="button" accessibilityLabel={undone ? 'Redo' : 'Undo'} hitSlop={8} style={{ paddingVertical: space.sm, paddingHorizontal: space.xs, opacity: disabled ? 0.4 : 1 }}>
          <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.bold }}>{undone ? 'Redo' : 'Undo'}</Text>
        </Pressable>
        <IconButton icon="xmark" label="Dismiss" color={c.inkSoft} diameter={32} onPress={() => setShown(false)} fallback="×" />
      </View>
      </SwipeDismiss>
    </View>
  );
}
