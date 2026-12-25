import React, { useRef } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { IconButton, TapToFocusInput } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * A neutral block under the song's sections on the Lyrics tab (Transpose, Notes, To work on): its name, what's `under` that,
 * a control `beside` them, and what else is in it. Gray where a section's is in the song's color, so it can't be taken for one.
 */
export function QuietBlock({ title, under, beside, children }: { title: string; under?: React.ReactNode; beside: React.ReactNode; children?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, paddingHorizontal: space.md + space.xxs, paddingVertical: space.smd, gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: under ? undefined : 'wrap', alignItems: 'center', columnGap: space.md, rowGap: space.sm }}>
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <Text accessibilityRole="header" style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{title}</Text>
          {under}
        </View>
        {beside}
      </View>
      {children}
    </View>
  );
}

/**
 * A quiet block that's typed in: under its name, a box with no edges of its own that shows an example until something is typed,
 * and a + beside them that puts the cursor in it. `onAdd`, once there's something typed to add, is what the + does instead (To work on).
 */
export function QuietField({ title, label, onAdd, children, ...input }: TextInputProps & { title: string; /** What VoiceOver calls the + (the box is called by its name). */ label: string; onAdd?: () => void; children?: React.ReactNode }) {
  const c = useColors();
  const box = useRef<React.ComponentRef<typeof TextInput>>(null);
  const Input = input.multiline ? TapToFocusInput : TextInput;
  return (
    <QuietBlock
      title={title}
      under={<Input placeholderTextColor={c.inkFaint} accessibilityLabel={title} {...input} ref={box} style={{ color: c.ink, fontSize: size.body, minHeight: 32, paddingVertical: space.xs }} />}
      // Level with the name, however long what's typed under it is.
      beside={<View style={{ alignSelf: 'flex-start', paddingTop: space.sm }}><IconButton icon="plus" label={label} diameter={36} background={c.fill} onPress={() => (onAdd ? onAdd() : box.current?.focus())} fallback="+" /></View>}
    >
      {children}
    </QuietBlock>
  );
}
