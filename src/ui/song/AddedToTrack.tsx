import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { takeToNewTrack } from '../../core/song';
import type { Take } from '../../core/types';
import type { Change } from '../../state/useSong';
import { useAnnounced } from '../announce';
import { IconButton, pressDim } from '../kit';
import { Toast, useShownFor } from '../Toast';
import { size, space, useColors, weight } from '../theme';

/** How long it stays up (ms): longer than an undo's, since it's also the way to the track. */
const SHOWN_MS = 6000;

/** The take just put on a track, and the clip it became. */
interface Added {
  name: string;
  clip: string;
  n: number;
}

/** Add to a track, on a take: puts it on one of its own, and keeps what `AddedToTrack` says about it. */
export function useAddToTrack(change: Change): { added: Added | null; addToTrack: (take: Take) => void } {
  const [added, setAdded] = useState<Added | null>(null);
  const addToTrack = (take: Take) => {
    let clip: string | undefined;
    change(
      (s) => {
        const next = takeToNewTrack(s, take.id, new Date());
        clip = next === s ? undefined : next.tracks[next.tracks.length - 1]?.clips[0]?.id;
        return next;
      },
      { now: true },
    );
    const at = clip;
    if (at) setAdded((a) => ({ name: take.name, clip: at, n: (a?.n ?? 0) + 1 }));
  };
  return { added, addToTrack };
}

/** Says where a take went when it was added to a track, since it leaves the takes that are on none, with a way to it. Sits just above whatever follows it in the pane. */
export function AddedToTrack({ added, onShow }: { added: Added | null; onShow: (clip: string) => void }) {
  const c = useColors();
  const [shown, hide] = useShownFor(added?.n, SHOWN_MS);
  const text = added ? `${added.name} is on a new track.` : null;
  useAnnounced(text, added?.n);
  if (!added || !shown) return null;
  return (
    <View collapsable={false} pointerEvents="box-none" style={{ height: 0, zIndex: 1 }}>
      <Toast bottom={space.sm} onDismiss={hide}>
        <Text style={{ flex: 1, color: c.ink, fontSize: size.small }}>{text}</Text>
        <Pressable
          onPress={() => {
            hide();
            onShow(added.clip);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Show ${added.name} on the Tracks tab`}
          hitSlop={8}
          style={pressDim({ paddingVertical: space.sm, paddingHorizontal: space.xs })}
        >
          <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.bold }}>Show</Text>
        </Pressable>
        <IconButton icon="xmark" label="Dismiss" color={c.inkSoft} diameter={32} onPress={hide} fallback="×" />
      </Toast>
    </View>
  );
}
