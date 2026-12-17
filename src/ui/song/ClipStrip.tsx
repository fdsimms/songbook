import React from 'react';
import { View } from 'react-native';
import { newId } from '../../core/id';
import { laidOver } from '../../core/overlap';
import { removeClip, replaceClipWith } from '../../core/song';
import { duplicateClip, splitClip } from '../../core/timeline';
import type { Clip } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Button } from '../kit';
import { space } from '../theme';

/** The open clip cut in two at `at`: the playhead, or a line drawn through it (nothing when `at` isn't inside it). The first part keeps the clip's id, so it stays open. */
export function splitClipAt(change: Change, clip: Clip, at: number) {
  const parts = splitClip(clip, at, newId());
  if (parts) change((s) => replaceClipWith(s, clip.id, parts, new Date()), { now: true });
}

/** A copy of the clip right after it, in the same track, laid over whatever is there (`laidOver`). Returns the copy's id so it can be opened. */
export function duplicateOpenClip(change: Change, clip: Clip): string {
  const copy = duplicateClip(clip, newId());
  change((s) => laidOver(replaceClipWith(s, clip.id, [clip, copy], new Date()), [copy.id], newId), { now: true });
  return copy.id;
}

export function deleteClip(change: Change, clip: Clip) {
  change((s) => removeClip(s, clip.id, new Date()), { now: true });
}

/**
 * What can be done to the open clip, in one fixed place above the timeline while a clip is open: Split (at the playhead), Duplicate (a copy right after it), Copy (onto the clipboard, to paste elsewhere), Delete and Loop (a section as long as the clip, played round and round),
 * then Settings (the clip's panel, which a tap on the clip doesn't open) and Select (picking several clips, `ClipsStrip`), and Done last, which puts the clip away so Share and AirPlay come back.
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
  settingsOpen,
  onSettings,
  onCopy,
  onPickSeveral,
  made,
  onDone,
  iconsOnly,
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
  /** The clip's panel is showing. */
  settingsOpen: boolean;
  /** Opens or puts away the clip's panel; none where the panel is always shown (a roomy window's inspector). */
  onSettings?: () => void;
  /** Puts the clip on the clipboard (src/core/clipboard.ts); none for a clip that can't be pasted (a Drums or note track's). */
  onCopy?: () => void;
  /** Starts picking several clips, with this one picked; none for a clip that can't be (a Drums or note track's). */
  onPickSeveral?: () => void;
  /** For a Drums or note track's clip, which is a window onto what its beats or notes make: `edit` names the button that opens them (Edit beats), and `onlyClip` is that the track has no other clip, which it keeps (Delete is off). It can't be duplicated or copied. */
  made?: { edit: string; onEdit: () => void; onlyClip: boolean };
  /** Puts the clip away (nothing open), which brings the toolbar's usual buttons back. */
  onDone: () => void;
  /** Round icons without their words, pushing `children` to the row's end: a phone's one-row toolbar (`TracksChrome.oneRowToolbar`). */
  iconsOnly?: boolean;
  /** Goes after Delete, wrapping to the next line when the width runs out (the playhead steps). */
  children?: React.ReactNode;
}) {
  const canSplit = !!splitClip(clip, position, 'x');
  const words = !iconsOnly;
  return (
    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
      <Button title={words ? 'Split' : undefined} icon="scissors" small accessibilityLabel="Split the clip at the playhead" disabled={disabled || !canSplit} onPress={() => splitClipAt(change, clip, position)} />
      {made ? null : <Button title={words ? 'Duplicate' : undefined} icon="plus.square.on.square" small accessibilityLabel="Duplicate the clip" disabled={disabled} onPress={() => onOpen(duplicateOpenClip(change, clip))} />}
      {made ? <Button title={words ? made.edit : undefined} icon="square.and.pencil" small accessibilityLabel={`${made.edit} for this track`} onPress={made.onEdit} /> : null}
      {onCopy ? <Button title={words ? 'Copy' : undefined} icon="doc.on.doc" small accessibilityLabel="Copy the clip" onPress={onCopy} /> : null}
      <Button
        title={words ? (looping ? 'Stop loop' : 'Loop') : undefined}
        icon="repeat"
        small
        kind={looping ? 'primary' : 'secondary'}
        disabled={loopDisabled}
        accessibilityLabel={looping ? 'Stop looping this clip' : 'Loop this clip'}
        onPress={() => onLoop(!looping)}
      />
      <Button
        title={words ? 'Delete' : undefined}
        icon="trash"
        kind="danger"
        small
        accessibilityLabel="Delete the clip"
        disabled={disabled || !!made?.onlyClip}
        onPress={() => {
          deleteClip(change, clip);
          onOpen(null);
        }}
      />
      {onSettings ? (
        <Button
          title={words ? 'Settings' : undefined}
          icon="slider.horizontal.3"
          small
          kind={settingsOpen ? 'primary' : 'secondary'}
          accessibilityLabel={settingsOpen ? "Hide the clip's settings" : "Show the clip's settings"}
          onPress={onSettings}
        />
      ) : null}
      {onPickSeveral ? <Button title={words ? 'Select' : undefined} icon="checkmark.circle" small accessibilityLabel="Select several clips" onPress={onPickSeveral} /> : null}
      {words ? children : null}
      <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {words ? null : children}
        <Button title={words ? 'Done' : undefined} icon="xmark" kind="primary" small accessibilityLabel="Done with the clip" onPress={onDone} />
      </View>
    </View>
  );
}
