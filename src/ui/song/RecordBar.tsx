import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { levelBars, type LevelBar } from '../../core/levels';
import { formatTime } from '../../core/timeline';
import type { Transport } from '../../state/useTransport';
import { Button, Icon } from '../kit';
import { radius, size, space, tabular, useColors, useSongLayout, weight } from '../theme';
import { TooLoud } from './Meter';

/** The widest the bar's buttons grow, on a phone turned sideways. */
const WIDEST = 480;

/**
 * The bottom of the Takes tab on a phone: one wide red button that records a take, and while it records the time, how loud
 * it's been and Mark this moment over the button that stops it (beside it, sideways). A roomy window has Record in its toolbar (DeskTransport.tsx).
 */
export function RecordBar({ transport, bottom }: { transport: Transport; bottom: number }) {
  const c = useColors();
  const recording = transport.mode === 'recording';
  const marked = transport.marksMade;
  const sideways = useSongLayout().slimBand;
  return (
    <View style={{ paddingTop: sideways ? space.sm : space.md, paddingHorizontal: space.lg, paddingBottom: Math.max(bottom, sideways ? space.sm : space.md), borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
      <View style={{ gap: sideways ? space.sm : space.md, width: '100%', maxWidth: WIDEST, alignSelf: 'center' }}>
        {recording ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              {/* As wide for "10:00" as for "0:03", so the bars beside it don't move. */}
              <Text style={{ minWidth: 84, color: c.ink, fontSize: size.title, fontWeight: weight.bold, ...tabular }}>{formatTime(Math.max(0, transport.position))}</Text>
              <LevelBars level={transport.level} at={transport.position} />
            </View>
            {transport.tooLoud ? <TooLoud /> : null}
          </>
        ) : null}
        <View style={{ flexDirection: sideways ? 'row' : 'column', gap: sideways ? space.sm : space.md }}>
          {recording ? (
            <Button title={marked > 0 ? `Mark this moment (${marked})` : 'Mark this moment'} icon={marked > 0 ? 'flag.fill' : 'flag'} accessibilityLabel={marked > 0 ? `Mark this moment. ${marked} marked so far.` : undefined} onPress={transport.mark} />
          ) : null}
          <Button
            title={recording ? 'Stop recording' : 'Record a take'}
            icon={recording ? 'stop.fill' : 'circle.fill'}
            kind="record"
            onPress={() => (recording ? void transport.stop() : void transport.recordTake())}
            style={sideways ? { flex: 1 } : { minHeight: 56 }}
          />
        </View>
        {!transport.available ? (
          <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="info.circle" color={c.inkFaint} size={14} fallback="i" />
            <Text style={{ color: c.inkFaint, fontSize: size.tiny }}>Recording works in the iPhone and Mac app.</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const BARS_H = 40;
const BAR_W = 4;
const BAR_STEP = 7;

/** The last few seconds of the microphone's level as moving bars, the newest at the right (src/core/levels.ts `levelBars`): how loud the take is, and that it's being heard at all. `at` is the recording's time. */
function LevelBars({ level, at }: { level: number; at: number }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const count = Math.floor(width / BAR_STEP);
  const [heard, setHeard] = useState<LevelBar[]>([]);
  useEffect(() => {
    if (count > 0) setHeard((was) => levelBars(was, at, level, count));
  }, [level, at, count]);
  const shown = [...new Array<number>(Math.max(0, count - heard.length)).fill(0), ...heard.map((b) => b.level)];
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flex: 1, height: BARS_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {shown.map((v, i) => (
        <View key={i} style={{ width: BAR_W, height: Math.max(BAR_W, Math.min(1, Math.sqrt(v)) * BARS_H), borderRadius: radius.pill, backgroundColor: c.record }} />
      ))}
    </View>
  );
}
