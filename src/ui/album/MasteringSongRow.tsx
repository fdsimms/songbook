import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { barPosition, TRIM_MAX, TRIM_MIN, TRIM_STEP, type SongOutcome } from '../../core/albumMaster';
import { dbLabel } from '../../core/loudness';
import type { SongColorKey } from '../../core/songColor';
import { Icon, IconButton } from '../kit';
import { SongTile } from '../SongTile';
import { radius, size, space, tabular, useColors, weight } from '../theme';

/** A trim as the row shows it: "0 dB", "+2 dB", "−3 dB". */
export function trimLabel(db: number): string {
  return db === 0 ? '0 dB' : `${db > 0 ? '+' : '−'}${Math.abs(db)} dB`;
}

/**
 * One song on the Mastering screen: its track number and title, how loud it was mixed and how loud it
 * will be shared, a bar with both (and the album's loudness as a line), its trim, and a note when the
 * limiter has to hold it down hard to get there. While it's measured, a spinner; when it can't be, why.
 * `MasteringSkeleton` (src/ui/skeletons/Mastering.tsx) is laid out as this is.
 */
export function MasteringSongRow({
  n,
  title,
  color,
  outcome,
  failure,
  waiting,
  target,
  trim,
  onTrim,
}: {
  n: number;
  title: string;
  color: SongColorKey;
  /** Null while it's measured or when it can't be (`failure`). */
  outcome: SongOutcome | null;
  failure: string | null;
  /** The song itself is still being read, before it can be measured: its trim can't be changed yet. */
  waiting?: boolean;
  /** The album's loudness (LUFS), drawn as a line; null as mixed, which has no trims either. */
  target: number | null;
  trim: number;
  onTrim: (db: number) => void;
}) {
  const c = useColors();
  return (
    <View style={{ padding: space.md, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <SongTile color={color} text={String(n)} side={34} />
        <View style={{ flex: 1, gap: space.xxs }}>
          <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>
            {title}
          </Text>
          {outcome?.mixed != null ? <Text style={{ color: c.inkSoft, fontSize: size.tiny, ...tabular }}>Mixed at {dbLabel(outcome.mixed)} LUFS</Text> : null}
        </View>
        {outcome?.out != null ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold, ...tabular }}>{dbLabel(outcome.out)}</Text>
            <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>LUFS</Text>
          </View>
        ) : !outcome && !failure ? (
          <ActivityIndicator accessibilityLabel={`Measuring ${title}`} color={c.inkSoft} />
        ) : null}
      </View>

      {failure ? <Text style={{ color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4 }}>{failure}</Text> : null}
      {outcome && outcome.mixed === null ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>Too quiet to measure. It's shared as it is.</Text> : null}

      {outcome?.out != null && outcome.mixed != null ? (
        <View
          accessible
          accessibilityLabel={`${title}: mixed at ${dbLabel(outcome.mixed)} LUFS, shared at ${dbLabel(outcome.out)} LUFS`}
          style={{ height: 10, borderRadius: radius.pill, backgroundColor: c.fill, marginVertical: space.xs }}
        >
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${barPosition(outcome.out) * 100}%`, borderRadius: radius.pill, backgroundColor: c.level }} />
          <View style={{ position: 'absolute', top: -3, bottom: -3, width: 2, left: `${barPosition(outcome.mixed) * 100}%`, backgroundColor: c.inkFaint }} />
          {target !== null ? <View style={{ position: 'absolute', top: -5, bottom: -5, width: 2, left: `${barPosition(target) * 100}%`, backgroundColor: c.ink }} /> : null}
        </View>
      ) : null}

      {target !== null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small }}>Trim</Text>
          <IconButton icon="minus" label={`${title} quieter`} diameter={36} background={c.fill} disabled={waiting || trim <= TRIM_MIN} onPress={() => onTrim(trim - TRIM_STEP)} fallback="−" />
          <Text style={{ width: 64, textAlign: 'center', color: c.ink, fontSize: size.small, ...tabular }}>{trimLabel(trim)}</Text>
          <IconButton icon="plus" label={`${title} louder`} diameter={36} background={c.fill} disabled={waiting || trim >= TRIM_MAX} onPress={() => onTrim(trim + TRIM_STEP)} fallback="+" />
        </View>
      ) : null}

      {outcome?.squashed ? (
        <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'flex-start' }}>
          <Icon name="exclamationmark.circle" color={c.inkSoft} size={15} fallback="!" />
          <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4 }}>
            The loudest moments are turned down {dbLabel(outcome.limited)} dB to get here, so drums lose some punch.
          </Text>
        </View>
      ) : null}
    </View>
  );
}
