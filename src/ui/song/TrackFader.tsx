import React, { useState } from 'react';
import { Text, View, type Insets } from 'react-native';
import { faderAfterDrag, faderAfterSlide } from '../../core/faderTouch';
import { lineIsOn } from '../../core/lines';
import { meterFill } from '../../core/meters';
import type { Track } from '../../core/types';
import { faderOf, volumeLabel, volumeOfFader } from '../../core/volume';
import { useTrackMeter } from '../../state/meters';
import { useTextScale } from '../AppFont';
import { radius, size, space, useColors, weight } from '../theme';
import { useFaderTouch } from './useFaderTouch';

/** How wide a standing fader is and how tall a lying one: fat enough for a thumb to rest on. */
export const FADER_W = 42;
export const SLIDE_H = 16;

/** How far past its edges a fader still takes a touch, so a thumb that lands beside it still holds it. */
const FADER_SLOP: Insets = { left: 6, right: 6 };

/** Half the widest a readout bubble gets ("100% right"), so one over a control near an edge stays on the screen, and its height. Both grow with the text. */
export function useReadoutSize(): { half: number; height: number } {
  const scale = useTextScale();
  return { half: Math.round(44 * scale), height: Math.round(26 * scale) };
}

/** What a control is set to, in a bubble by the finger for as long as it is dragged. */
export function ReadoutBubble({ text }: { text: string }) {
  const c = useColors();
  const { height } = useReadoutSize();
  return (
    <View pointerEvents="none" style={{ height, justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: c.ink }}>
      <Text numberOfLines={1} style={{ color: c.bg, fontSize: size.small, fontWeight: weight.semibold }}>
        {text}
      </Text>
    </View>
  );
}

/** What a track's fader needs of it: its volume (src/core/volume.ts, the same the track panel's slider sets) and how loud it's playing. */
export function useTrackFader(track: Track, edit: (changes: { volume: number }) => void) {
  const meter = useTrackMeter(track.id);
  return {
    label: `${track.name} volume`,
    position: faderOf(track.volume),
    zero: faderOf(1),
    shown: (p: number) => volumeLabel(volumeOfFader(p)),
    onDone: (p: number) => edit({ volume: volumeOfFader(p) }),
    follows: lineIsOn(track, 'volume'),
    meter: meter ? meterFill(meter.level) : 0,
  };
}

/** A track's volume on its mixer strip, as a standing fader. */
export function TrackFader({ track, color, height, edit }: { track: Track; color: string; height: number; edit: (changes: { volume: number }) => void }) {
  return <LevelFader {...useTrackFader(track, edit)} color={color} height={height} />;
}

/** A track's volume in its header beside the timeline, as a lying fader. */
export function TrackSlide({ track, color, edit }: { track: Track; color: string; edit: (changes: { volume: number }) => void }) {
  return <LevelSlide {...useTrackFader(track, edit)} color={color} />;
}

interface LevelProps {
  label: string;
  /** Where it's set, 0 to 1. */
  position: number;
  /** Where a double tap puts it: 0 dB. */
  zero: number;
  shown: (position: number) => string;
  onDone: (position: number) => void;
  /** Something else (a line over the song) sets it for now, so it's faded and doesn't move. */
  follows: boolean;
  /** How loud it plays, 0 to 1 (`meterFill`); 0 while nothing plays. */
  meter: number;
  color: string;
}

/**
 * A standing fader: a well filled with the track's color up to where it's set, with a white cap across the top of the
 * fill and how loud it's playing shown inside, at full strength. A drag sets it, with `shown` over the cap, and a
 * double tap puts it back to `zero`, which a short mark shows.
 */
