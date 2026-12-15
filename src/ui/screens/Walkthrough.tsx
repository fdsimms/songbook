import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLUMN } from '../../core/layout';
import { WALKTHROUGH_STEPS, stepAt, stepCount } from '../../core/walkthrough';
import { Button, Icon } from '../kit';
import { radius, size, space, useColors, useContentMax, weight } from '../theme';

/**
 * The first-run walkthrough, from an idea to a shared mix: one screen per step (src/core/walkthrough.ts),
 * each naming the button it means. Opened by itself on a first launch (src/state/useWalkthrough.ts) and
 * from Settings. Skip, and Done on the last step, close it; nothing here changes a song.
 */
export function Walkthrough() {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const width = useContentMax(COLUMN.form);
  const [index, setIndex] = useState(0);
  const step = stepAt(index);
  const last = index === WALKTHROUGH_STEPS.length - 1;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, paddingTop: Math.max(insets.top, space.lg), paddingBottom: Math.max(insets.bottom, space.lg) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, minHeight: 44, maxWidth: width, width: '100%', alignSelf: 'center' }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.semibold }}>{stepCount(index)}</Text>
        {last ? <View /> : <Button title="Skip" kind="ghost" small onPress={close} />}
      </View>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: space.lg, gap: space.lg, maxWidth: width, width: '100%', alignSelf: 'center' }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={step.icon} color={c.ink} size={32} fallback={step.fallback} />
        </View>
        <Text accessibilityRole="header" style={{ color: c.ink, fontSize: size.title, fontWeight: weight.bold, lineHeight: size.title * 1.15 }}>
          {step.title}
        </Text>
        <Text style={{ color: c.ink, fontSize: size.body, lineHeight: size.body * 1.45 }}>{step.text}</Text>
        <View style={{ gap: space.xs, backgroundColor: c.fill, borderRadius: radius.md, padding: space.md }}>
          <Text style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold, textTransform: 'uppercase', letterSpacing: 0.6 }}>The button</Text>
          <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>{step.button}</Text>
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>{step.where}</Text>
        </View>
      </ScrollView>
      <View style={{ gap: space.md, paddingHorizontal: space.lg, maxWidth: width, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.sm }} accessible={false}>
          {WALKTHROUGH_STEPS.map((s, i) => (
            <View key={s.id} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === index ? c.ink : c.border }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {index > 0 ? <Button title="Back" onPress={() => setIndex(index - 1)} style={{ flex: 1 }} /> : null}
          <Button title={last ? 'Done' : 'Next'} kind="primary" onPress={last ? close : () => setIndex(index + 1)} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}
