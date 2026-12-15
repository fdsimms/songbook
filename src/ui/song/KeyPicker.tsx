import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keyChoice, keyNames, pickedKey, prettyAccidentals } from '../../core/chords';
import { Button, Icon, Segmented, tap } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * A key picked rather than typed: a field that shows the key and opens a sheet of the twelve tonics
 * with Major and Minor. It writes the short form the Key field always kept ("G", "Am", "Bb", see
 * `pickedKey`). A key written another way that the picker can't place ("F#m7") shows as written and
 * stays until something is picked.
 */
export function KeyField({ label, value, onChange, placeholder, style }: { label: string; value: string; onChange: (key: string) => void; placeholder: string; style?: object }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const text = prettyAccidentals(value.trim());
  return (
    <View style={[{ gap: space.xs }, style]}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{label} (optional)</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: text || 'None' }}
        accessibilityHint="Opens the key choices"
        onPress={() => setOpen(true)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          backgroundColor: c.surface,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: radius.sm,
          paddingHorizontal: space.md,
          paddingVertical: space.sm + 2,
          minHeight: 44,
        }}
      >
        <Text numberOfLines={1} style={{ flex: 1, color: text ? c.ink : c.inkFaint, fontSize: size.body }}>
          {text || placeholder}
        </Text>
        <Icon name="chevron.down" color={c.inkFaint} size={14} fallback="⌄" />
      </Pressable>
      <KeySheet open={open} onClose={() => setOpen(false)} title={label} value={value} onChange={onChange} />
    </View>
  );
}

function KeySheet({ open, onClose, title, value, onChange }: { open: boolean; onClose: () => void; title: string; value: string; onChange: (key: string) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const choice = keyChoice(value);
  // Major or Minor with no key picked yet, kept here until a note is tapped.
  const [mode, setMode] = useState<'major' | 'minor'>('major');
  const minor = choice ? choice.minor : mode === 'minor';
  return (
    <Modal visible={open} presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose}>
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>{title}</BigTitle>
          </View>
          <HeaderButton icon="xmark" label="Done" onPress={onClose} fallback="×" />
        </View>
        {value.trim() && !choice ? <Text style={{ color: c.inkSoft, fontSize: size.body }}>Now: {prettyAccidentals(value.trim())}</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {keyNames(minor).map((name, tonic) => {
            const on = choice?.tonic === tonic;
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={`${prettyAccidentals(name)} ${minor ? 'minor' : 'major'}`}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  tap();
                  onChange(pickedKey(tonic, minor));
                }}
                style={{ width: '15%', flexGrow: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: on ? c.accent : c.surface, borderWidth: 1, borderColor: on ? c.accent : c.border }}
              >
                <Text style={{ color: on ? c.onAccent : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{prettyAccidentals(name)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Segmented
          options={[
            { value: 'major', label: 'Major' },
            { value: 'minor', label: 'Minor' },
          ]}
          value={minor ? 'minor' : 'major'}
          onChange={(m) => {
            setMode(m);
            // With a key picked, the same note moves to the other mode.
            if (choice) onChange(pickedKey(choice.tonic, m === 'minor'));
          }}
        />
        <Button title="No key" onPress={() => onChange('')} disabled={!value.trim()} />
      </ScrollView>
    </Modal>
  );
}
