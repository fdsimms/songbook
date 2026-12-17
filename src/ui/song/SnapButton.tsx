import React, { useEffect } from 'react';
import { SNAP_VALUES } from '../../core/grid';
import type { Settings } from '../../core/types';
import { Button } from '../kit';
import { MoreMenu } from '../MoreMenu';

/**
 * The Tracks tab's Snap button, which turns Snap on and off, and the value it snaps to (Bar, Beat, 1/8,
 * 1/8 triplet, 1/16, src/core/grid.ts `SNAP_VALUES`), picked from a menu. Clip moves, trims, drawn cuts,
 * the loop range, sections and the playhead all snap to it.
 *
 * With words (a roomy window) the value is a second button beside Snap, greyed out while Snap is off. On a
 * phone, whose toolbar is one row of round icons, Snap is one round button: touch and hold it for the
 * menu, as Loop works, and `openMenu` is filled in so the toolbar's More can open the same menu.
 */
export function SnapButton({
  settings,
  words,
  onChange,
  openMenu,
}: {
  settings: Pick<Settings, 'snapToGrid' | 'snapValue'>;
  words: boolean;
  onChange: (changes: Partial<Pick<Settings, 'snapToGrid' | 'snapValue'>>) => void;
  /** Set to the function that opens the value menu while the button is shown (a phone), null otherwise. */
  openMenu?: React.MutableRefObject<(() => void) | null>;
}) {
  const on = settings.snapToGrid;
  const value = snapValueOf(settings);
  const toggle = () => onChange({ snapToGrid: !on });
  const label = on ? `Snap to the ${value.name} is on. Turn it off.` : `Snap to the ${value.name} is off. Turn it on.`;
  const menu = {
    label: `Snap to the ${value.name}. Pick what to snap to.`,
    title: 'Snap to',
    // Picking a value while Snap is off (from a phone's menu) turns it on: the point of picking one is to snap to it.
    items: SNAP_VALUES.map((s) => ({ title: s.value === value.value ? `${s.title} (in use)` : s.title, onPress: () => onChange(on ? { snapValue: s.value } : { snapValue: s.value, snapToGrid: true }) })),
  };
  useEffect(() => {
    if (!openMenu || words) return;
    return () => {
      openMenu.current = null;
    };
  }, [openMenu, words]);
  if (!words) {
    return (
      <MoreMenu
        {...menu}
        trigger={(open) => {
          if (openMenu) openMenu.current = open;
          return <Button icon="square.grid.3x3" small kind={on ? 'primary' : 'secondary'} accessibilityLabel={label} onPress={toggle} onLongPress={open} />;
        }}
      />
    );
  }
  return (
    <>
      <Button title="Snap" icon="square.grid.3x3" small kind={on ? 'primary' : 'secondary'} accessibilityLabel={label} onPress={toggle} />
      {/* Always there, greyed out with Snap off, so the toolbar doesn't shift as Snap is switched. */}
      <MoreMenu {...menu} trigger={(open) => <Button title={value.title} small disabled={!on} accessibilityLabel={menu.label} onPress={open} />} />
    </>
  );
}

/** The value Snap snaps to, the default's when the setting holds none. */
export function snapValueOf(settings: Pick<Settings, 'snapValue'>): (typeof SNAP_VALUES)[number] {
  return SNAP_VALUES.find((s) => s.value === settings.snapValue) ?? SNAP_VALUES[1];
}
