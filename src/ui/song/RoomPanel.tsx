import React, { useEffect } from 'react';
import { View } from 'react-native';
import { rememberControl } from '../../core/effectSearch';
import type { Song, Track } from '../../core/types';
import { useApp } from '../../state/AppState';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, PanelBody, PanelHeader } from '../kit';
import { space } from '../theme';
import { RealRoomCard, noRoomText } from './RealRoomCard';

/**
 * A track's Real room alone, in the panel under the timeline: what Spotlight and the mixer open, as EffectPanel.tsx is
 * for an effect. Picking another track on the Tracks tab moves it to that track's (LayersPane.tsx).
 */
export function RoomPanel({ song, track, storage, change, onDone, onOpenTrack, onSearch }: { song: Song; track: Track; storage: Storage | null; change: Change; onDone: () => void; /** Opens the track's whole panel in place of this one. */ onOpenTrack: () => void; /** Opens Spotlight again with the search that found this. */ onSearch: () => void }) {
  const name = track.name.trim() || 'Track';
  const cant = noRoomText(track);
  const { updateSettings } = useApp();
  // Among the effects Spotlight lists as opened lately on the picked track (`recentParts`).
  useEffect(() => {
    if (!cant) void updateSettings((now) => ({ recentControls: rememberControl(now.recentControls, { track: track.id, effect: 'room' }) }));
  }, [track.id, cant]);
  return (
    <PanelBody>
      <PanelHeader kind="Effect" title={name} onClose={onDone} />
      {cant ? <Body soft>{cant}</Body> : <RealRoomCard key={track.id} song={song} track={track} storage={storage} change={change} place={{ shape: 'sheet' }} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Back to search" icon="magnifyingglass" small onPress={onSearch} />
        <Button title={`Open ${name}`} icon="slider.horizontal.3" small onPress={onOpenTrack} />
      </View>
    </PanelBody>
  );
}
