import React from 'react';
import { SNAP_VALUES } from '../../core/grid';
import type { Settings } from '../../core/types';
import { Button } from '../kit';
import { MoreMenu, type MenuItem } from '../MoreMenu';

type DragSettings = Pick<Settings, 'snapToGrid' | 'snapValue' | 'linesFollowClips'>;
type OnChange = (changes: Partial<DragSettings>) => void;

/** Whether a clip moved or copied takes its track's lines along (src/core/clipLines.ts), with the other settings of what dragging one does. */
export function linesMenuItem(settings: DragSettings, onChange: OnChange): MenuItem {
  return { title: 'Lines move with clips', checked: settings.linesFollowClips, group: true, onPress: () => onChange({ linesFollowClips: !settings.linesFollowClips }) };
}

/**
 * What Snap can snap to, as a menu's choices, the one in use checked, then Lines move with clips. Picking a value
 * while Snap is off turns it on: the point of picking one is to snap to it. The Snap button's menu and the
 * toolbar's More both use it.
 */
export function snapMenuItems(settings: DragSettings, onChange: OnChange): MenuItem[] {
  const value = snapValueOf(settings);
  return [
    ...SNAP_VALUES.map((s) => ({ title: s.title, checked: s.value === value.value, onPress: () => onChange(settings.snapToGrid ? { snapValue: s.value } : { snapValue: s.value, snapToGrid: true }) })),
    linesMenuItem(settings, onChange),
  ];
}

/**
 * The Tracks tab's Snap button, which turns Snap on and off, and the value it snaps to (Bar, Beat, 1/8,
 * 1/8 triplet, 1/16, src/core/grid.ts `SNAP_VALUES`), picked from a menu. Trims, drawn cuts, the loop range,
 * sections and the playhead all go to its lines, and a clip moves by whole steps of it (`snapMove`).
 *
 * With words (a roomy window) the value is a second button beside Snap. On a phone, whose toolbar is one row of
 * round icons, Snap is one round button: touch and hold it for the menu, as Loop works, and the toolbar's More
 * has the same menu (`snapMenuItems`). A song with no tempo has nothing to snap to, so only Lines move with
 * clips is there: a button of its own in a roomy window, and in More on a phone.
 */
export function SnapButton({ settings, tempo, words, onChange }: { settings: DragSettings; tempo: boolean; words: boolean; onChange: OnChange }) {
  if (!tempo) {
    const lines = settings.linesFollowClips;
    return words ? (
      <Button title="Lines move with clips" small on={lines} accessibilityLabel={lines ? 'Lines move with clips is on. Turn it off.' : 'Lines move with clips is off. Turn it on.'} onPress={() => onChange({ linesFollowClips: !lines })} />
    ) : null;
  }
  const on = settings.snapToGrid;
  const value = snapValueOf(settings);
  const toggle = () => onChange({ snapToGrid: !on });
  const label = on ? `Snap to the ${value.name} is on. Turn it off.` : `Snap to the ${value.name} is off. Turn it on.`;
  const menu = {
    label: `Snap to the ${value.name}. Pick what to snap to, or whether lines move with clips.`,
    title: 'Snap to',
    items: snapMenuItems(settings, onChange),
  };
  if (!words) {
    return <MoreMenu {...menu} label={label} onPress={toggle} trigger={(open) => <Button icon="square.grid.3x3" small on={on} accessibilityLabel={label} onPress={toggle} onLongPress={open} />} />;
  }
  return (
    <>
      <Button title="Snap" icon="square.grid.3x3" small on={on} accessibilityLabel={label} onPress={toggle} />
      <MoreMenu {...menu} trigger={(open) => <Button title={value.title} small accessibilityLabel={menu.label} onPress={open} />} />
    </>
  );
}

/** The value Snap snaps to, the default's when the setting holds none. */
export function snapValueOf(settings: Pick<Settings, 'snapValue'>): (typeof SNAP_VALUES)[number] {
  return SNAP_VALUES.find((s) => s.value === settings.snapValue) ?? SNAP_VALUES[1];
}
