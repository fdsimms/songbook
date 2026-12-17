import React from 'react';
import { SNAP_VALUES, type SnapValue } from '../../core/grid';
import type { Settings } from '../../core/types';
import { Button } from '../kit';
import { MoreMenu } from '../MoreMenu';

/**
 * The Tracks tab's Snap button, which turns Snap on and off, and beside it the value it snaps to (Bar, Beat,
 * 1/8, 1/8 triplet, 1/16, src/core/grid.ts `SNAP_VALUES`), which opens a menu to pick another and is greyed
 * out while Snap is off. Clip moves, trims, drawn cuts, the loop range, sections and the playhead all snap to it.
 */
export function SnapButton({ settings, words, onChange }: { settings: Pick<Settings, 'snapToGrid' | 'snapValue'>; words: boolean; onChange: (changes: Partial<Pick<Settings, 'snapToGrid' | 'snapValue'>>) => void }) {
  const on = settings.snapToGrid;
  const value = SNAP_VALUES.find((s) => s.value === settings.snapValue) ?? SNAP_VALUES[1];
  const pick = (v: SnapValue) => onChange({ snapValue: v });
  return (
    <>
      <Button
        title={words ? 'Snap' : undefined}
        icon="square.grid.3x3"
        small
        kind={on ? 'primary' : 'secondary'}
        accessibilityLabel={on ? `Snap to the ${value.name} is on. Turn it off.` : `Snap to the ${value.name} is off. Turn it on.`}
        onPress={() => onChange({ snapToGrid: !on })}
      />
      {/* Always there, greyed out with Snap off, so the toolbar doesn't shift as Snap is switched. */}
      <MoreMenu
        label={`Snap to the ${value.name}. Pick what to snap to.`}
        title="Snap to"
        items={SNAP_VALUES.map((s) => ({ title: s.value === value.value ? `${s.title} (in use)` : s.title, onPress: () => pick(s.value) }))}
        trigger={(open) => <Button title={value.title} small disabled={!on} accessibilityLabel={`Snap to the ${value.name}. Pick what to snap to.`} onPress={open} />}
      />
    </>
  );
}
