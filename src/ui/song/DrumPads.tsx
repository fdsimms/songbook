import React from 'react';
import { Platform, Pressable, Text, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import { padVelocity } from '../../core/drumTap';
import { DRUM_SOUND_LABEL } from '../../core/drumRows';
import { midiLine } from '../../core/keysInput';
import type { DrumSound } from '../../core/types';
import type { DrumPlaying } from '../../state/useDrumPlaying';
import { playedSurface } from '../../state/useTapToUndo';
import { Body, Label, pressPosition, tap } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';

/** A pad's height: its top half is the louder hit (`padVelocity`). */
const PAD_H = 64;

/**
 * A pad for each row under the Drums grid, for tapping a beat in while the song plays (src/core/drumTap.ts); a MIDI
 * pad does the same, and src/state/useDrumPlaying.ts is what both of them do. Each
 * tap goes on the step nearest the playhead, in the bar the song is in, and shows in the grid at once;
 * the drums are made again a moment later and are heard from the next time round. A pad's sound is heard
 * as it's tapped, playing or not (except while recording); with the song stopped that is all it does. The top half of a pad is the louder hit. Taps close together are one undo step (src/core/history.ts).
 *
 * Several pads can be hit at once, so on a phone each reads its own touches: a `Pressable` takes the one
 * responder there is, and a second finger on another pad was never heard.
 */
export function DrumPads({ rows, color, playing, songPlaying, app, disabled }: { rows: readonly DrumSound[]; color: string; playing: DrumPlaying; songPlaying: boolean; app: string | null; disabled: boolean }) {
  const c = useColors();
  const { lit } = playing;
  const from = midiLine(playing.midi);
  return (
    <View style={{ gap: space.sm }}>
      <Label>Tap pads</Label>
      <Body soft style={{ fontSize: size.small }}>
        {songPlaying ? 'Tap in time, the top half of a pad for a louder hit. Each tap goes on the nearest step and you hear it from the next time round.' : 'Play the song, then tap in time. With it stopped, a pad plays its sound.'}
      </Body>
      {from ? <Body style={{ fontSize: size.small, fontWeight: weight.semibold }}>{from}</Body> : null}
      {app && !playing.onApp && !playing.opening ? <Body soft style={{ fontSize: size.small }}>{`${app} can't be heard here, so the pads play Tinpan's kit.`}</Body> : null}
      <View {...playedSurface} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {rows.map((sound) => (
          <Pad
            key={sound}
            accessibilityLabel={DRUM_SOUND_LABEL[sound]}
            disabled={disabled}
            onHit={(e) => {
              tap();
              playing.play(sound, padVelocity(pressPosition(e).y, PAD_H));
            }}
            style={{ width: '31%', flexGrow: 1, height: PAD_H, borderRadius: radius.md, justifyContent: 'flex-end', padding: space.sm, backgroundColor: lit === sound ? color : c.fill, opacity: disabled ? dim.disabled : 1 }}
          >
            {/* The louder half, shaded so it can be found without looking. */}
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: PAD_H / 2, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, backgroundColor: 'rgba(128,128,128,0.14)' }} />
            <Text style={{ color: lit === sound ? c.onColor : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{DRUM_SOUND_LABEL[sound]}</Text>
          </Pad>
        ))}
      </View>
    </View>
  );
}

/** One pad, hit as a finger lands. The web preview's mouse makes no touches, so it presses instead. */
function Pad({ accessibilityLabel, disabled, onHit, style, children }: { accessibilityLabel: string; disabled: boolean; onHit: (e: GestureResponderEvent) => void; style: ViewStyle; children: React.ReactNode }) {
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
      onAccessibilityTap={disabled ? undefined : () => onHit({ nativeEvent: { locationY: PAD_H } } as GestureResponderEvent)}
      // The pad itself is what's touched, so where on it is measured from its own top and not the word's.
      pointerEvents="box-only"
      onTouchStart={disabled ? undefined : onHit}
      style={style}
    >
      {children}
    </View>
  );
}
