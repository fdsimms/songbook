import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { tooLoud } from '../../core/levels';
import { meterFill, meterOver, type MeterState } from '../../core/meters';
import { applyOverAdvice, overAdvice } from '../../core/overMix';
import type { Song } from '../../core/types';
import { useMixMeter, type MixMeterState } from '../../state/meters';
import type { Change } from '../../state/useSong';
import { Button } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/** A meter's bar and its peak mark, filling its parent (also drawn thin over the transport's scrubber). */
export function MeterBar({ meter, color }: { meter: MeterState; color: string }) {
  const c = useColors();
  const over = meterOver(meter, Date.now() / 1000);
  const fill = meterFill(meter.level);
  const peak = meterFill(meter.peak);
  return (
    <>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${fill * 100}%`, backgroundColor: tooLoud(meter.level) ? c.record : color }} />
      {peak > 0 ? <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, left: `${peak * 100}%`, marginLeft: -space.xxs, backgroundColor: over ? c.record : c.inkSoft }} /> : null}
    </>
  );
}

/** How loud the whole mix is while the song plays, and a line once it has gone over full volume. */
export function MixMeter({ song, change }: { song: Song; change: Change }) {
  const c = useColors();
  const mix = useMixMeter();
  if (!mix) return null;
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} accessibilityLabel="Mix level">
        <Text style={{ width: 28, color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>Mix</Text>
        <View style={{ flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
          <MeterBar meter={mix.meter} color={c.level} />
        </View>
      </View>
      {mix.wentOver ? <OverNotice song={song} change={change} loudestId={mix.loudestId} /> : null}
    </View>
  );
}

/**
 * What shows once the mix has gone over full volume: which track was loudest when it did and one button
 * for what to do about it (src/core/overMix.ts), or just the warning when no track can be named. Once the
 * button is pressed it says what changed instead, until playback stops and the meter starts again.
 */
export function OverNotice({ song, change, loudestId }: { song: Song; change: Change; loudestId: MixMeterState['loudestId'] }) {
  const c = useColors();
  const [done, setDone] = useState<string | null>(null);
  const advice = loudestId ? overAdvice(song, loudestId) : null;
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: space.xs, alignItems: 'flex-start' }}>
      {done ? (
        <Text style={{ color: c.ink, fontSize: size.small }}>{done}</Text>
      ) : (
        <>
          <Text style={{ color: c.record, fontSize: size.small, fontWeight: weight.medium }}>The mix went over full volume.</Text>
          {advice ? (
            <>
              <Text style={{ color: c.ink, fontSize: size.small }}>{advice.text}</Text>
              <Button
                title={advice.label}
                kind="primary"
                small
                onPress={() => {
                  change((s) => applyOverAdvice(s, advice, new Date()), { now: true });
                  setDone(advice.done);
                }}
              />
            </>
          ) : (
            <Text style={{ color: c.ink, fontSize: size.small }}>Turn some tracks down.</Text>
          )}
        </>
      )}
    </View>
  );
}
