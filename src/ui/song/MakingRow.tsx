import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Body } from '../kit';
import { radius, size, space, useColors } from '../theme';

/**
 * A track's clean up or pitch correction being made: the spinner and what's being made, and once the
 * work reports how far along it is (`done`, 0 to 1), the percent and a bar under it. The row keeps its
 * height as the bar arrives, so nothing below it moves.
 */
export function MakingRow({ label, done, small }: { label: string; done?: number; small?: boolean }) {
  const c = useColors();
  const percent = done === undefined ? null : Math.round(done * 100);
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <ActivityIndicator size="small" color={c.inkSoft} />
        <Body soft style={{ flex: 1, ...(small ? { fontSize: size.small } : {}) }}>{label}</Body>
        {percent !== null ? <Body soft style={small ? { fontSize: size.small } : undefined}>{`${percent}%`}</Body> : null}
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={percent === null ? undefined : { min: 0, max: 100, now: percent }} style={{ height: 3, borderRadius: radius.xxs, backgroundColor: c.fill }}>
        {done !== undefined ? <View style={{ width: `${done * 100}%`, height: 3, borderRadius: radius.xxs, backgroundColor: c.accent }} /> : null}
      </View>
    </View>
  );
}
