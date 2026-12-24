import React, { useEffect, useRef } from 'react';
import { Pressable, Text } from 'react-native';
import { dismissTakenOut, undoTakenOut, useTakenOut } from '../../state/songRemoval';
import type { Change } from '../../state/useSong';
import { useAnnounced } from '../announce';
import { IconButton, pressDim } from '../kit';
import { Toast } from '../Toast';
import { dim, size, space, useColors, weight } from '../theme';

/**
 * "The song was taken out of Take 7." after a recording made over the speaker (src/state/songRemoval.ts), with Undo to
 * have the recording back as the microphone heard it. It sits where `UndoToast` does and makes way for it: `step` is the
 * undo or redo that one is showing. `recording` keeps VoiceOver from saying it into the next recording.
 */
export function TakenOutToast({ songId, step, bottom, disabled, recording, change }: { songId: string; step: number | undefined; bottom: number; disabled: boolean; recording: boolean; change: Change }) {
  const c = useColors();
  const said = useTakenOut(songId);
  useAnnounced(recording ? null : said?.text);
  const before = useRef(step);
  useEffect(() => {
    if (before.current !== step) dismissTakenOut();
    before.current = step;
  }, [step]);
  if (!said) return null;
  const { text, swaps } = said;
  return (
    <Toast bottom={bottom} onDismiss={dismissTakenOut}>
      <Text style={{ flex: 1, color: c.ink, fontSize: size.small }}>{text}</Text>
      {swaps ? (
        <Pressable onPress={() => undoTakenOut(swaps, change)} disabled={disabled} accessibilityRole="button" accessibilityLabel="Undo" hitSlop={8} style={pressDim({ paddingVertical: space.sm, paddingHorizontal: space.xs, opacity: disabled ? dim.disabled : 1 })}>
          <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.bold }}>Undo</Text>
        </Pressable>
      ) : null}
      <IconButton icon="xmark" label="Dismiss" color={c.inkSoft} diameter={32} onPress={dismissTakenOut} fallback="×" />
    </Toast>
  );
}
