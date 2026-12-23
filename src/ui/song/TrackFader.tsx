import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View, type GestureResponderEvent, type Insets } from 'react-native';
import { crossedDetent } from '../../core/detents';
import { faderAfterDrag, fingerLanded, fingerLifted, isFaderDrag, mayTick } from '../../core/faderTouch';
import { lineIsOn, panLabel, snapPan } from '../../core/lines';
import { meterFill } from '../../core/meters';
import type { Track } from '../../core/types';
import { faderOf, volumeLabel, volumeOfFader } from '../../core/volume';
import { useTrackMeter } from '../../state/meters';
import { useTextScale } from '../AppFont';
import { tap } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';
import { useScrollHold } from './ScrollHold';

/** Two taps this close together put the volume back to 0 dB, or the pan back to the center. */
const DOUBLE_TAP_MS = 300;

/** When a fader last ticked, shared by all of them so fingers crossing 0 dB together give one tick, not a buzz. */
let lastTickAt = 0;

/**
 * How far past its 30 points a fader still takes a touch, sideways, so a thumb that lands beside the groove or the
 * cap still holds it. A fader with room above and below it asks for more through `hitSlop`.
 */
const FADER_SLOP: Insets = { left: 8, right: 8 };

/** Half the widest a readout bubble gets ("100% right"), so one over the pan slider's ends stays on the header, and its height. Both grow with the text. */
function useReadoutSize(): { half: number; height: number } {
  const scale = useTextScale();
  return { half: Math.round(44 * scale), height: Math.round(26 * scale) };
}

/**
 * Where a fader's readout bubble goes. `beside`: to its left, for a header with room there. `above`: over the
 * cap, for a mixer strip, where the first strip is against the screen's edge and a bubble to its left is cut off.
 */
export type Readout = 'beside' | 'above';

/** What a slider is set to, in a bubble beside the finger for as long as it is dragged. */
function ReadoutBubble({ text }: { text: string }) {
  const c = useColors();
  const { height } = useReadoutSize();
  return (
    <View pointerEvents="none" style={{ height, justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: c.ink }}>
      <Text numberOfLines={1} style={{ color: c.bg, fontSize: size.small, fontWeight: weight.semibold }}>
        {text}
      </Text>
    </View>
  );
}

/**
 * A track's volume as a vertical fader in its header and on its mixer strip, the same volume the track
 * panel's slider sets (src/core/volume.ts), with how loud the track is playing filling the groove behind it.
 * A drag sets it, with its dB beside the finger, and a double tap puts it back to 0 dB. While a volume line
 * is on, the line sets it and the fader waits.
 */
export function TrackFader({ track, color, height, selected, edit, readout, hitSlop }: { track: Track; color: string; height: number; selected: boolean; edit: (changes: { volume: number }) => void; readout?: Readout; hitSlop?: Insets }) {
  const meter = useTrackMeter(track.id);
  return (
    <LevelFader
      label={`${track.name} volume`}
      position={faderOf(track.volume)}
      zero={faderOf(1)}
      shown={(p) => volumeLabel(volumeOfFader(p))}
      onDone={(p) => edit({ volume: volumeOfFader(p) })}
      follows={lineIsOn(track, 'volume')}
      meter={meter ? meterFill(meter.level) : 0}
      color={color}
      height={height}
      selected={selected}
      readout={readout}
      hitSlop={hitSlop}
    />
  );
}

/**
 * A vertical fader: `position` 0 (bottom) to 1 (top), a line at `zero` (0 dB) and `meter` filling the
 * groove behind it. A drag sets it, with `shown` beside the finger, and a double tap puts it back to `zero`.
 * `follows`: something else (a line over the song) sets it for now, so it's faded and doesn't move.
 * Each fader follows the finger that landed on it, so fingers on several faders move them all at once.
 * While a finger is on it, it holds the page and the timeline or mixer still (ScrollHold.tsx), whichever way
 * they scroll, so neither takes the drag over.
 */
