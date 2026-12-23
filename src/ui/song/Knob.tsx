import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { knobAfterDrag, knobAngle, knobArc } from '../../core/faderTouch';
import { lineIsOn, panLabel, sendLabel, snapPan } from '../../core/lines';
import { panFromTypedPercent, sendFromTypedPercent } from '../../core/typedValue';
import type { Track } from '../../core/types';
import { size, space, tabular, useColors } from '../theme';
import { TypedReadout } from '../TypedValue';
import { ReadoutBubble, useReadoutSize } from './TrackFader';
import { useFaderTouch } from './useFaderTouch';

/** How wide a knob is on a mixer strip, and in a track's header. */
export const KNOB = 34;
export const SMALL_KNOB = 26;

/**
 * A knob, `value` 0 to 1: an arc in the color of what it does (left and right, reverb or echo, `pan`, `reverb` and
 * `echo` in src/ui/theme.ts) from `rest` to where it's set, and a pointer. A drag up or to the right turns it up and
 * down or left turns it down, with `shown` over it, and a double tap puts it back to `rest`.
 */
export function Knob({ label, value, rest, color, shown, follows, onDone, diameter = KNOB }: { label: string; value: number; rest: number; color: string; shown: (value: number) => string; follows: boolean; onDone: (value: number) => void; diameter?: number }) {
  const c = useColors();
  const bubble = useReadoutSize();
  const knob = useFaderTouch({ label, value, rest, follows, shown, moved: knobAfterDrag, onDone });
  const width = diameter >= KNOB ? 5 : 4;
  const center = diameter / 2;
  const r = center - width / 2;
  const angle = (knobAngle(knob.value) * Math.PI) / 180;
  const along = (d: number) => `${(center + d * Math.sin(angle)).toFixed(2)} ${(center - d * Math.cos(angle)).toFixed(2)}`;
  // At rest there's no arc, so a dot of the color sits where it would start.
  const arc = knobArc(rest, knob.value, r, center) || `M${along(r)} h0.01`;
  return (
    <View {...knob.props} hitSlop={6} style={{ width: diameter, height: diameter, opacity: follows ? 0.5 : 1 }}>
      <Svg width={diameter} height={diameter} pointerEvents="none">
        <Path d={knobArc(0, 1, r, center)} stroke={c.well} strokeWidth={width} strokeLinecap="round" fill="none" />
        <Path d={arc} stroke={color} strokeWidth={width} strokeLinecap="round" fill="none" />
        <Path d={`M${along(r * 0.2)} L${along(r * 0.55)}`} stroke={c.ink} strokeWidth={2.5} strokeLinecap="round" fill="none" />
      </Svg>
      {knob.dragging ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: diameter + 8, left: center - bubble.half, width: 2 * bubble.half, alignItems: 'center', zIndex: 2 }}>
          <ReadoutBubble text={shown(knob.value)} />
        </View>
      ) : null}
    </View>
  );
}

const panOf = (position: number) => snapPan(position * 2 - 1);

/** A track's left and right as a knob, whose arc grows from the center. */
export function PanKnob({ track, edit, diameter }: { track: Track; edit: (changes: { pan: number }) => void; diameter?: number }) {
  const c = useColors();
  return (
    <Knob
      label={`${track.name} left and right`}
      value={(track.pan + 1) / 2}
      rest={0.5}
      color={c.pan}
      shown={(v) => panLabel(panOf(v))}
      follows={lineIsOn(track, 'pan')}
      onDone={(v) => edit({ pan: panOf(v) })}
      diameter={diameter}
    />
  );
}

/** How much of a track goes to the song reverb or song echo, as a knob. `heard`: whether that's on. */
export function SendKnob({ track, name, amount, heard, follows, onSet }: { track: Pick<Track, 'name'>; name: 'Reverb' | 'Echo'; amount: number; heard: boolean; follows: boolean; onSet: (amount: number) => void }) {
  const c = useColors();
  const amountOf = (v: number) => sendFromTypedPercent(v * 100);
  return (
    <Knob
      label={`${track.name}, ${name.toLowerCase()} send`}
      value={amount}
      rest={0}
      color={name === 'Reverb' ? c.reverb : c.echo}
      shown={(v) => `${sendLabel(amountOf(v))}${heard ? '' : `, not heard while the song ${name.toLowerCase()} is off`}`}
      follows={follows}
      onDone={(v) => onSet(amountOf(v))}
    />
  );
}

/** A knob on a mixer strip with its name and what it's set to under it, which a tap types over. */
export function KnobCell({ name, shown, typed, dimmed, children }: { name: string; /** What it's set to, short enough for the strip. */ shown: string; typed: { label: string; initial: string; hint?: string; disabled: boolean; onCommit: (percent: number) => void }; dimmed?: boolean; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', gap: space.xxs, opacity: dimmed ? 0.4 : 1 }}>
      {children}
      <View style={{ alignItems: 'center' }}>
        <Text accessible={false} numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 12 }}>
          {name}
        </Text>
        <TypedReadout unit="%" shown={shown} {...typed} textStyle={{ color: c.ink, fontSize: size.micro, lineHeight: 12, textAlign: 'center', ...tabular }} />
      </View>
    </View>
  );
}

/** What a pan knob's cell needs: the typed readout's side of it. */
export function panCell(track: Track, edit: (changes: { pan: number }) => void): Pick<React.ComponentProps<typeof KnobCell>, 'shown' | 'typed'> {
  const follows = lineIsOn(track, 'pan');
  return {
    shown: follows ? 'Line' : panLabel(track.pan),
    typed: {
      label: `${track.name} left and right`,
      initial: Math.abs(track.pan) < 0.05 ? '0' : String(Math.round(track.pan * 100)),
      hint: 'Minus is left, plus is right. 0 is the center.',
      disabled: follows,
      onCommit: (p) => edit({ pan: panFromTypedPercent(p) }),
    },
  };
}

/** The same for a send's. */
export function sendCell(track: Pick<Track, 'name'>, name: 'Reverb' | 'Echo', amount: number, follows: boolean, onSet: (amount: number) => void): Pick<React.ComponentProps<typeof KnobCell>, 'shown' | 'typed'> {
  return {
    shown: follows ? 'Line' : sendLabel(amount),
    typed: { label: `${track.name}, ${name.toLowerCase()} send`, initial: String(Math.round(amount * 100)), disabled: follows, onCommit: (p) => onSet(sendFromTypedPercent(p)) },
  };
}
