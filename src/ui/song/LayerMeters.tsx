import React from 'react';
import { Text, View } from 'react-native';
import { tooLoud } from '../../core/levels';
import { meterFill, meterOver, type MeterState } from '../../core/meters';
import { useMixMeter } from '../../state/meters';
import { size, space, useColors, weight } from '../theme';

/** A meter's bar and its peak mark, filling its parent (also drawn thin over the transport's scrubber). */
export function MeterBar({ meter, color }: { meter: MeterState; color: string }) {
  const c = useColors();
  const over = meterOver(meter, Date.now() / 1000);
  const fill = meterFill(meter.level);
  const peak = meterFill(meter.peak);
  return (
    <>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${fill * 100}%`, backgroundColor: tooLoud(meter.level) ? c.record : color }} />
      {peak > 0 ? <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, left: `${peak * 100}%`, marginLeft: -2, backgroundColor: over ? c.record : c.inkSoft }} /> : null}
    </>
  );
}

/** How loud the whole mix is while the song plays, and a line once it has gone over full volume. */
export function MixMeter() {
  const c = useColors();
  const mix = useMixMeter();
  if (!mix) return null;
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} accessibilityLabel="Mix level">
        <Text style={{ width: 28, color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>Mix</Text>
        <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.fill, overflow: 'hidden' }}>
          <MeterBar meter={mix.meter} color={c.accent} />
        </View>
      </View>
      {mix.wentOver ? (
        <Text accessibilityLiveRegion="polite" style={{ color: c.record, fontSize: size.small, fontWeight: weight.medium }}>
          The mix went over full volume. Turn some tracks down.
        </Text>
      ) : null}
    </View>
  );
}
