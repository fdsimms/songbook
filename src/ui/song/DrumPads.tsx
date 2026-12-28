import React from 'react';
import { Platform, Pressable, Text, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import { padVelocity } from '../../core/drumTap';
import { midiLine } from '../../core/keysInput';
import type { DrumSound } from '../../core/types';
import type { DrumPlaying } from '../../state/useDrumPlaying';
import { playedSurface } from '../../state/useTapToUndo';
import { Body, pressPosition, tap } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';

/**
 * A pad for each of a beat's rows, in the track's color, for tapping a beat in while it's recorded (src/core/drumTap.ts); a MIDI
 * pad does the same, and src/state/useDrumPlaying.ts is what both of them do. Each
 * tap goes on the step nearest the playhead, in the bar the song is in, and shows in the grid at once;
 * the drums are made again a moment later and are heard from the next time round. A pad's sound is heard
 * as it's tapped, playing or not (except while recording); with the song stopped that is all it does. The top half of a pad is the louder hit. Taps close together are one undo step (src/core/history.ts).
 * The kick and snare are nearest the hands, at the bottom, as on a drum machine: `across` pads to a row, `height` tall.
 *
 * Several pads can be hit at once, so on a phone each reads its own touches: a `Pressable` takes the one
 * responder there is, and a second finger on another pad was never heard.
 */
export function DrumPads({ labelOf, rows, color, playing, recording, armed, app, across, height, disabled }: { labelOf: (sound: DrumSound) => string; rows: readonly DrumSound[]; color: string; playing: DrumPlaying; /** Whether hits are going into the beat. */ recording: boolean; /** Whether the track's record button brought the pads up. */ armed: boolean; app: string | null; across: number; height: number; disabled: boolean }) {
  const c = useColors();
  const { lit } = playing;
  const from = midiLine(playing.midi);
  const lines = Array.from({ length: Math.ceil(rows.length / across) }, (_, i) => rows.slice(i * across, (i + 1) * across)).reverse();
  return (
    <View style={{ gap: space.sm }}>
      <Body soft style={{ fontSize: size.small }}>
        {recording ? 'Tap in time, the top half of a pad for a louder hit. Each tap goes on the nearest step and you hear it from the next time round.' : armed ? 'Press Record, then tap in time. Until then a pad plays its sound.' : "Turn on the track's red dot and press Record to tap a beat in. Otherwise a pad plays its sound."}
      </Body>
      {from ? <Body style={{ fontSize: size.small, fontWeight: weight.semibold }}>{from}</Body> : null}
      {app && !playing.onApp && !playing.opening ? <Body soft style={{ fontSize: size.small }}>{`${app} can't be heard here, so the pads play Tinpan's kit.`}</Body> : null}
      <View {...playedSurface} style={{ gap: space.smd }}>
        {lines.map((line) => (
          <View key={line[0]} style={{ flexDirection: 'row', gap: space.smd }}>
            {line.map((sound) => (
              <Pad
                key={sound}
                accessibilityLabel={labelOf(sound)}
                disabled={disabled}
                height={height}
                onHit={(e) => {
                  tap();
                  playing.play(sound, padVelocity(pressPosition(e).y, height));
                }}
                style={{ flex: 1, height, borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'flex-end', padding: space.md, backgroundColor: color, opacity: disabled ? dim.disabled : 1 }}
              >
                {/* The louder half, lighter so it can be found without looking, and the whole pad as it's hit. */}
                <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: lit === sound ? height : height / 2, backgroundColor: c.padLoud }} />
                <Text numberOfLines={1} style={{ color: c.onTrack, fontSize: size.body, fontWeight: weight.semibold }}>{labelOf(sound)}</Text>
              </Pad>
            ))}
            {/* The last row's empty places, so its pads are as wide as the rest. */}
            {Array.from({ length: across - line.length }, (_, i) => (
              <View key={`empty${i}`} style={{ flex: 1 }} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

/** One pad, hit as a finger lands. The web preview's mouse makes no touches, so it presses instead. */
function Pad({ accessibilityLabel, disabled, height, onHit, style, children }: { accessibilityLabel: string; disabled: boolean; height: number; onHit: (e: GestureResponderEvent) => void; style: ViewStyle; children: React.ReactNode }) {
  if (Platform.OS === 'web') {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled} onPressIn={onHit} style={style}>
        {children}
      </Pressable>
    );
  }
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      // VoiceOver's double tap has no place on the pad, so it's the plain hit.
      onAccessibilityTap={disabled ? undefined : () => onHit({ nativeEvent: { locationY: height } } as GestureResponderEvent)}
      // The pad itself is what's touched, so where on it is measured from its own top and not the word's.
      pointerEvents="box-only"
      onTouchStart={disabled ? undefined : onHit}
      style={style}
    >
      {children}
    </View>
  );
}
