import React, { useEffect, useRef } from 'react';
import { Pressable, Text } from 'react-native';
import { playedAlongText } from '../../core/listening';
import { useTakenOut } from '../../state/songRemoval';
import type { Transport } from '../../state/useTransport';
import { useAnnounced } from '../announce';
import { IconButton, pressDim } from '../kit';
import { Toast, useShownFor } from '../Toast';
import { dim, size, space, useColors, weight } from '../theme';
import { KeepButton, offerShown } from './HeardClip';
import { UNDO_SHOWN_MS } from './UndoToast';

/** How long the message that it was kept stays up (ms). */
const KEPT_MS = 8000;

/**
 * What was just played without Record pressed, said in a message: "You played along for 0:12." with Keep, where no
 * lane shows it (`inLane`: the Tracks tab, src/ui/song/HeardClip.tsx), and "Kept as Take 7 on a new track." after
 * Keep, with Undo while that's still the last thing done (`undoTop` is the step Undo would take back). They sit where
 * the other messages do and make way for them: an undo's (`step`), and the song being taken out of what was kept.
 */
export function HeardToasts({ songId, transport, inLane, bottom, step, undoTop, disabled, onKeep, onUndo }: { songId: string; transport: Transport; inLane: boolean; bottom: number; step: number | undefined; undoTop: unknown; disabled: boolean; onKeep: () => void; onUndo: () => void }) {
  const c = useColors();
  const { listening } = transport;
  const { kept, clearKept } = listening;
  const [undoing] = useShownFor(step, UNDO_SHOWN_MS);
  const takenOut = useTakenOut(songId);
  const offer = offerShown(transport);
  const offered = offer && !(inLane && offer.clip) ? offer : null;
  useAnnounced(offer ? playedAlongText(offer.seconds) : null);
  useAnnounced(kept?.text);

  // Kept is the last thing done until anything else is, or it's undone.
  const top = useRef<{ kept: unknown; step: unknown }>({ kept: null, step: null });
  if (kept && top.current.kept !== kept) top.current = { kept, step: undoTop };
  const past = !!kept && top.current.step !== undoTop;
  const over = past || !!takenOut || transport.mode === 'recording';
  useEffect(() => {
    if (!kept) return;
    if (over) return clearKept();
    const t = setTimeout(clearKept, KEPT_MS);
    return () => clearTimeout(t);
    // Its time starts when it's kept.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, over]);

  if (undoing || takenOut) return null;
  if (kept && !over) {
    return (
      <Toast bottom={bottom} onDismiss={clearKept}>
        <Text style={{ flex: 1, color: c.ink, fontSize: size.small }}>{kept.text}</Text>
        {kept.landed ? (
          <Pressable onPress={onUndo} disabled={disabled} accessibilityRole="button" accessibilityLabel="Undo" hitSlop={8} style={pressDim({ paddingVertical: space.sm, paddingHorizontal: space.xs, opacity: disabled ? dim.disabled : 1 })}>
            <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.bold }}>Undo</Text>
          </Pressable>
        ) : null}
        <IconButton icon="xmark" label="Dismiss" color={c.inkSoft} diameter={32} onPress={clearKept} fallback="×" />
      </Toast>
    );
  }
  if (!offered) return null;
  return (
    <Toast bottom={bottom} onDismiss={listening.dismiss}>
      <Text style={{ flex: 1, color: c.ink, fontSize: size.small }}>{playedAlongText(offered.seconds)}</Text>
      <KeepButton busy={listening.keeping} disabled={transport.busy && !listening.keeping} onPress={onKeep} />
      <IconButton icon="xmark" label="Dismiss what you just played" color={c.inkSoft} diameter={32} disabled={transport.busy} onPress={listening.dismiss} fallback="×" />
    </Toast>
  );
}
