import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { parseTypedNumber } from '../core/typedValue';
import { Button, Icon, pressDim } from './kit';
import { radius, size, space, stroke, tabular, useColors, weight } from './theme';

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
  example,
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
  /** What the refusal line gives as an example, when "30" and "-4.5" don't fit the unit ("2.5" for seconds). */
  example?: string;
  onCommit: (value: number) => void;
}) {
  const c = useColors();
  const [text, setText] = useState<string | null>(null);
  if (disabled) return <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{shown}</Text>;
  if (text === null) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown}. Type a number.`}
        hitSlop={8}
        onPress={() => {
          setText(initial);
        }}
        style={pressDim({ flexDirection: 'row', alignItems: 'center', gap: space.xs })}
      >
        <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{shown}</Text>
        <Icon name="pencil" size={12} color={c.inkFaint} fallback="✎" />
      </Pressable>
    );
  }
  return (
    <TypedField
      initial={text}
      unit={unit}
      label={label}
      hint={hint}
      example={example}
      onCommit={(n) => {
        setText(null);
        onCommit(n);
      }}
      onCancel={() => setText(null)}
    />
  );
}

/**
 * The field a typed number goes into, with its unit, Set and Cancel and the line that refuses text that
 * isn't a number. It is what `TypedValue` opens in place, and what `TypedReadout` opens in a card.
 */
export function TypedField({ initial, unit, label, hint, example, onCommit, onCancel }: { initial: string; unit: string; label: string; hint?: string; example?: string; onCommit: (value: number) => void; onCancel: () => void }) {
  const c = useColors();
  const [text, setText] = useState(initial);
  const [refused, setRefused] = useState(false);
  function set() {
    const n = parseTypedNumber(text);
    if (n === null) {
      setRefused(true);
      return;
    }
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
          accessibilityLabel={unit ? `${label} in ${unit}` : label}
          style={{ width: 72, height: 34, paddingHorizontal: space.sm, borderRadius: radius.sm, borderWidth: stroke.ring, borderColor: c.accent, backgroundColor: c.bg, color: c.ink, fontSize: size.body, fontWeight: weight.semibold, textAlign: 'right', ...tabular }}
        />
        {unit ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{unit}</Text> : null}
        <Button title="Set" small kind="primary" onPress={set} />
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={8} onPress={onCancel}>
          <Icon name="xmark" size={14} color={c.inkFaint} fallback="×" />
        </Pressable>
      </View>
      {hint ? <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{hint}</Text> : null}
      {refused ? <Text style={{ color: c.danger, fontSize: size.tiny }}>Enter a number, like {example ?? (unit === '%' ? '30' : '-4.5')}.</Text> : null}
    </View>
  );
}

/**
 * A number shown as text on something too narrow for the field (a mixer strip): a dashed underline says it
 * can be tapped, and the field opens in a card over the screen. `shown`, `initial`, `unit`, `label`, `hint`
 * and `onCommit` are `TypedValue`'s. `disabled` leaves it as plain text. `textStyle` is the readout's own.
 */
export function TypedReadout({ shown, initial, unit, label, hint, example, disabled, onCommit, textStyle }: { shown: string; initial: string; unit: string; label: string; hint?: string; example?: string; disabled?: boolean; onCommit: (value: number) => void; textStyle: object }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  if (disabled) return <Text numberOfLines={1} style={textStyle}>{shown}</Text>;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${shown}. Type a number.`} hitSlop={6} onPress={() => setOpen(true)} style={pressDim()}>
        <Text numberOfLines={1} style={[{ textDecorationLine: 'underline', textDecorationStyle: 'dashed', textDecorationColor: c.inkFaint }, textStyle]}>
          {shown}
        </Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          {/* Behind the card rather than around it: VoiceOver reads a button as one element, and couldn't reach the field inside it. */}
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={() => setOpen(false)} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
          <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'center', padding: space.lg }}>
            <View style={{ alignSelf: 'center', gap: space.sm, padding: space.lg, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{label}</Text>
              <TypedField
                initial={initial}
                unit={unit}
                label={label}
                hint={hint}
                example={example}
                onCancel={() => setOpen(false)}
                onCommit={(n) => {
                  setOpen(false);
                  onCommit(n);
                }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
