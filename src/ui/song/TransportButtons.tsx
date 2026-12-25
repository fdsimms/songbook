import React from 'react';
import { View } from 'react-native';
import { BusyMark, Icon, IconButton } from '../kit';
import { radius, useColors, useWideScale } from '../theme';

/**
 * The transport's Play and Record, on a phone's bar (LayerTransport.tsx) and in a roomy window's toolbar
 * (DeskTransport.tsx): green and red in every song, as on a tape machine, so they're found without reading them.
 */

/** Play, and Stop while something plays. `starting`: it was tapped and nothing is heard yet. `wide`: a pill, where there's room to make it the biggest thing in the row. */
export function PlayStopButton({ playing, starting, label, disabled, diameter, wide, onPress }: { playing: boolean; starting: boolean; label: string; disabled: boolean; diameter: number; wide?: boolean; onPress: () => void }) {
  const c = useColors();
  return <IconButton icon={playing ? 'stop.fill' : 'play.fill'} fallback={playing ? '■' : '▶'} label={label} color={c.onPlay} background={c.play} diameter={diameter} pill={wide} disabled={disabled} busy={starting && !playing} onPress={onPress} />;
}

/**
 * Record: a dot in a red circle, and a square, to stop, while it records. The dot is a spinner while it's `starting`, and while the
 * recording that just stopped is `saving`, when another can be started all the same.
 */
export function RecordButton({ recording, starting, saving, label, disabled, diameter, onPress }: { recording: boolean; starting: boolean; saving: boolean; label: string; disabled?: boolean; diameter: number; onPress: () => void }) {
  const c = useColors();
  const side = Math.round(diameter * useWideScale() * 0.36);
  const dot = <View style={{ width: side, height: side, borderRadius: radius.pill, backgroundColor: c.onRecord }} />;
  return (
    <IconButton label={label} color={c.onRecord} background={c.record} diameter={diameter} disabled={disabled} busy={starting && !recording} onPress={onPress}>
      {recording ? <Icon name="stop.fill" size={diameter * 0.45} color={c.onRecord} fallback="■" /> : saving && !starting ? <BusyMark color={c.onRecord}>{dot}</BusyMark> : dot}
    </IconButton>
  );
}
