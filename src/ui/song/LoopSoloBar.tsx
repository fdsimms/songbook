import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTextScale } from '../AppFont';
import { Button, Icon, tap } from '../kit';
import { useHover } from '../useHover';
import { dim, radius, size, space, stroke, useColors, weight } from '../theme';

/**
 * Solo, Loop and Play side by side, with a line under (or over) them for each of Solo and Loop that is on, as
 * the Drums card and the notes editor have them. Solo and Loop are switches: a switch that is on is outlined
 * in the accent, over its contents, and the two lines keep their room when both are off, so nothing moves.
 * What Solo and Loop do is the caller's (a track's solo, the Tracks tab's loop range); this only draws them.
 */
export function LoopSoloBar({
  solo,
  onSolo,
  soloLabel,
  soloLine,
  loop,
  onLoop,
  loopLabel,
  loopLine,
  loopDisabled,
  playing,
  onPlay,
  playLabel,
  playDisabled,
  linesAbove,
  above,
}: {
  solo: boolean;
  onSolo: () => void;
  /** What Solo does, for VoiceOver: "Play only Drums", or how to turn it off. */
  soloLabel: string;
  /** Said while Solo is on: "Playing Drums alone". */
  soloLine: string;
  loop: boolean;
  onLoop: () => void;
  loopLabel: string;
  /** Said while Loop is on: "Looping Bars 1 and 2". */
  loopLine: string;
  loopDisabled: boolean;
  /** Whether Play is showing as Stop. */
  playing: boolean;
  onPlay: () => void;
  playLabel: string;
  playDisabled: boolean;
  /** The two lines above the buttons rather than under them. */
  linesAbove?: boolean;
  /** A button of the screen's own, the full width, just over Solo, Loop and Play (the Keys keyboard's Record). */
  above?: React.ReactNode;
}) {
  const c = useColors();
  const lineH = Math.round(20 * useTextScale());
  const lines = (
    <View style={{ gap: space.xs }}>
      <Line height={lineH} text={loop ? loopLine : null} color={c.accent} />
      <Line height={lineH} text={solo ? soloLine : null} color={c.accent} />
    </View>
  );
  return (
    <View style={{ gap: space.sm }}>
      {linesAbove ? lines : null}
      {above}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Switch title="Solo" icon="speaker.wave.2.fill" fallback="♪" on={solo} label={soloLabel} onPress={onSolo} />
        <Switch title="Loop" icon="repeat" fallback="↻" on={loop} label={loopLabel} disabled={loopDisabled} onPress={onLoop} />
        <Button
          title={playing ? 'Stop' : 'Play'}
          icon={playing ? 'stop.fill' : 'play.fill'}
          kind="primary"
          accessibilityLabel={playLabel}
          disabled={playDisabled}
          onPress={onPlay}
          style={{ flexGrow: 1, flexBasis: BUTTON_W }}
        />
      </View>
      {linesAbove ? null : lines}
    </View>
  );
}

/** The least room a button's icon and name need: in a panel too narrow for three, Play goes under Solo and Loop. */
const BUTTON_W = 76;

/** One line of the status under the buttons; its room is kept when it has nothing to say. */
function Line({ height, text, color }: { height: number; text: string | null; color: string }) {
  return (
    <View style={{ height, justifyContent: 'center' }}>
      {text ? (
        <Text numberOfLines={1} style={{ color, fontSize: size.small, fontWeight: weight.semibold }}>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

/** A button that stays pressed: filled lighter and outlined in the accent while on. */
function Switch({ title, icon, fallback, on, label, disabled, onPress }: { title: string; icon: 'speaker.wave.2.fill' | 'repeat'; fallback: string; on: boolean; label: string; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  const hover = useHover();
  const lit = hover.hovered && !disabled;
  const fg = on ? c.accent : c.ink;
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: BUTTON_W,
        minHeight: 44,
        borderRadius: radius.pill,
        backgroundColor: on ? c.raised : lit ? c.hover : c.fill,
        cursor: 'pointer',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.sm,
        opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1,
      })}
    >
      <Icon name={icon} color={fg} size={18} fallback={fallback} />
      <Text style={{ color: fg, fontSize: size.body, fontWeight: weight.semibold }}>{title}</Text>
      {on ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.pill, borderWidth: stroke.ring, borderColor: c.accent }} /> : null}
    </Pressable>
  );
}
