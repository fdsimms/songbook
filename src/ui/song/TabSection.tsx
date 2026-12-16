import React, { useState } from 'react';
import { View } from 'react-native';
import { editTrack } from '../../core/song';
import { emptyTab, tuningOf } from '../../core/tab';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button } from '../kit';
import { space } from '../theme';
import { Toggle } from './EffectParts';
import { TabEditor } from './TabEditor';

/**
 * A track's Tab section in its panel: whether its tab is shown as a row on the Tracks tab, the tuning it's
 * written in, and the button that opens the Tab editor (TabEditor.tsx). Writing a tab is one decision per
 * track, so the switch lives here beside the editor rather than in a track's effects.
 */
export function TabSection({ song, track, storage, change }: { song: Song; track: Track; storage: Storage | null; change: Change }) {
  const [editing, setEditing] = useState(false);
  const tab = track.tab ?? emptyTab();
  const edit = (next: typeof tab) => change((s) => editTrack(s, track.id, { tab: next }, new Date()));
  return (
    <View style={{ gap: space.md }}>
      <Toggle title="Show tab on the Tracks tab" help="showTab" on={tab.on} onToggle={(on) => edit({ ...tab, on })} />
      <Body soft>{`Tuning: ${tuningOf(track).name}`}</Body>
      <Button
        title="Open Tab editor"
        icon="guitars"
        onPress={() => {
          // Opening it to write is a decision to see it, so the row comes on with it.
          if (!tab.on) edit({ ...tab, on: true });
          setEditing(true);
        }}
        style={{ alignSelf: 'flex-start' }}
      />
      <TabEditor open={editing} onClose={() => setEditing(false)} song={song} track={track} storage={storage} change={change} startBar={0} />
    </View>
  );
}
