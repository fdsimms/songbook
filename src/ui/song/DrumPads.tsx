import React, { useRef, useState } from 'react';
import { Platform, Pressable, Text, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import { padLevel, padTarget, tapOnBeat } from '../../core/drumTap';
import { DRUM_SOUND_LABEL, DRUM_SOUNDS, editBeat, stepsPerBar } from '../../core/drums';
import { failureText } from '../../core/failure';
import type { DrumSound, Song, Track } from '../../core/types';
import { playDrum } from '../../state/drumAudio';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { playedSurface } from '../../state/useTapToUndo';
import { Body, Label, Notice, pressPosition, tap } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';

/** A pad's height: its top half is the louder hit (`padLevel`). */
const PAD_H = 64;

/**
 * Six pads under the Drums grid, for tapping a beat in while the song plays (src/core/drumTap.ts). Each
 * tap goes on the step nearest the playhead, in the bar the song is in, and shows in the grid at once;
 * the drums are made again a moment later and are heard from the next time round. A pad's sound is heard
 * as it's tapped, playing or not (except while recording); with the song stopped that is all it does. The top half of a pad is the louder hit. Taps close together are one undo step (src/core/history.ts).
 *
 * Several pads can be hit at once, so on a phone each reads its own touches: a `Pressable` takes the one
 * responder there is, and a second finger on another pad was never heard.
 */
export function DrumPads({ song, track, color, change, transport, disabled }: { song: Song; track: Track; color: string; change: Change; transport: Transport; disabled: boolean }) {
  const c = useColors();
  const [lit, setLit] = useState<DrumSound | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const clear = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drums = track.drums;
  const playing = transport.mode === 'playing' && transport.playingTakeId === null;
  // Read when a pad is touched, not when it was drawn: the song can change between renders.
  const latest = useRef({ song, drums, playing });
  latest.current = { song, drums, playing };
  if (!drums) return null;

  const press = (sound: DrumSound, e: GestureResponderEvent) => {
    const level = padLevel(pressPosition(e).y, PAD_H);
    tap();
    setLit(sound);
    if (clear.current) clearTimeout(clear.current);
    clear.current = setTimeout(() => setLit(null), 120);
    // Heard at once, over the song too, but not into a recording, where the microphone would take it in from the speaker.
    if (transport.mode !== 'recording') {
      setFailed(null);
      playDrum(sound).catch((e) => setFailed(failureText(`Couldn't play ${DRUM_SOUND_LABEL[sound]}.`, e)));
    }
    const now = latest.current;
    // While the song plays, the tap also goes into the beat.
    if (!now.playing || !now.drums) return;
    // The engine's playhead at the touch: `transport.position` is a render behind, up to a step late at a fast tempo.
    const position = transport.playheadNow();
    if (position === null) return;
    const target = padTarget(now.song, now.drums, position);
    if (!target) return;
    const n = stepsPerBar(now.song);
    change((s) => editBeat(s, track.id, target.bar.beat, (b) => tapOnBeat(b, target, sound, n, level), new Date()), { now: true });
  };

  return (
    <View style={{ gap: space.sm }}>
      <Label>Tap pads</Label>
      <Body soft style={{ fontSize: size.small }}>
        {playing ? 'Tap in time, the top half of a pad for a louder hit. Each tap goes on the nearest step and you hear it from the next time round.' : 'Play the song, then tap in time. With it stopped, a pad plays its sound.'}
      </Body>
      <View {...playedSurface} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {DRUM_SOUNDS.map((sound) => (
          <Pad
            key={sound}
            accessibilityLabel={DRUM_SOUND_LABEL[sound]}
            disabled={disabled}
            onHit={(e) => press(sound, e)}
            style={{ width: '31%', flexGrow: 1, height: PAD_H, borderRadius: radius.md, justifyContent: 'flex-end', padding: space.sm, backgroundColor: lit === sound ? color : c.fill, opacity: disabled ? dim.disabled : 1 }}
          >
            {/* The louder half, shaded so it can be found without looking. */}
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: PAD_H / 2, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, backgroundColor: 'rgba(128,128,128,0.14)' }} />
            <Text style={{ color: lit === sound ? c.onColor : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{DRUM_SOUND_LABEL[sound]}</Text>
          </Pad>
        ))}
      </View>
      {failed ? <Notice text={failed} /> : null}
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
