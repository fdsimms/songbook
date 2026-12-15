import React from 'react';
import { Text, View } from 'react-native';
import { copyClips, deleteClips } from '../../core/clipGroup';
import { newId } from '../../core/id';
import type { Change } from '../../state/useSong';
import { Button } from '../kit';
import { size, space, useColors, weight } from '../theme';

/** What the Tracks tab says while several clips are being picked: the hint under the timeline, and the empty inspector's. */
export const PICKING_HINT = 'Tap clips to add or remove them. Drag one to move them all.';

/** The picked clips copied right after the last of them (`copyClips`); the copies become the picked clips. */
export function copyPicked(change: Change, ids: readonly string[], onPicked: (ids: string[]) => void) {
  let made: string[] = [];
  change((s) => {
    const out = copyClips(s, ids, newId, new Date());
    made = out.ids;
    return out.song;
  }, { now: true });
  onPicked(made);
}

export function deletePicked(change: Change, ids: readonly string[], onPicked: (ids: string[]) => void) {
  change((s) => deleteClips(s, ids, new Date()), { now: true });
  onPicked([]);
}

/**
 * The bar above the timeline while picking several clips (Select on a clip's strip): how many are picked,
 * Copy and Delete for all of them, and Done to go back to one clip at a time. Moving them is a drag on any
 * of them (ClipBlock in LayersPane.tsx).
 */
export function ClipsStrip({
  ids,
  change,
  onPicked,
  onDone,
  disabled,
  iconsOnly,
}: {
  ids: readonly string[];
  change: Change;
  /** The clips picked after Copy (the copies) or Delete (none). */
  onPicked: (ids: string[]) => void;
  onDone: () => void;
  disabled: boolean;
  /** Round icons without their words: a phone's one-row toolbar (`TracksChrome.oneRowToolbar`). */
  iconsOnly?: boolean;
}) {
  const c = useColors();
  const words = !iconsOnly;
  const count = ids.length;
  return (
    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
      <Text accessibilityLiveRegion="polite" style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold, marginRight: space.xs }}>
        {count === 0 ? 'Pick clips' : count === 1 ? '1 clip' : `${count} clips`}
      </Text>
      <Button title={words ? 'Copy' : undefined} icon="plus.square.on.square" small accessibilityLabel={count === 1 ? 'Copy the clip' : `Copy the ${count} clips`} disabled={disabled || count === 0} onPress={() => copyPicked(change, ids, onPicked)} />
      <Button title={words ? 'Delete' : undefined} icon="trash" kind="danger" small accessibilityLabel={count === 1 ? 'Delete the clip' : `Delete the ${count} clips`} disabled={disabled || count === 0} onPress={() => deletePicked(change, ids, onPicked)} />
      <View style={{ marginLeft: 'auto' }}>
        <Button title="Done" kind="primary" small accessibilityLabel="Done picking clips" onPress={onDone} />
      </View>
    </View>
  );
}
