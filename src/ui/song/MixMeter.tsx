import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { markFill, METER_MARKS, meterFill, peakLabel } from '../../core/meters';
import { tooLoud } from '../../core/levels';
import { clearHeldPeak, useHeldPeak, useMixMeter } from '../../state/meters';
import { useTextScale } from '../AppFont';
import { dim, radius, size, stroke, tabular, useColors } from '../theme';

const BAR_W = 20;
const LINE_H = 13;

/**
 * The whole mix's meter on the mixer: a bar half a fader's width, with no cap, beside a dB scale, so it doesn't read as a fader, and
 * under it the loudest it has been, which stays after the song stops until it's tapped.
 */
export function MixMeter({ height }: { height: number }) {
  const c = useColors();
  const scale = useTextScale();
  const mix = useMixMeter();
  const held = useHeldPeak();
  const over = held !== null && tooLoud(held);
  const label = peakLabel(held);
  return (
    <>
      <View accessible accessibilityLabel={mix?.wentOver ? 'Mix level, went over full volume' : 'Mix level'} style={{ alignSelf: 'center', width: BAR_W + 12 + Math.round(22 * scale), height }}>
        <View style={{ position: 'absolute', left: 4, top: 0, bottom: 0, width: BAR_W, borderRadius: radius.sm, backgroundColor: c.well, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${(mix ? meterFill(mix.meter.level) : 0) * 100}%`, backgroundColor: mix?.wentOver ? c.danger : c.level }} />
        </View>
        {METER_MARKS.map((db) => {
          const y = (1 - markFill(db)) * height;
          return (
            <React.Fragment key={db}>
              <View style={{ position: 'absolute', left: 4 + BAR_W + 2, width: 5, top: y, height: stroke.line, backgroundColor: c.inkFaint }} />
              {/* The top mark hangs under its line, so it stays inside the meter. */}
              <Text style={{ position: 'absolute', left: 4 + BAR_W + 10, top: db === 0 ? y : y - (LINE_H * scale) / 2, color: c.inkFaint, fontSize: size.micro, lineHeight: LINE_H, ...tabular }}>{String(db).replace('-', '−')}</Text>
            </React.Fragment>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={held === null ? 'Mix peak' : `Mix peak ${label}. Clear`}
        disabled={held === null}
        onPress={clearHeldPeak}
        hitSlop={8}
        style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}
      >
        <Text numberOfLines={1} style={{ color: over ? c.danger : c.inkSoft, fontSize: size.micro, lineHeight: LINE_H, textAlign: 'center', ...tabular }}>
          {label}
        </Text>
      </Pressable>
    </>
  );
}
