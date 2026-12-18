import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { keyChoice, keyNames, pickedKey } from '../../core/chords';
import { Icon, Label, pressDim } from '../kit';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { radius, size, space, useColors } from '../theme';

/**
 * A key picked rather than typed: a field that shows the key and opens a menu of the twelve tonics, in
 * Major and Minor, with No key under them. It writes the short form the Key field always kept ("G", "Am",
 * "Bb", see `pickedKey`). A key written another way that the picker can't place ("F#m7") shows as written
 * and stays until something is picked.
 */
export function KeyField({ label, value, onChange, placeholder, style }: { label: string; value: string; onChange: (key: string) => void; placeholder: string; style?: object }) {
  const c = useColors();
  const text = value.trim();
  const choice = keyChoice(value);
  const mode = (minor: boolean): MenuItem => ({
    title: minor ? 'Minor' : 'Major',
    checked: choice ? choice.minor === minor : undefined,
    onPress: () => {},
    items: keyNames(minor).map((name, tonic) => ({ title: name, checked: choice?.tonic === tonic && choice.minor === minor, onPress: () => onChange(pickedKey(tonic, minor)) })),
  });
  return (
    <View style={[{ gap: space.xs }, style]}>
      <Label>{label} (optional)</Label>
      <MoreMenu
        label={`${label}: ${text || 'None'}. Pick a key.`}
        title={label}
        stretch
        items={[mode(false), mode(true), { title: 'No key', icon: 'xmark', group: true, disabled: !text, onPress: () => onChange('') }]}
        trigger={(open) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityValue={{ text: text || 'None' }}
            accessibilityHint="Opens the key choices"
            onPress={open}
            style={pressDim({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.sm,
              backgroundColor: c.surface,
              borderColor: c.border,
              borderWidth: 1,
              borderRadius: radius.sm,
              paddingHorizontal: space.md,
              paddingVertical: space.smd,
              minHeight: 44,
            })}
          >
            <Text numberOfLines={1} style={{ flex: 1, color: text ? c.ink : c.inkFaint, fontSize: size.body }}>
              {text || placeholder}
            </Text>
            <Icon name="chevron.up.chevron.down" color={c.inkFaint} size={14} fallback="⌄" />
          </Pressable>
        )}
      />
    </View>
  );
}
