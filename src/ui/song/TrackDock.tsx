import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { faderAfterSlide } from '../../core/faderTouch';
import type { Track } from '../../core/types';
import { Button } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { LaneToggle } from './LaneToggle';
import { Cap, ReadoutBubble, useReadoutSize, useTrackFader } from './TrackFader';
import { useFaderTouch } from './useFaderTouch';

export const DOCK_H = 40;
const CAP_W = 6;

/**
 * The picked track's controls above the transport, on a phone held upright, where the column beside the timeline has
 * only the tracks' tiles (`trackColumn`, src/core/layout.ts): its volume with its name in it, mute, solo, record, and
 * Sound for everything else.
 */
export function TrackDock({ track, color, armed, disabled, onMute, onSolo, onArm, onSound, onEdit }: { track: Track; color: string; armed: boolean; /** While something records, what it goes on can't change. */ disabled: boolean; onMute: () => void; onSolo: () => void; onArm: () => void; onSound: () => void; onEdit: (changes: { volume: number }) => void }) {
  const c = useColors();
  const face = { width: DOCK_H, height: DOCK_H };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm, paddingHorizontal: space.md, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
      <NamedFader key={track.id} track={track} color={color} onEdit={onEdit} />
      <LaneToggle letter="M" label={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`} on={track.muted} kind="mute" onPress={onMute} {...face} />
      <LaneToggle letter="S" label={track.solo ? `Stop playing ${track.name} alone` : `Play only ${track.name}`} on={track.solo} kind="solo" onPress={onSolo} {...face} />
      {canRecordOnto(track) ? <LaneToggle label={armed ? `Recording goes on ${track.name}` : `Record on ${track.name}`} on={armed} kind="record" disabled={disabled} onPress={onArm} {...face} /> : null}
      <Button title="Sound" small accessibilityLabel={`${track.name} settings`} onPress={onSound} />
    </View>
  );
}

/** Whether a recording can go on a track. Not a reference: Share mix leaves it out, and a recording there would go with it. Nor Drums or a note track, whose clip is made again from the beats or notes, nor a group, which plays only its tracks. */
export function canRecordOnto(track: Track): boolean {
  return !track.reference && !track.drums && !track.notes && !track.isGroup;
}

/** The track's volume as a lying fader tall enough for its name: the same one its header has when that's wide (TrackFader.tsx). */
function NamedFader({ track, color, onEdit }: { track: Track; color: string; onEdit: (changes: { volume: number }) => void }) {
  const c = useColors();
  const bubble = useReadoutSize();
  const level = useTrackFader(track, onEdit);
  const [w, setW] = useState(1);
  const fader = useFaderTouch({
    label: level.label,
    value: level.position,
    rest: level.zero,
    follows: level.follows,
    shown: level.shown,
    // Not `landed`: the name is as likely to be touched as the cap, and the volume shouldn't jump to it.
    moved: (start, dx) => faderAfterSlide(start, 0, dx, w),
    onDone: level.onDone,
  });
  const at = fader.value * w;
  const heard = Math.min(level.meter * w, w);
  // Written twice, dark on the bright part and in the page's ink on the rest, so it reads wherever the level is.
  const name = (ink: string) => (
    <Text numberOfLines={1} style={{ position: 'absolute', left: space.md, width: Math.max(0, w - space.md - space.sm), color: ink, fontSize: size.small, fontWeight: weight.semibold }}>
      {track.name}
    </Text>
  );
  return (
    <View {...fader.props} onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))} style={{ flex: 1, height: DOCK_H, opacity: level.follows ? 0.6 : 1 }}>
      <View pointerEvents="none" style={{ flex: 1, borderRadius: radius.md, backgroundColor: c.well, overflow: 'hidden', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: at, backgroundColor: color, opacity: 0.45 }} />
        {name(c.ink)}
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: heard, backgroundColor: color, overflow: 'hidden', justifyContent: 'center' }}>{name(c.onTrack)}</View>
        <Cap style={{ left: Math.min(w - CAP_W - 4, Math.max(4, at - CAP_W - 5)), width: CAP_W, top: 9, height: DOCK_H - 18 }} />
      </View>
      {fader.dragging ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: DOCK_H + 8, left: Math.min(w - bubble.half, Math.max(bubble.half, at)) - bubble.half, width: 2 * bubble.half, alignItems: 'center' }}>
          <ReadoutBubble text={level.shown(fader.value)} />
        </View>
      ) : null}
    </View>
  );
}
