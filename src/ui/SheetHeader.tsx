import React, { useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { IconButton } from './kit';
import { useHover } from './useHover';
import { dim, radius, size, space, useColors, weight } from './theme';

/**
 * The bar across the top of a sheet, the same on every one, as iOS draws its own: Cancel at the left when
 * closing throws something away, the title in the middle (with what it's for under it, such as the track),
 * and Done at the right when closing keeps what was done. `leading` and `trailing` hold a sheet's own small
 * buttons (Undo, a help mark), beside Cancel and before Done.
 */
export function SheetHeader({
  title,
  subtitle,
  onDone,
  onCancel,
  undo,
  leading,
  trailing,
}: {
  title: string;
  subtitle?: string;
  onDone?: () => void;
  onCancel?: () => void;
  /** An Undo button at the left for a sheet that edits in place (notes, a tab): the step to undo, or null with none to undo. */
  undo?: (() => void) | null;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const c = useColors();
  // Both sides are as wide as the wider one's buttons, so the title stays in the middle and gives way to them instead of running under them.
  const [side, setSide] = useState(0);
  const measure = (e: LayoutChangeEvent) => {
    const width = Math.ceil(e.nativeEvent.layout.width);
    setSide((was) => Math.max(was, width));
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: space.md, paddingVertical: space.xs, gap: space.sm, backgroundColor: c.bg, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <View style={{ flex: 1, minWidth: side, flexDirection: 'row' }}>
        <View onLayout={measure} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          {onCancel ? <SheetButton title="Cancel" onPress={onCancel} /> : null}
          {undo !== undefined ? <IconButton icon="arrow.uturn.backward" label="Undo" diameter={36} color={c.accent} disabled={!undo} onPress={() => undo?.()} fallback="↶" /> : null}
          {leading}
        </View>
      </View>
      <View accessibilityRole="header" style={{ flexShrink: 1, alignItems: 'center' }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: c.ink, fontSize: size.lead, fontWeight: weight.semibold }}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.caption }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={{ flex: 1, minWidth: side, flexDirection: 'row', justifyContent: 'flex-end' }}>
        <View onLayout={measure} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          {trailing}
          {onDone ? <SheetButton title="Done" strong onPress={onDone} /> : null}
        </View>
      </View>
    </View>
  );
}

/** A word at the edge of a sheet's bar, in the accent: Done is bold, as iOS draws the one that keeps what was done. */
export function SheetButton({ title, onPress, strong, disabled }: { title: string; onPress: () => void; strong?: boolean; disabled?: boolean }) {
  const c = useColors();
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: hover.hovered && !disabled ? c.hoverWash : 'transparent', cursor: 'pointer', opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
    >
      <Text style={{ color: c.accent, fontSize: size.lead, fontWeight: strong ? weight.semibold : weight.regular }}>{title}</Text>
    </Pressable>
  );
}
