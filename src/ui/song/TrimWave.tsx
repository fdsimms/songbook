import React, { useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';
import { LEAST_SAMPLE_SECONDS } from '../../core/drumRows';
import { secondsLabel, trimOf } from '../../core/drumSamples';
import type { DrumSample } from '../../core/types';
import { PEAK_BUCKET, usePeaks } from '../../state/peaks';
import { radius, size, space, tabular, useColors } from '../theme';
import { Waveform } from '../Waveform';
import { useScrollHold } from './ScrollHold';

const HEIGHT = 120;
/** How wide a handle is to a finger. */
const GRIP = 44;
/** How far VoiceOver's swipe moves an end. */
const NUDGE = 0.01;

/**
 * A drum sound's waveform with a handle where it starts and one where it ends, dragged to trim it. What's
 * outside them is faint. The file isn't changed: `onTrim` only keeps the two times (undefined for the file's own).
 */
export function TrimWave({ sample, path, ensureDownloaded, color, disabled, onTrim }: { sample: DrumSample; path: string; ensureDownloaded: (path: string) => Promise<void>; color: string; disabled: boolean; onTrim: (patch: { start?: number; end?: number }) => void }) {
  const c = useColors();
  const peaks = usePeaks(path, ensureDownloaded);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<{ start: number; end: number } | null>(null);
  const { start, end } = drag ?? trimOf(sample);
  const x = (t: number) => (t / sample.duration) * width;
  return (
    <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.surface }}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: HEIGHT }}>
        {width > 0 ? (
          <>
            <Waveform peaks={peaks} bucket={PEAK_BUCKET} offset={0} length={sample.duration} width={width} height={HEIGHT} color={color} />
            {/* What's trimmed off, washed out. */}
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: x(start), backgroundColor: c.surface, opacity: 0.75 }} />
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: x(end), right: 0, backgroundColor: c.surface, opacity: 0.75 }} />
            {(['start', 'end'] as const).map((which) => (
              <Handle
                key={which}
                label={which === 'start' ? 'Start' : 'End'}
                at={x(which === 'start' ? start : end)}
                time={which === 'start' ? start : end}
                perPoint={sample.duration / width}
                disabled={disabled}
                clamp={(t) => (which === 'start' ? Math.min(Math.max(0, t), end - LEAST_SAMPLE_SECONDS) : Math.max(Math.min(sample.duration, t), start + LEAST_SAMPLE_SECONDS))}
                onDrag={(t) => setDrag({ start, end, [which]: t })}
                onDone={(t) => {
                  setDrag(null);
                  onTrim(which === 'start' ? { start: t > 0 ? t : undefined } : { end: t < sample.duration ? t : undefined });
                }}
              />
            ))}
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: c.inkSoft, fontSize: size.tiny, ...tabular }}>{`Start ${secondsLabel(start)}`}</Text>
        <Text style={{ color: c.inkSoft, fontSize: size.tiny, ...tabular }}>{`End ${secondsLabel(end)}`}</Text>
      </View>
    </View>
  );
}

function Handle({ label, at, time, perPoint, disabled, clamp, onDrag, onDone }: { label: string; at: number; time: number; perPoint: number; disabled: boolean; clamp: (t: number) => number; onDrag: (t: number) => void; onDone: (t: number) => void }) {
  const c = useColors();
  const hold = useScrollHold('down');
  // Read by the responder, which is made once.
  const now = useRef({ time, perPoint, disabled, clamp, onDrag, onDone });
  now.current = { time, perPoint, disabled, clamp, onDrag, onDone };
  const from = useRef(0);
  const [pan] = useState(() => {
    const let_go = (dx: number) => {
      hold(false);
      now.current.onDone(now.current.clamp(from.current + dx * now.current.perPoint));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !now.current.disabled,
      onPanResponderGrant: () => {
        from.current = now.current.time;
        hold(true);
      },
      onPanResponderMove: (_, g) => now.current.onDrag(now.current.clamp(from.current + g.dx * now.current.perPoint)),
      onPanResponderRelease: (_, g) => let_go(g.dx),
      onPanResponderTerminate: (_, g) => let_go(g.dx),
      onPanResponderTerminationRequest: () => false,
    });
  });
  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: secondsLabel(time) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => !disabled && onDone(clamp(time + (e.nativeEvent.actionName === 'increment' ? NUDGE : -NUDGE)))}
      style={{ position: 'absolute', top: 0, bottom: 0, left: at - GRIP / 2, width: GRIP, alignItems: 'center', cursor: 'pointer' }}
    >
      <View style={{ width: 20, height: 14, borderRadius: radius.xs, backgroundColor: c.ink }} />
      <View style={{ width: 3, flex: 1, backgroundColor: c.ink }} />
    </View>
  );
}
