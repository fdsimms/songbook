import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { parseTypedNumber } from '../core/typedValue';
import { Button, Icon } from './kit';
import { radius, size, space, tabular, useColors, weight } from './theme';

/**
 * A slider's value as a pill that can be tapped to type the number instead (the slider stays for
 * dragging). `initial` is the number as the field starts, `unit` follows it, and `onCommit` gets what
 * was typed as a number: it returns nothing, and the caller holds it to the slider's ends. Text that
 * isn't a number is refused here with a line saying so. `shown` is what the pill says, and
 * `disabled` (a value a line sets) leaves it as plain text.
 */
export function TypedValue({
  shown,
  initial,
  unit,
  label,
  disabled,
  hint,
  onCommit,
}: {
  shown: string;
  initial: string;
  unit: string;
  /** Names the value for VoiceOver ("Volume"). */
  label: string;
  disabled?: boolean;
  /** A line under the field saying what the number means, when the unit alone doesn't ("Minus is left."). */
  hint?: string;
  onCommit: (value: number) => void;
}) {
  const c = useColors();
  const [text, setText] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  if (disabled) return <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{shown}</Text>;
  if (text === null) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown}. Type a number.`}
        hitSlop={8}
        onPress={() => {
          setRefused(false);
          setText(initial);
        }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}
      >
        <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{shown}</Text>
        <Icon name="pencil" size={12} color={c.inkFaint} fallback="✎" />
      </Pressable>
    );
  }
  function set() {
    const n = parseTypedNumber(text ?? '');
    if (n === null) {
      setRefused(true);
      return;
    }
    setText(null);
    onCommit(n);
  }
  return (
    <View style={{ alignItems: 'flex-end', gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <TextInput
          autoFocus
          selectTextOnFocus
          value={text}
          onChangeText={(t) => {
            setText(t);
            setRefused(false);
          }}
          onSubmitEditing={set}
          // The number pad with a minus sign and a point, on iOS.
          keyboardType="numbers-and-punctuation"
          returnKeyType="done"
          accessibilityLabel={`${label} in ${unit}`}
          style={{ width: 72, height: 34, paddingHorizontal: space.sm, borderRadius: radius.sm, borderWidth: 2, borderColor: c.accent, backgroundColor: c.bg, color: c.ink, fontSize: size.body, fontWeight: weight.semibold, textAlign: 'right', ...tabular }}
        />
        <Text style={{ color: c.inkSoft, fontSize: size.small }}>{unit}</Text>
        <Button title="Set" small kind="primary" onPress={set} />
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={8} onPress={() => setText(null)}>
          <Icon name="xmark" size={14} color={c.inkFaint} fallback="×" />
        </Pressable>
      </View>
      {hint ? <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{hint}</Text> : null}
      {refused ? <Text style={{ color: c.danger, fontSize: size.tiny }}>Enter a number, like {unit === '%' ? '30' : '-4.5'}.</Text> : null}
    </View>
  );
}