export function LevelFader({ label, position, zero, shown, onDone, follows, meter, color, height }: LevelProps & { height: number }) {
  const c = useColors();
  const bubble = useReadoutSize();
  const [h, setH] = useState(height);
  const fader = useFaderTouch({
    label,
    value: position,
    rest: zero,
    follows,
    shown,
    landed: (_x, y) => 1 - y / h,
    moved: (start, _dx, dy) => faderAfterDrag(start, 0, dy, h),
    onDone,
  });
  const at = fader.value * h;
  return (
    <View {...fader.props} onLayout={(e) => setH(Math.max(1, e.nativeEvent.layout.height))} hitSlop={FADER_SLOP} style={{ width: FADER_W, height, opacity: follows ? 0.5 : 1 }}>
      <View pointerEvents="none" style={{ flex: 1, borderRadius: radius.md, backgroundColor: c.well, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: at, backgroundColor: color, opacity: 0.45 }} />
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: meter * h, backgroundColor: color }} />
        {/* 0 dB. */}
        <View style={{ position: 'absolute', left: 0, width: 6, bottom: zero * h - 1, height: 2, borderTopRightRadius: 1, borderBottomRightRadius: 1, backgroundColor: c.inkFaint }} />
        <Cap style={{ left: (FADER_W - 24) / 2, width: 24, height: CAP, bottom: Math.min(h - CAP - 4, Math.max(4, at - CAP - 5)) }} />
      </View>
      {fader.dragging ? (
        // Centered on the fader and clear of the finger, in a width of its own: sized by the fader, it would have no room for its text.
        <View pointerEvents="none" style={{ position: 'absolute', left: FADER_W / 2 - bubble.half, width: 2 * bubble.half, alignItems: 'center', bottom: Math.min(h - 6, at + 22), zIndex: 2 }}>
          <ReadoutBubble text={shown(fader.value)} />
        </View>
      ) : null}
    </View>
  );
}

const CAP = 6;

/** The same fader lying on its side, as wide as the room it has, with a round cap that a thumb can find. */
export function LevelSlide({ label, position, zero, shown, onDone, follows, meter, color }: LevelProps) {
  const c = useColors();
  const bubble = useReadoutSize();
  const [w, setW] = useState(1);
  // The cap's own width is left off the travel, so it's inside the well at both ends.
  const travel = Math.max(1, w - SLIDE_H);
  const fader = useFaderTouch({
    label,
    value: position,
    rest: zero,
    follows,
    shown,
    landed: (x) => (x - SLIDE_H / 2) / travel,
    moved: (start, dx) => faderAfterSlide(start, 0, dx, travel),
    onDone,
  });
  const at = fader.value * travel;
  const bubbleAt = Math.min(w - bubble.half, Math.max(bubble.half, at + SLIDE_H / 2));
  return (
    <View {...fader.props} onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))} hitSlop={{ top: 6, bottom: 8 }} style={{ height: SLIDE_H, justifyContent: 'center', opacity: follows ? 0.5 : 1 }}>
      <View pointerEvents="none" style={{ height: 10, borderRadius: radius.pill, backgroundColor: c.well, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: at + SLIDE_H / 2, backgroundColor: color, opacity: 0.45 }} />
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: meter * w, backgroundColor: color }} />
        <View style={{ position: 'absolute', top: 0, height: 3, left: zero * travel + SLIDE_H / 2 - 1, width: 2, backgroundColor: c.inkFaint }} />
      </View>
      <Cap style={{ left: at, width: SLIDE_H, height: SLIDE_H }} />
      {fader.dragging ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: SLIDE_H + 8, left: bubbleAt - bubble.half, width: 2 * bubble.half, alignItems: 'center' }}>
          <ReadoutBubble text={shown(fader.value)} />
        </View>
      ) : null}
    </View>
  );
}

/** What a fader is held by. White on a dark screen and light alike, with an edge that shows it on a pale color. */
export function Cap({ style }: { style: { left: number; width: number; height: number; bottom?: number; top?: number } }) {
  const c = useColors();
  return <View pointerEvents="none" style={{ position: 'absolute', borderRadius: radius.pill, backgroundColor: c.cap, borderWidth: 1, borderColor: c.capEdge, ...style }} />;
}
