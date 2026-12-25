import React, { createContext, useContext, useEffect, useState } from 'react';
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { Label } from './kit';
import { dim, radius, size, space, useColors } from './theme';
import { Waveform } from './Waveform';

/**
 * What a screen draws while what's on it is read (iCloud can take a moment): the screen itself, with its headings, labels,
 * outlines and buttons drawn for real and only what's still coming in gray. Each screen's own is in `src/ui/skeletons/`.
 *
 * A gray shape takes its size from the same text style, padding and tokens as what it stands for (`GhostText`, `GhostPill`),
 * so nothing moves when the real thing takes its place, at any text size. Change a screen's layout, change its skeleton.
 * What's already known is drawn for real (a song's name and color come from the list it was opened from).
 */

/** How far the gray fades at the bottom of its pulse, and how long it takes to get there. */
const PULSE_LOW = 0.5;
const PULSE_MS = 800;
/** The gray is this much ink, not a token: on a `surface` card in dark mode every gray token but the text's is too close to the card to be seen. */
const GRAY = 0.16;
/** A bar's inset from the top and bottom of its line, which leaves it about as tall as the letters. */
const BAR_INSET = '20%';
/** How tall a line of text is where its style doesn't say, as a share of its size: near enough to count a paragraph's lines. */
const LINE = 1.2;

const Pulse = createContext<SharedValue<number> | null>(null);

/**
 * Wraps the gray shapes: gives them one pulse (still with Reduce Motion), turns away touches, and is read out as one thing,
 * its `label` ("Loading songs"). With no label it's nothing at all to VoiceOver, for a second part of a screen whose first has one.
 */
export function Skeleton({ label, style, children }: { label?: string; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const still = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    pulse.value = withRepeat(withTiming(PULSE_LOW, { duration: PULSE_MS, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [still, pulse]);
  return (
    <Pulse.Provider value={pulse}>
      <View
        style={style}
        pointerEvents="none"
        accessible={label !== undefined}
        accessibilityLabel={label}
        accessibilityState={label === undefined ? undefined : { busy: true }}
        accessibilityElementsHidden={label === undefined}
        importantForAccessibility={label === undefined ? 'no-hide-descendants' : 'yes'}
      >
        {children}
      </View>
    </Pulse.Provider>
  );
}

/** What's drawn inside, in ink, faded to the skeleton's gray and pulsing with it. */
function Faded({ style, children }: { style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const pulse = useContext(Pulse);
  const faded = useAnimatedStyle(() => ({ opacity: GRAY * (pulse ? pulse.value : 1) }), [pulse]);
  return <Animated.View style={[style, faded]}>{children}</Animated.View>;
}

/** One gray shape: a tile, a cover, a round button. `style` gives it its size. */
export function GhostBlock({ style }: { style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <Faded style={[{ borderRadius: radius.sm }, style, { backgroundColor: c.ink }]} />;
}

/** A gray bar in place of a line of text in `style`. `children` are words about as long as the real ones: they're never seen, and set the bar's size, which follows the text size setting. */
export function GhostText({ style, children }: { style?: StyleProp<TextStyle>; children: string }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={[style, { opacity: 0 }]}>
          {children}
        </Text>
        <GhostBlock style={{ position: 'absolute', left: 0, right: 0, top: BAR_INSET, bottom: BAR_INSET }} />
      </View>
    </View>
  );
}

/** Gray bars in place of a paragraph in `style`: as many as `children` take in the room there is, the last one short. */
export function GhostPara({ style, children }: { style: TextStyle & { fontSize: number }; children: string }) {
  const [height, setHeight] = useState(0);
  const lines = Math.round(height / (style.lineHeight ?? style.fontSize * LINE));
  return (
    <View>
      <Text onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={[style, { opacity: 0 }]}>
        {children}
      </Text>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        {Array.from({ length: lines }, (_, i) => (
          <View key={i} style={{ flex: 1 }}>
            <GhostBlock style={{ position: 'absolute', left: 0, width: i === lines - 1 && i > 0 ? '55%' : '96%', top: BAR_INSET, bottom: BAR_INSET }} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** A gray pill, badge or button, as large as its words make it: `style` is its padding, corner and least height, `textStyle` its words'. */
export function GhostPill({ style, textStyle, children }: { style?: ViewStyle; textStyle?: StyleProp<TextStyle>; children: string }) {
  return (
    <View style={[{ justifyContent: 'center' }, style]}>
      <Text numberOfLines={1} style={[textStyle, { opacity: 0 }]}>
        {children}
      </Text>
      <GhostBlock style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: style?.borderRadius ?? radius.xs }} />
    </View>
  );
}

/** A `Badge` (StatusBadge.tsx) not known yet. */
export function GhostBadge({ children }: { children: string }) {
  return (
    <GhostPill style={{ alignSelf: 'center', borderRadius: radius.xs, paddingHorizontal: space.sm, paddingVertical: space.xxs }} textStyle={{ fontSize: size.caption }}>
      {children}
    </GhostPill>
  );
}

/** Peaks of nothing in particular: loud and quiet by turns, as a recording is. */
const WAVE = Array.from({ length: 97 }, (_, i) => 0.06 + 0.6 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.23)));

/** A gray waveform, across the room it's given. */
export function GhostWave({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={[{ height, overflow: 'hidden' }, style]}>
      <Faded>
        <Waveform peaks={WAVE} bucket={1} offset={0} length={WAVE.length} width={width} height={height} color={c.ink} />
      </Faded>
    </View>
  );
}

/** A `Field` whose text is still being read: its label and its box for real. */
export function GhostField({ label, optional, multiline, children }: { label: string; optional?: boolean; multiline?: boolean; children: string }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <Label>
        {label}
        {optional ? ' (optional)' : ''}
      </Label>
      <View
        style={{
          backgroundColor: c.surface,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: radius.sm,
          paddingHorizontal: space.md,
          paddingVertical: space.smd,
          minHeight: 44,
          justifyContent: multiline ? 'flex-start' : 'center',
        }}
      >
        <GhostText style={{ fontSize: size.body }}>{children}</GhostText>
      </View>
    </View>
  );
}

/** Real controls that can't work until the rest is here: as faded as any control that can't be used, and out of reach. A single `Button` takes `disabled` instead. */
export function NotYet({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ opacity: dim.disabled }, style]}>
      {children}
    </View>
  );
}
