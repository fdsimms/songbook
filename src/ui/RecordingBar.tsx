import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { levelBars, type LevelBar } from '../core/levels';
import { formatTime } from '../core/timeline';
import { Button, Icon } from './kit';
import { TooLoud } from './song/Meter';
import { radius, size, space, tabular, useColors, useSongLayout, weight } from './theme';

/** The widest the bar's buttons grow, on a phone turned sideways and in a roomy window. */
const WIDEST = 480;
/** The red button. */
const BUTTON_H = 56;
/** How tall the bar is over the safe area while nothing records: what floats over it (`ActivityToast`) clears it by this much. */
export const RECORDING_BAR_H = BUTTON_H + 2 * space.md;

/**
 * The bar along the bottom of a screen that records something of its own (the Takes tab, Scraps): one wide red button, and
 * while it records the time and how loud it's been over the button that stops it. `mark` is a button beside it while it
 * records (Mark this moment): over it upright, to its left sideways.
 */
export function RecordingBar({
  recording,
  starting,
  saving,
  position,
  level,
  tooLoud,
  available,
  disabled,
  bottom,
  title,
  stopTitle,
  onPress,
  mark,
}: {
  recording: boolean;
  /** Record was tapped and it hasn't begun yet. */
  starting: boolean;
  /** The recording that just stopped is still being saved. Another can be started meanwhile. */
  saving: boolean;
  /** Seconds into the recording. */
  position: number;
  level: number;
  tooLoud: boolean;
  /** Whether this device can record at all; says where it works when it can't. */
  available: boolean;
  disabled?: boolean;
  /** The safe area under the bar. */
  bottom: number;
  title: string;
  stopTitle: string;
  onPress: () => void;
  mark?: React.ReactNode;
}) {
  const c = useColors();
  const sideways = useSongLayout().slimBand;
  return (
    <View style={{ paddingTop: sideways ? space.sm : space.md, paddingHorizontal: space.lg, paddingBottom: Math.max(bottom, sideways ? space.sm : space.md), borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
      <View style={{ gap: sideways ? space.sm : space.md, width: '100%', maxWidth: WIDEST, alignSelf: 'center' }}>
        {recording ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              {/* As wide for "10:00" as for "0:03", so the bars beside it don't move. */}
              <Text style={{ minWidth: 84, color: c.ink, fontSize: size.title, fontWeight: weight.bold, ...tabular }}>{formatTime(Math.max(0, position))}</Text>
              <LevelBars level={level} at={position} />
            </View>
            {tooLoud ? <TooLoud /> : null}
          </>
        ) : null}
        <View style={{ flexDirection: sideways ? 'row' : 'column', gap: sideways ? space.sm : space.md }}>
          {recording ? mark : null}
          <Button title={recording ? stopTitle : title} icon={recording ? 'stop.fill' : 'circle.fill'} kind="record" busy={starting && !recording} waiting={saving && !recording} disabled={disabled} onPress={onPress} style={sideways ? { flex: 1 } : { minHeight: BUTTON_H }} />
        </View>
        {!available ? (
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

/** The last few seconds of the microphone's level as moving bars, the newest at the right (src/core/levels.ts `levelBars`): how loud the recording is, and that it's being heard at all. `at` is the recording's time. */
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
