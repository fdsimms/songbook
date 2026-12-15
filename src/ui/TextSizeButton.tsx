import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { size, useColors, useWideScale, weight } from './theme';
import { tap } from './kit';
import { useHover } from './useHover';

/**
 * Smaller or larger text, drawn as an "A" at two different sizes with a minus or a plus. The SF
 * Symbols for this (`textformat.size.smaller` / `.larger`) differ too little at toolbar size to tell
 * apart, so both read as the same "A".
 */
export function TextSizeButton({ bigger, onPress, disabled, color }: { bigger: boolean; onPress: () => void; disabled?: boolean; color?: string }) {
  const c = useColors();
  const scale = useWideScale();
  const hover = useHover();
  const diameter = Math.round(44 * scale);
  const ink = color ?? c.ink;
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={bigger ? 'Larger text' : 'Smaller text'}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width: diameter,
        height: diameter,
        borderRadius: diameter / 2,
        backgroundColor: hover.hovered && !disabled ? c.hoverWash : 'transparent',
        cursor: 'pointer',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <Text style={{ color: ink, fontSize: (bigger ? 24 : 15) * scale, fontWeight: weight.semibold }}>A</Text>
        <Text style={{ color: ink, fontSize: size.small * scale, fontWeight: weight.semibold }}>{bigger ? '+' : '−'}</Text>
      </View>
    </Pressable>
  );
}
