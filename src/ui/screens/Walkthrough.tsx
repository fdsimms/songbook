import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLUMN } from '../../core/layout';
import { PICTURE_BESIDE, WALKTHROUGH_STEPS, pictureFit, stepAt, stepCount } from '../../core/walkthrough';
import { Button } from '../kit';
import { songTileColor } from '../SongTile';
import { radius, size, space, useColors, useContentMax, weight } from '../theme';
import { WalkthroughPicture } from '../WalkthroughPicture';

/**
 * How Tinpan works, from an idea to a shared mix: one screen per step (src/core/walkthrough.ts), each with a picture of
 * the button it means (WalkthroughPicture.tsx). Opened from Settings. Skip, and Done on the last step, close it; nothing
 * here changes a song.
 */
export function Walkthrough() {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const width = useContentMax(COLUMN.form);
  const [index, setIndex] = useState(0);
  const step = stepAt(index);
  const last = index === WALKTHROUGH_STEPS.length - 1;
  // The room the page has, measured, since the page is a sheet smaller than the window on an iPad.
  const window = useWindowDimensions();
  const [page, setPage] = useState({ width: Math.min(width, window.width), height: window.height * 0.7 });
  const { scale, beside } = pictureFit({ width: Math.min(width, page.width) - 2 * space.xl, height: page.height - 2 * space.sm });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, paddingTop: Math.max(insets.top, space.lg), paddingBottom: Math.max(insets.bottom, space.lg) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.xl, paddingRight: space.md, minHeight: 44, maxWidth: width, width: '100%', alignSelf: 'center' }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.semibold }}>{stepCount(index)}</Text>
        {last ? <View /> : <Button title="Skip" kind="ghost" small onPress={close} />}
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setPage({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {/* Keyed by the step, so each starts at its top and its picture from the beginning. */}
        <ScrollView key={step.id} contentContainerStyle={{ paddingHorizontal: space.xl, paddingVertical: space.sm, gap: space.xl, flexDirection: beside ? 'row' : 'column', maxWidth: width, width: '100%', alignSelf: 'center' }}>
          <View style={beside ? { width: `${PICTURE_BESIDE * 100}%` } : undefined}>
            <WalkthroughPicture step={step} scale={scale} />
          </View>
          <View style={{ gap: space.sm, flex: beside ? 1 : undefined }}>
            <Text accessibilityRole="header" style={{ color: c.ink, fontSize: size.title, fontWeight: weight.bold, lineHeight: size.title * 1.15 }}>
              {step.title}
            </Text>
            <Text style={{ color: c.ink, fontSize: size.body, lineHeight: size.body * 1.45 }}>{step.text}</Text>
            <View accessible accessibilityLabel={`The button: ${step.button}. ${step.where}.`} style={{ gap: space.xxs, paddingTop: space.xs }}>
              <Text style={{ color: c.ink, fontSize: size.callout, fontWeight: weight.bold }}>{step.button}</Text>
              <Text style={{ color: c.inkSoft, fontSize: size.callout }}>{step.where}</Text>
            </View>
          </View>
        </ScrollView>
      </View>
      <View style={{ gap: space.lg, paddingHorizontal: space.xl, maxWidth: width, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.sm }} accessible={false}>
          {WALKTHROUGH_STEPS.map((s, i) => (
            <View key={s.id} style={{ width: i === index ? 22 : 8, height: 8, borderRadius: radius.pill, backgroundColor: i === index ? songTileColor(s.color) : c.border }} />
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
