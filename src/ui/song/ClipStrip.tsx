import React from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { fitClipButtons, type ClipAction } from '../../core/clipButtons';
import { newId } from '../../core/id';
import { removeClip, replaceClipWith } from '../../core/song';
import { splitClip } from '../../core/timeline';
import type { Clip } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Button, SMALL_BUTTON } from '../kit';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { space, useColors } from '../theme';
import { duplicateOneClip } from './clipEdits';

/** The open clip cut in two at `at`: the playhead, or a line drawn through it (nothing when `at` isn't inside it). The first part keeps the clip's id, so it stays open. */
export function splitClipAt(change: Change, clip: Clip, at: number) {
  const parts = splitClip(clip, at, newId());
  if (parts) change((s) => replaceClipWith(s, clip.id, parts, new Date()), { now: true });
}

export function deleteClip(change: Change, clip: Clip) {
  change((s) => removeClip(s, clip.id, new Date()), { now: true });
}

/**
 * What can be done to the open clip, in one fixed place above the timeline while a clip is open: Split (at the playhead), Duplicate (a copy right after it), Copy (onto the clipboard, to paste elsewhere), Delete and Loop (a section as long as the clip, played round and round),
 * then Settings (the clip's panel, which a tap on the clip doesn't open) and Select (picking several clips, `ClipsStrip`), and Done last, which puts the clip away so Share and AirPlay come back.
 * On a phone they're round icons in one row, with More holding what doesn't fit (`fitClipButtons`).
 */
export function ClipStrip({
  clip,
  position,
  change,
  lines,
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
  width,
  onLayout,
  children,
}: {
  clip: Clip;
  position: number;
  change: Change;
  /** Whether a copy takes what the lines do over the clip along (`Settings.linesFollowClips`). */
  lines: boolean;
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
  /** How wide the row is, which says how many round icons fit, and what hears it when that changes. */
  width: number;
  onLayout: (e: LayoutChangeEvent) => void;
  /** Goes after Delete, wrapping to the next line when the width runs out (the playhead steps). */
  children?: React.ReactNode;
}) {
  const c = useColors();
  const canSplit = !!splitClip(clip, position, 'x');
  const actions: (ClipButton | null)[] = [
    { id: 'split', title: 'Split', icon: 'scissors', label: 'Split the clip at the playhead', disabled: disabled || !canSplit, onPress: () => splitClipAt(change, clip, position) },
    made ? null : { id: 'duplicate', title: 'Duplicate', icon: 'plus.square.on.square', label: 'Duplicate the clip', disabled, onPress: () => onOpen(duplicateOneClip(change, clip, lines)) },
    made ? { id: 'edit', title: made.edit, icon: 'square.and.pencil', label: `${made.edit} for this track`, onPress: made.onEdit } : null,
    onCopy ? { id: 'copy', title: 'Copy', icon: 'doc.on.doc', label: 'Copy the clip', onPress: onCopy } : null,
    { id: 'loop', title: 'Loop', icon: 'repeat', label: looping ? 'Stop looping this clip' : 'Loop this clip', on: looping, disabled: loopDisabled, onPress: () => onLoop(!looping) },
    {
      id: 'delete',
      title: 'Delete',
      icon: 'trash',
      label: 'Delete the clip',
      danger: true,
      disabled: disabled || !!made?.onlyClip,
      onPress: () => {
        deleteClip(change, clip);
        onOpen(null);
      },
    },
    onSettings ? { id: 'settings', title: 'Settings', icon: 'slider.horizontal.3', label: settingsOpen ? "Hide the clip's settings" : "Show the clip's settings", on: settingsOpen, onPress: onSettings } : null,
    // In More there's no row of clip buttons around it to say what it selects.
    onPickSeveral ? { id: 'select', title: 'Select', menuTitle: 'Select several clips', icon: 'checkmark.circle', label: 'Select several clips', onPress: onPickSeveral } : null,
  ];
  const buttons = actions.filter((a) => a !== null);
  const words = !iconsOnly;
  const { shown, more } = words ? { shown: buttons.map((b) => b.id), more: [] } : fitClipButtons(buttons.map((b) => b.id), width, SMALL_BUTTON, space.sm);
  return (
    // Never a second row of round icons, even for the moment before the row's new width is known.
    <View onLayout={onLayout} style={{ flex: 1, flexDirection: 'row', flexWrap: words ? 'wrap' : 'nowrap', alignItems: 'center', gap: space.sm }}>
      {buttons.filter((b) => shown.includes(b.id)).map((b) => (
        <Button key={b.id} title={words ? b.title : undefined} icon={b.icon} kind={b.danger ? 'danger' : undefined} small on={b.on} accessibilityLabel={b.label} disabled={b.disabled} onPress={b.onPress} />
      ))}
      {more.length > 0 ? (
        <MoreMenu
          label="More for this clip"
          icon="ellipsis"
          color={c.ink}
          background={c.fill}
          diameter={SMALL_BUTTON}
          items={buttons.filter((b) => more.includes(b.id)).map((b): MenuItem => ({ title: b.menuTitle ?? b.title, icon: b.icon, disabled: b.disabled, destructive: b.danger, checked: b.on, onPress: b.onPress }))}
        />
      ) : null}
      {words ? children : null}
      <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {words ? null : children}
        <Button title={words ? 'Done' : undefined} icon="xmark" kind="primary" small accessibilityLabel="Done with the clip" onPress={onDone} />
      </View>
    </View>
  );
}

/** One of the row's buttons, or its line in More. */
interface ClipButton {
  id: ClipAction;
  title: string;
  /** Its line in More, where `title` alone doesn't say enough. */
  menuTitle?: string;
  icon: NonNullable<MenuItem['icon']>;
  label: string;
  /** It's a switch (Loop, Settings), and it's on. */
  on?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}
