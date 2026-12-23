import React from 'react';
import { View } from 'react-native';
import { trackPictureOf, type TrackPicture } from '../../core/trackKind';
import type { Track } from '../../core/types';
import { Icon } from '../kit';
import { useColors } from '../theme';

const PICTURES: Record<TrackPicture, { name: React.ComponentProps<typeof Icon>['name']; fallback: string }> = {
  group: { name: 'square.stack.3d.up.fill', fallback: '▤' },
  drums: { name: 'square.grid.3x3.fill', fallback: '▦' },
  synth: { name: 'pianokeys', fallback: '♪' },
  keys: { name: 'pianokeys', fallback: '♪' },
  guitar: { name: 'guitars.fill', fallback: '♬' },
  voice: { name: 'music.mic', fallback: '●' },
  voices: { name: 'person.2.fill', fallback: '⚇' },
  reference: { name: 'book.fill', fallback: 'R' },
  audio: { name: 'waveform', fallback: '∿' },
};

/** A track's tile: its color, the same as its clips', with a picture of what it is (src/core/trackKind.ts). Beside its name, which is what a screen reader reads. */
export function TrackTile({ track, color, side }: { track: Track; color: string; side: number }) {
  const c = useColors();
  return <Tile {...PICTURES[trackPictureOf(track)]} color={color} ink={c.onTrack} side={side} />;
}

/** The tile itself, for the mixer's other strips too, whose color isn't a track's: `ink` is what shows on it. */
export function Tile({ name, fallback, color, ink, side }: { name: React.ComponentProps<typeof Icon>['name']; fallback: string; color: string; ink: string; side: number }) {
  return (
    <View accessible={false} style={{ width: side, height: side, borderRadius: Math.round(side * 0.3), backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={Math.round(side * 0.56)} color={ink} fallback={fallback} />
    </View>
  );
}
