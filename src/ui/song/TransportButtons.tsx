import React from 'react';
import { View } from 'react-native';
import { Icon, IconButton } from '../kit';
import { radius, useColors } from '../theme';

/**
 * The transport's Play and Record, on a phone's bar (LayerTransport.tsx) and in a roomy window's toolbar
 * (DeskTransport.tsx): green and red in every song, as on a tape machine, so they're found without reading them.
 */

/** Play, and Stop while something plays. `wide`: a pill, where there's room to make it the biggest thing in the row. */
export function PlayStopButton({ playing, label, disabled, diameter, wide, onPress }: { playing: boolean; label: string; disabled: boolean; diameter: number; wide?: boolean; onPress: () => void }) {
  const c = useColors();
  return <IconButton icon={playing ? 'stop.fill' : 'play.fill'} fallback={playing ? '■' : '▶'} label={label} color={c.onPlay} background={c.play} diameter={diameter} pill={wide} disabled={disabled} onPress={onPress} />;
}

/** Record: a dot in a red circle, and a square, to stop, while it records. */
export function RecordButton({ recording, label, disabled, diameter, onPress }: { recording: boolean; label: string; disabled?: boolean; diameter: number; onPress: () => void }) {
  const c = useColors();
  return (
    <IconButton label={label} background={c.record} diameter={diameter} disabled={disabled} onPress={onPress}>
      {recording ? <Icon name="stop.fill" size={diameter * 0.45} color={c.onRecord} fallback="■" /> : <View style={{ width: '36%', height: '36%', borderRadius: radius.pill, backgroundColor: c.onRecord }} />}
    </IconButton>
  );
}
