import React from 'react';
import { Text, View } from 'react-native';
import { IconButton } from './kit';
import { size, useColors, useWideScale, weight } from './theme';

/**
 * Smaller or larger text, drawn as an "A" at two different sizes with a minus or a plus. The SF
 * Symbols for this (`textformat.size.smaller` / `.larger`) differ too little at toolbar size to tell
 * apart, so both read as the same "A".
 */
export function TextSizeButton({ bigger, onPress, disabled, color }: { bigger: boolean; onPress: () => void; disabled?: boolean; color?: string }) {
  const c = useColors();
  const scale = useWideScale();
  const ink = color ?? c.ink;
  return (
    <IconButton label={bigger ? 'Larger text' : 'Smaller text'} disabled={disabled} onPress={onPress}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <Text style={{ color: ink, fontSize: (bigger ? size.clock : size.callout) * scale, fontWeight: weight.semibold }}>A</Text>
        <Text style={{ color: ink, fontSize: size.small * scale, fontWeight: weight.semibold }}>{bigger ? '+' : '\u2212'}</Text>
      </View>
    </IconButton>
  );
}
