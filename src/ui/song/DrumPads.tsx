import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { padTarget, tapOnBeat } from '../../core/drumTap';
import { DRUM_SOUND_LABEL, DRUM_SOUNDS, editBeat, stepsPerBar } from '../../core/drums';
import { failureText } from '../../core/failure';
import type { DrumSound, Song, Track } from '../../core/types';
import { playDrum } from '../../state/drumAudio';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { Body, Label, tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * Six pads under the Drums grid, for tapping a beat in while the song plays (src/core/drumTap.ts). Each
 * tap goes on the step nearest the playhead, in the bar the song is in, and shows in the grid at once;
 * the drums are made again a moment later and are heard from the next time round. With the song stopped
 * a pad only plays its sound. Taps close together are one undo step (src/core/history.ts).
 */
export function DrumPads({ song, track, color, change, transport, disabled }: { song: Song; track: Track; color: string; change: Change; transport: Transport; disabled: boolean }) {
  const c = useColors();
  const [lit, setLit] = useState<DrumSound | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const clear = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drums = track.drums;
  const playing = transport.mode === 'playing' && transport.playingTakeId === null;
  // Read when a pad is touched, not when it was drawn: the playhead moves between renders.
  const latest = useRef({ song, drums, playing, position: transport.position });
  latest.current = { song, drums, playing, position: transport.position };
  if (!drums) return null;

  const press = (sound: DrumSound) => {
    tap();
    setLit(sound);
    if (clear.current) clearTimeout(clear.current);
    clear.current = setTimeout(() => setLit(null), 120);
    const now = latest.current;
    if (!now.playing || !now.drums) {
      // The sound can't play over the song, which it would stop, so it is heard only while stopped.
      if (transport.mode === 'stopped') {
        setFailed(null);
        playDrum(sound).catch((e) => setFailed(failureText(`Couldn't play ${DRUM_SOUND_LABEL[sound]}.`, e)));
      }
      return;
    }
    const target = padTarget(now.song, now.drums, now.position);
    if (!target) return;
    const n = stepsPerBar(now.song);
    change((s) => editBeat(s, track.id, target.bar.beat, (b) => tapOnBeat(b, target, sound, n), new Date()), { now: true });
  };

  return (
    <View style={{ gap: space.sm }}>
      <Label>Tap pads</Label>
      <Body soft style={{ fontSize: size.small }}>
        {playing ? 'Tap in time. Each tap goes on the nearest step and you hear it from the next time round.' : 'Play the song, then tap in time. With it stopped, a pad plays its sound.'}
      </Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {DRUM_SOUNDS.map((sound) => (
          <Pressable
            key={sound}
            accessibilityRole="button"
            accessibilityLabel={DRUM_SOUND_LABEL[sound]}
            disabled={disabled}
            onPressIn={() => press(sound)}
            style={{ width: '31%', flexGrow: 1, height: 64, borderRadius: radius.md, justifyContent: 'flex-end', padding: space.sm, backgroundColor: lit === sound ? color : c.fill, opacity: disabled ? 0.4 : 1 }}
          >
            <Text style={{ color: lit === sound ? '#FFFFFF' : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{DRUM_SOUND_LABEL[sound]}</Text>
          </Pressable>
        ))}
      </View>
      {failed ? <Body soft style={{ fontSize: size.small }}>{failed}</Body> : null}
    </View>
  );
}
