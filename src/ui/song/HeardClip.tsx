import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { growingClip, LISTEN_STEP } from '../../core/listening';
import type { Listening } from '../../state/useListening';
import type { Transport } from '../../state/useTransport';
import { Button, Icon, pressDim } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';
import { Waveform } from '../Waveform';

/** The label's line, which the waveform goes under. */
const LABEL_H = Math.round(size.tiny * 1.4);
/** A finger's height, which these buttons keep to where the row allows. */
const BUTTON_H = 44;

/** What was just played is offered once everything has stopped, so nothing moves under a finger while the song plays. */
export function offerShown(transport: Transport): Listening['offer'] {
  return transport.mode === 'stopped' ? transport.listening.offer : null;
}

/** Whether the lane it would go on has a dashed clip in it now. */
export function heardShown(transport: Transport): boolean {
  return transport.mode !== 'recording' && (!!offerShown(transport)?.clip || !!transport.listening.now);
}

/**
 * What was just played without Record pressed (src/core/listening.ts), where it would land: a dashed clip in the lane of
 * the track a recording would go on, which grows while the song plays and has Keep beside it (`HeardButtons`) once it stops.
 */
export function HeardClip({ transport, pps, height, color }: { transport: Transport; pps: number; height: number; color: string }) {
  const c = useColors();
  if (!heardShown(transport)) return null;
  const { now } = transport.listening;
  const offered = offerShown(transport)?.clip;
  let place: { start: number; length: number; offset: number; bucket: number; levels: readonly number[] };
  if (now) {
    const heard = now.heard();
    const grown = growingClip({ from: now.from, pass: now.pass, seconds: heard.seconds }, { position: transport.position, playing: transport.mode === 'playing', loop: transport.looping, pass: transport.pass });
    const bucket = Math.max(0.01, heard.seconds / Math.max(1, heard.levels.length));
    place = { ...grown, offset: Math.max(0, heard.seconds - grown.length), bucket, levels: heard.levels };
  } else if (offered) place = { ...offered, bucket: LISTEN_STEP, levels: offerShown(transport)!.levels };
  else return null;
  const width = Math.max(4, place.length * pps);
  const inside = width - 2 * stroke.ring;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 4, bottom: 4, left: place.start * pps, width, borderRadius: radius.md, borderWidth: stroke.ring, borderStyle: 'dashed', borderColor: color, backgroundColor: `${color}33`, overflow: 'hidden' }}
    >
      <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.tiny, lineHeight: LABEL_H, fontWeight: weight.semibold, paddingHorizontal: space.sm }}>
        {transport.mode === 'playing' ? 'Listening' : 'Just played'}
      </Text>
      <Waveform peaks={place.levels} bucket={place.bucket} offset={place.offset} length={place.length} width={inside} height={Math.max(12, height - 8 - 2 * stroke.ring - LABEL_H - space.xxs)} color={color} />
    </View>
  );
}

/** Keep and × for what was just played, at the right of its lane and over the timeline, so they stay in view as it scrolls. */
export function HeardButtons({ transport, top, height, onKeep }: { transport: Transport; top: number; height: number; onKeep: () => void }) {
  const c = useColors();
  if (!offerShown(transport)?.clip) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right: space.sm, top, height, flexDirection: 'row', alignItems: 'center', gap: space.xsm }}>
      <KeepButton height={Math.min(BUTTON_H, height - 4)} busy={transport.listening.keeping} disabled={transport.busy && !transport.listening.keeping} onPress={onKeep} ring={c.surface} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss what you just played"
        disabled={transport.busy}
        onPress={transport.listening.dismiss}
        style={pressDim({ width: 40, height: Math.min(BUTTON_H, height - 4), borderRadius: radius.pill, backgroundColor: c.raised, borderWidth: stroke.ring, borderColor: c.surface, alignItems: 'center', justifyContent: 'center' })}
      >
        <Icon name="xmark" size={14} color={c.inkSoft} fallback="×" />
      </Pressable>
    </View>
  );
}

/** Keep, the same on the timeline and in the message (`HeardToast`). `ring` sets it off from a clip under it. */
export function KeepButton({ height = BUTTON_H, busy, disabled, onPress, ring }: { height?: number; /** What was played is being saved. */ busy: boolean; disabled: boolean; onPress: () => void; ring?: string }) {
  return <Button title="Keep" kind="primary" accessibilityLabel="Keep what you just played" busy={busy} disabled={disabled} onPress={onPress} style={{ minHeight: height, height, paddingVertical: 0, ...(ring ? { borderWidth: stroke.ring, borderColor: ring } : null) }} />;
}

/** The microphone beside the bar and beat while it's listening to what's played along. */
export function ListeningMark({ transport, scale = 1 }: { transport: Transport; scale?: number }) {
  const c = useColors();
  if (transport.mode !== 'playing' || !transport.listening.now) return null;
  return (
    <View accessible accessibilityLabel="The microphone is listening">
      <Icon name="mic.fill" size={Math.round(size.micro * scale)} color={c.inkSoft} fallback="●" />
    </View>
  );
}