export function LevelFader({
  label,
  position,
  zero,
  shown,
  onDone,
  follows,
  meter,
  color,
  height,
  selected,
  readout = 'beside',
  hitSlop = FADER_SLOP,
}: {
  label: string;
  position: number;
  zero: number;
  shown: (position: number) => string;
  onDone: (position: number) => void;
  follows: boolean;
  /** How full the groove is, 0 to 1 (`meterFill`); 0 while nothing plays. */
  meter: number;
  color: string;
  height: number;
  selected: boolean;
  readout?: Readout;
  /** Extra touch area past the fader's edges. */
  hitSlop?: Insets;
}) {
  const c = useColors();
  const bubble = useReadoutSize();
  const holdDown = useScrollHold('down');
  const holdAcross = useScrollHold('across');
  const [fader, setFader] = useState(position);
  useEffect(() => setFader(position), [position]);
  const [dragging, setDragging] = useState(false);
  const [h, setH] = useState(height);
  const latest = useRef({ fader, h, onDone, follows, position, zero });
  latest.current = { fader, h, onDone, follows, position, zero };
  // The finger this fader follows (the first to land on it) and where it landed. Raw touches, not a PanResponder:
  // the responder system gives one view the touch at a time, so a second finger on another fader was ignored.
  const finger = useRef<number | null>(null);
  const startY = useRef(0);
  const start = useRef(0);
  const moved = useRef(false);
  const lastTap = useRef(0);
  const touch = useMemo(() => {
    const hold = (held: boolean) => {
      holdDown(held);
      holdAcross(held);
    };
    const mine = (e: GestureResponderEvent) => e.nativeEvent.changedTouches.find((t) => t.identifier === finger.current);
    const valueAt = (y: number) => faderAfterDrag(start.current, startY.current, y, latest.current.h);
    return {
      // Claims the touch from a Pressable around the fader, so a drag isn't also a tap on it.
      claim: () => !latest.current.follows,
      onTouchStart: (e: GestureResponderEvent) => {
        if (latest.current.follows || finger.current !== null) return;
        const t = e.nativeEvent.changedTouches[0];
        if (!t) return;
        finger.current = t.identifier;
        hold(true);
        fingerLanded();
        moved.current = false;
        startY.current = t.pageY;
        start.current = Math.min(1, Math.max(0, 1 - t.locationY / latest.current.h));
      },
      onTouchMove: (e: GestureResponderEvent) => {
        const t = mine(e);
        if (!t) return;
        if (!moved.current && !isFaderDrag(startY.current, t.pageY)) return;
        moved.current = true;
        setDragging(true);
        const v = valueAt(t.pageY);
        const now = Date.now();
        if (crossedDetent(latest.current.fader, v, [latest.current.zero]) && mayTick(lastTickAt, now)) {
          lastTickAt = now;
          tap();
        }
        setFader(v);
      },
      onTouchEnd: (e: GestureResponderEvent) => {
        const t = mine(e);
        if (!t) return;
        finger.current = null;
        hold(false);
        setDragging(false);
        if (moved.current) {
          const p = valueAt(t.pageY);
          setFader(p);
          latest.current.onDone(p);
          fingerLifted();
          return;
        }
        const now = Date.now();
        if (now - lastTap.current < DOUBLE_TAP_MS) {
          lastTap.current = 0;
          tap();
          setFader(latest.current.zero);
          latest.current.onDone(latest.current.zero);
        } else lastTap.current = now;
        fingerLifted();
      },
      onTouchCancel: (e: GestureResponderEvent) => {
        if (!mine(e)) return;
        finger.current = null;
        hold(false);
        fingerLifted();
        setDragging(false);
        setFader(latest.current.position);
      },
    };
  }, [holdDown, holdAcross]);
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: follows ? 'Follows the line' : shown(fader) }}
      accessibilityActions={follows ? [] : [{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (follows) return;
        const v = Math.min(1, Math.max(0, fader + (e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05)));
        setFader(v);
        onDone(v);
      }}
      onLayout={(e) => setH(Math.max(1, e.nativeEvent.layout.height))}
      hitSlop={hitSlop}
      style={{ width: 30, height, borderRadius: radius.xs, backgroundColor: selected ? c.bg : c.fill, opacity: follows ? 0.4 : 1 }}
      onStartShouldSetResponder={touch.claim}
      onResponderTerminationRequest={() => false}
      onTouchStart={touch.onTouchStart}
      onTouchMove={touch.onTouchMove}
      onTouchEnd={touch.onTouchEnd}
      onTouchCancel={touch.onTouchCancel}
    >
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${meter * 100}%`, backgroundColor: color, opacity: 0.55 }} />
      {/* 0 dB. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 4, right: 4, bottom: `${zero * 100}%`, height: 1, backgroundColor: c.inkFaint }} />
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: -3, right: -3, bottom: `${fader * 100}%`, marginBottom: -space.xs, height: 10, borderRadius: radius.xxs, backgroundColor: c.bg, borderWidth: stroke.ring, borderColor: c.ink }}
      />
      {/* Beside the cap, on the header's side, where the finger isn't. Kept inside the row at the fader's ends. */}
      {dragging ? (
        // A width of its own: the fader is 30 wide, so a bubble sized by its parent would have no room and truncate its text.
        <View
          pointerEvents="none"
          style={
            readout === 'above'
              ? // Centered on the fader and clear of the finger, so it stays inside the strip.
                { position: 'absolute', left: 15 - bubble.half, width: 2 * bubble.half, alignItems: 'center', bottom: fader * h + 28 }
              : { position: 'absolute', right: 38, width: 2 * bubble.half, alignItems: 'flex-end', bottom: Math.min(h - bubble.height + 8, Math.max(-8, fader * h - bubble.height / 2)) }
          }
        >
          <ReadoutBubble text={shown(fader)} />
        </View>
      ) : null}
    </View>
  );
}

/** A track's pan as a short left and right slider under its buttons. A drag sets it, with where it is beside the finger, and a double tap puts it back to the center. */
export function TrackPan({ track, selected, edit }: { track: Track; selected: boolean; edit: (changes: { pan: number }) => void }) {
  const c = useColors();
  const bubble = useReadoutSize();
  const follows = lineIsOn(track, 'pan');
  const [pan, setPan] = useState(track.pan);
  useEffect(() => setPan(track.pan), [track.pan]);
  const [dragging, setDragging] = useState(false);
  const lastTap = useRef(0);
  const [w, setW] = useState(1);
  const latest = useRef({ w, edit, follows, pan: track.pan, shown: track.pan });
  latest.current = { ...latest.current, w, edit, follows, pan: track.pan };
  const start = useRef(0);
  const responder = useMemo(
    () =>
      PanResponder.create({
        // Only a sideways drag takes it, so a finger going up or down the screen still scrolls the page.
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_e, g) => !latest.current.follows && Math.abs(g.dx) > 4 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
            start.current = latest.current.pan;
          latest.current.shown = latest.current.pan;
        },
        onPanResponderMove: (_e, g) => {
          setDragging(true);
          const v = Math.min(1, Math.max(-1, start.current + (2 * g.dx) / latest.current.w));
          if (crossedDetent(snapPan(latest.current.shown), snapPan(v), [0])) tap();
          latest.current.shown = v;
          setPan(v);
        },
        onPanResponderRelease: (_e, g) => {
          setDragging(false);
          const v = snapPan(Math.min(1, Math.max(-1, start.current + (2 * g.dx) / latest.current.w)));
          setPan(v);
          latest.current.edit({ pan: v });
        },
        onPanResponderTerminate: () => {
          setDragging(false);
          setPan(latest.current.pan);
        },
      }),
    [],
  );
  const at = (pan + 1) / 2;
  // A tap is not a drag, so it never reaches the responder above: the Pressable inside sees it, and two close together centre it.
  const onTap = () => {
    if (follows) return;
    const now = Date.now();
    if (now - lastTap.current >= DOUBLE_TAP_MS) {
      lastTap.current = now;
      return;
    }
    lastTap.current = 0;
    tap();
    setPan(0);
    edit({ pan: 0 });
  };
  const bubbleAt = Math.min(w - bubble.half, Math.max(bubble.half, at * w));
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${track.name} left and right`}
      accessibilityValue={{ text: follows ? 'Follows the line' : panLabel(snapPan(pan)) }}
      accessibilityActions={follows ? [] : [{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (follows) return;
        const v = snapPan(Math.min(1, Math.max(-1, pan + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))));
        setPan(v);
        edit({ pan: v });
      }}
      onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))}
      hitSlop={{ top: 6, bottom: 6 }}
      style={{ height: 14, justifyContent: 'center', opacity: follows ? 0.4 : 1 }}
      {...responder.panHandlers}
    >
      <Pressable accessible={false} onPress={onTap} style={{ height: 14, justifyContent: 'center' }}>
        <View pointerEvents="none" style={{ height: 2, borderRadius: radius.pill, backgroundColor: selected ? c.inkFaint : c.fill }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '50%', width: 1, height: 8, backgroundColor: c.inkFaint }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: at * w - 5, width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c.ink }} />
      </Pressable>
      {/* Above the dot, over the buttons, so the finger doesn't hide it. */}
      {dragging ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 22, left: bubbleAt - bubble.half, width: 2 * bubble.half, alignItems: 'center' }}>
          <ReadoutBubble text={panLabel(snapPan(pan))} />
        </View>
      ) : null}
    </View>
  );
}
