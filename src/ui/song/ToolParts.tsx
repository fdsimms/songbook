import React from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../kit';
import { size, space, useColors, weight } from '../theme';

/**
 * What the writing tools in Focus writing are built from. A tool used while typing is a `ToolBar` over the keyboard,
 * in place of the chord and section bar. One that's only tapped is a `ToolPanel` where the keyboard was, so the page
 * keeps its height.
 */

/** As wide as the page of lyrics over it. */
const COLUMN = { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: space.md } as const;

/** A tool's title, the part of it that's about these lyrics darker, and its buttons at the right. */
export function ToolHeader({ title, strong, children }: { title: string; strong?: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: 40 }}>
      <Text accessibilityRole="header" style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.semibold, flexShrink: 1 }}>
        {title}
        {strong ? <Text style={{ color: c.ink }}> {strong}</Text> : null}
      </Text>
      <View style={{ flexDirection: 'row', gap: space.xs }}>{children}</View>
    </View>
  );
}

/** A button beside a tool's title: small, with a finger's room. */
export function CloseTool({ title = 'Close', onPress }: { title?: string; onPress: () => void }) {
  return <Button title={title} small onPress={onPress} style={{ minHeight: 40 }} />;
}

/** What a tool says about the line, or what to do next. Its line is kept when there's nothing to say, so nothing jumps. */
export function ToolNote({ children }: { children?: string }) {
  const c = useColors();
  return (
    <Text accessibilityLiveRegion="polite" style={{ color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4, minHeight: size.small * 1.4 }}>
      {children ?? ''}
    </Text>
  );
}

export function ToolBar({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1 }}>
      <View style={[COLUMN, { paddingVertical: space.sm, gap: space.sm }]}>{children}</View>
    </View>
  );
}

/** The share of the window a panel takes at most; the rest scrolls inside it. */
const PANEL_MOST = 0.6;
/** About a keyboard's height with its bar, so the page doesn't jump as one takes the other's place. */
const PANEL_LEAST = 320;

/** `footer` is the panel's buttons, under what scrolls so they're always in reach. */
export function ToolPanel({ header, footer, children }: { header: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const most = useWindowDimensions().height * PANEL_MOST;
  return (
    <View style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, minHeight: Math.min(PANEL_LEAST, most), maxHeight: most, paddingTop: space.sm }}>
      <View style={COLUMN}>{header}</View>
      <ScrollView keyboardShouldPersistTaps="always" style={{ flexGrow: footer ? 1 : 0, flexShrink: 1 }} contentContainerStyle={[COLUMN, { paddingTop: space.sm, paddingBottom: space.md + (footer ? 0 : insets.bottom), gap: space.md }]}>
        {children}
      </ScrollView>
      {footer ? <View style={[COLUMN, { paddingTop: space.sm, paddingBottom: space.md + insets.bottom }]}>{footer}</View> : null}
    </View>
  );
}

/** A row of a tool's buttons, onto a second line where they don't fit. */
export function ToolButtons({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>{children}</View>;
}
