import React from 'react';
import { View } from 'react-native';
import { newId } from '../../core/id';
import { removeClip, replaceClipWith } from '../../core/song';
import { duplicateClip, splitClip } from '../../core/timeline';
import type { Clip } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Button } from '../kit';
import { space } from '../theme';

/** The open clip cut in two at the playhead (nothing when the playhead isn't inside it). */
export function splitAtPlayhead(change: Change, clip: Clip, position: number) {
  const parts = splitClip(clip, position, newId());
  if (parts) change((s) => replaceClipWith(s, clip.id, parts, new Date()), { now: true });
}

/** A copy of the clip right after it, in the same track. Returns the copy's id so it can be opened. */
export function duplicateOpenClip(change: Change, clip: Clip): string {
  const copy = duplicateClip(clip, newId());
  change((s) => replaceClipWith(s, clip.id, [clip, copy], new Date()), { now: true });
  return copy.id;
}

export function deleteClip(change: Change, clip: Clip) {
  change((s) => removeClip(s, clip.id, new Date()), { now: true });
}

/**
 * What can be done to the open clip, in one fixed place above the timeline while a clip is open: Split (at the playhead), Copy (a duplicate right after it), Delete and Loop (a section as long as the clip, played round and round).
 */
export function ClipStrip({
  clip,
  position,
  change,
  onOpen,
  disabled,
  looping,
  onLoop,
  loopDisabled,
  children,
}: {
  clip: Clip;
  position: number;
  change: Change;
  /** Opens another clip (the copy) or, with null, none (after Delete). */
  onOpen: (id: string | null) => void;
  disabled: boolean;
  /** This clip is what Play goes round on. */
  looping: boolean;
  onLoop: (on: boolean) => void;
  /** Looping can't be switched while a recording or a take plays; unlike the rest, it can while the song plays. */
  loopDisabled: boolean;
  /** Goes after Delete, wrapping to the next line when the width runs out (the playhead steps). */
  children?: React.ReactNode;
}) {
  const canSplit = !!splitClip(clip, position, 'x');
  return (
    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
      <Button title="Split" icon="scissors" small disabled={disabled || !canSplit} onPress={() => splitAtPlayhead(change, clip, position)} />
      <Button title="Copy" icon="plus.square.on.square" small disabled={disabled} onPress={() => onOpen(duplicateOpenClip(change, clip))} />
      <Button
        title={looping ? 'Stop loop' : 'Loop'}
        icon="repeat"
        small
        kind={looping ? 'primary' : 'secondary'}
        disabled={loopDisabled}
        accessibilityLabel={looping ? 'Stop looping this clip' : 'Loop this clip'}
        onPress={() => onLoop(!looping)}
      />
      <Button
        title="Delete"
        icon="trash"
        kind="danger"
        small
        disabled={disabled}
        onPress={() => {
          deleteClip(change, clip);
          onOpen(null);
        }}
      />
      {children}
    </View>
  );
}
