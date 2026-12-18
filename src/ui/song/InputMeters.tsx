import React from 'react';
import { Text, View } from 'react-native';
import { radius, size, space, tabular, useColors } from '../theme';

/**
 * One bar per input while several inputs of an interface record at once (the transport's
 * `inputMeters`), in place of the single microphone bar. Each is labeled with its input number and goes
 * red where that input is about to clip.
 */
export function InputMeters({ meters }: { meters: { label: string; short: string; level: number }[] }) {
  const c = useColors();
  return (
    <View accessible accessibilityLabel={meters.map((m) => `${m.label}, ${Math.round(Math.min(1, m.level) * 100)} percent`).join('. ')} style={{ flexDirection: 'row', gap: space.xs, width: 200 }}>
      {meters.map((m) => (
        <View key={m.label} style={{ flex: 1, alignItems: 'center', gap: space.xxs }}>
          <View style={{ alignSelf: 'stretch', height: 6, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
            <View style={{ width: `${Math.min(1, Math.sqrt(m.level)) * 100}%`, height: 6, backgroundColor: m.level > 0.95 ? c.record : c.accent }} />
          </View>
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny, ...tabular }}>{m.short}</Text>
        </View>
      ))}
    </View>
  );
}
