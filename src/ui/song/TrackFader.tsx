import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { lineIsOn, panLabel, snapPan } from '../../core/lines';
import { meterFill } from '../../core/meters';
import type { Track } from '../../core/types';
import { faderOf, volumeLabel, volumeOfFader } from '../../core/volume';
import { useTrackMeter } from '../../state/meters';
import { radius, size, useColors, weight } from '../theme';
import { useScrollHold } from './ScrollHold';

/** Two taps this close together put the volume back to 0 dB, or the pan back to the center. */
const DOUBLE_TAP_MS = 300;

/** Half the widest a readout bubble gets ("100% right"), so one over the pan slider's ends stays on the header. */
const READOUT_HALF_WIDTH = 44;
const READOUT_HEIGHT = 26;

/** What a slider is set to, in a bubble beside the finger for as long as it is dragged. */
function Readout({ text }: { text: string }) {
  const c = useColors();
  return (
    <View pointerEvents="none" style={{ height: READOUT_HEIGHT, justifyContent: 'center', paddingHorizontal: 9, borderRadius: radius.sm, backgroundColor: c.ink }}>
      <Text numberOfLines={1} style={{ color: c.bg, fontSize: size.small, fontWeight: weight.semibold }}>
        {text}
      </Text>
    </View>
  );
}

/**
 * A track's volume as a vertical fader in its header, the same volume the track panel's slider sets
 * (src/core/volume.ts), with how loud the track is playing filling the groove behind it. A drag sets it,
 * with its dB beside the finger, and a double tap puts it back to 0 dB. While a volume line is on, the line
 * sets it and the fader waits.
 */
export function TrackFader({ track, color, height, selected, edit }: { track: Track; color: string; height: number; selected: boolean; edit: (changes: { volume: number }) => void }) {
  const c = useColors();
  const meter = useTrackMeter(track.id);
  const hold = useScrollHold('down');
  const follows = lineIsOn(track, 'volume');
  const [fader, setFader] = useState(faderOf(track.volume));
  useEffect(() => setFader(faderOf(track.volume)), [track.volume]);
  const [dragging, setDragging] = useState(false);
  const [h, setH] = useState(height);
  const latest = useRef({ fader, h, edit, follows, volume: track.volume });
  latest.current = { fader, h, edit, follows, volume: track.volume };
  const start = useRef(0);
  const moved = useRef(false);
  const lastTap = useRef(0);
  const responder = useMemo(() => {
    const at = (y: number) => Math.min(1, Math.max(0, 1 - y / latest.current.h));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !latest.current.follows,
      onMoveShouldSetPanResponder: () => !latest.current.follows,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        hold(true);
        moved.current = false;
        start.current = at(e.nativeEvent.locationY);
      },
      onPanResponderMove: (_e, g) => {
        if (!moved.current && Math.abs(g.dy) < 3) return;
        moved.current = true;
        setDragging(true);
        setFader(Math.min(1, Math.max(0, start.current - g.dy / latest.current.h)));
      },
      onPanResponderRelease: (_e, g) => {
        hold(false);
        setDragging(false);
        if (moved.current) {
          const v = volumeOfFader(Math.min(1, Math.max(0, start.current - g.dy / latest.current.h)));
          setFader(faderOf(v));
          latest.current.edit({ volume: v });
          return;
        }
        const now = Date.now();
        if (now - lastTap.current < DOUBLE_TAP_MS) {
          lastTap.current = 0;
          setFader(faderOf(1));
          latest.current.edit({ volume: 1 });
        } else lastTap.current = now;
      },
      onPanResponderTerminate: () => {
        hold(false);
        setDragging(false);
        setFader(faderOf(latest.current.volume));
      },
    });
  }, [hold]);
  const level = meter ? meterFill(meter.level) : 0;
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={`${track.name} volume`}
      accessibilityValue={{ text: follows ? 'Follows the line' : volumeLabel(volumeOfFader(fader)) }}
      accessibilityActions={follows ? [] : [{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (follows) return;
        const v = Math.min(1, Math.max(0, fader + (e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05)));
        setFader(v);
        edit({ volume: volumeOfFader(v) });
      }}
      onLayout={(e) => setH(Math.max(1, e.nativeEvent.layout.height))}
      style={{ width: 30, height, borderRadius: radius.sm - 2, backgroundColor: selected ? c.bg : c.fill, opacity: follows ? 0.4 : 1 }}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${level * 100}%`, backgroundColor: color, opacity: 0.55 }} />
      {/* 0 dB. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 4, right: 4, bottom: `${faderOf(1) * 100}%`, height: 1, backgroundColor: c.inkFaint }} />
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: -3, right: -3, bottom: `${fader * 100}%`, marginBottom: -5, height: 10, borderRadius: 3, backgroundColor: c.bg, borderWidth: 1.5, borderColor: c.ink }}
      />
      {/* Beside the cap, on the header's side, where the finger isn't. Kept inside the row at the fader's ends. */}
      {dragging ? (
        // A width of its own: the fader is 30 wide, so a bubble sized by its parent would have no room and truncate its text.
        <View pointerEvents="none" style={{ position: 'absolute', right: 38, width: 2 * READOUT_HALF_WIDTH, alignItems: 'flex-end', bottom: Math.min(h - READOUT_HEIGHT + 8, Math.max(-8, fader * h - READOUT_HEIGHT / 2)) }}>
          <Readout text={volumeLabel(volumeOfFader(fader))} />
        </View>
      ) : null}
    </View>
  );
}

/** A track's pan as a short left and right slider under its buttons. A drag sets it, with where it is beside the finger, and a double tap puts it back to the center. */
export function TrackPan({ track, selected, edit }: { track: Track; selected: boolean; edit: (changes: { pan: number }) => void }) {
  const c = useColors();
  const follows = lineIsOn(track, 'pan');
  const [pan, setPan] = useState(track.pan);
  useEffect(() => setPan(track.pan), [track.pan]);
  const [dragging, setDragging] = useState(false);
  const lastTap = useRef(0);
  const [w, setW] = useState(1);
  const latest = useRef({ w, edit, follows, pan: track.pan });
  latest.current = { w, edit, follows, pan: track.pan };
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
        },
        onPanResponderMove: (_e, g) => {
          setDragging(true);
          setPan(Math.min(1, Math.max(-1, start.current + (2 * g.dx) / latest.current.w)));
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
    setPan(0);
    edit({ pan: 0 });
  };
  const bubbleAt = Math.min(w - READOUT_HALF_WIDTH, Math.max(READOUT_HALF_WIDTH, at * w));
  return (
    <View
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
        <View pointerEvents="none" style={{ height: 2, borderRadius: 1, backgroundColor: selected ? c.inkFaint : c.fill }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '50%', width: 1, height: 8, backgroundColor: c.inkFaint }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: at * w - 5, width: 10, height: 10, borderRadius: 5, backgroundColor: c.ink }} />
      </Pressable>
      {/* Above the dot, over the buttons, so the finger doesn't hide it. */}
      {dragging ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 22, left: bubbleAt - READOUT_HALF_WIDTH, width: 2 * READOUT_HALF_WIDTH, alignItems: 'center' }}>
          <Readout text={panLabel(snapPan(pan))} />
        </View>
      ) : null}
    </View>
  );
}
