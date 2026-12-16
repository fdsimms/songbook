import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STRING_COUNT, TUNING_PRESETS, noteName, nudgeString, presetOf, sameTuning, tuningName, tuningNotes, tuningOf, type Tuning } from '../../core/tuning';
import { Icon, tap } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * The song's guitar tuning, as a field that shows it and opens a sheet of the usual tunings with the
 * six strings under them, each moved a half step at a time for any other (src/core/tuning.ts). It's the
 * Key field's shape (`KeyField`), and the chord diagrams follow what's picked here.
 */
export function TuningField({ value, onChange }: { value: Tuning | undefined; onChange: (tuning: Tuning) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Tuning</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tuning"
        accessibilityValue={{ text: tuningName(value) }}
        accessibilityHint="Opens the tuning choices"
        onPress={() => setOpen(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.sm + 2, minHeight: 44 }}
      >
        <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.body }}>
          {tuningName(value)}
        </Text>
        <Icon name="chevron.down" color={c.inkFaint} size={14} fallback="⌄" />
      </Pressable>
      <Text style={{ color: c.inkFaint, fontSize: size.small }}>Chord diagrams are drawn for this tuning.</Text>
      <TuningSheet open={open} onClose={() => setOpen(false)} value={value} onChange={onChange} />
    </View>
  );
}

function TuningSheet({ open, onClose, value, onChange }: { open: boolean; onClose: () => void; value: Tuning | undefined; onChange: (tuning: Tuning) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const tuning = tuningOf(value);
  const picked = presetOf(tuning);
  return (
    <Modal visible={open} presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose}>
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>Tuning</BigTitle>
          </View>
          <HeaderButton icon="xmark" label="Done" onPress={onClose} fallback="×" />
        </View>
        <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' }}>
          {TUNING_PRESETS.map((p, i) => {
            const on = sameTuning(p.tuning, tuning);
            return (
              <Pressable
                key={p.name}
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${tuningNotes(p.tuning)}`}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  tap();
                  onChange(p.tuning);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm + 2, minHeight: 52, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{p.name}</Text>
                  <Text style={{ color: c.inkFaint, fontSize: size.small }}>{tuningNotes(p.tuning)}</Text>
                </View>
                {on ? <Icon name="checkmark" color={c.accent} size={16} fallback="✓" /> : null}
              </Pressable>
            );
          })}
        </View>
        <View style={{ gap: space.xs }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{picked ? 'Move a string' : 'Set by string'}</Text>
          <View style={{ flexDirection: 'row', gap: space.xs }}>
            {tuning.map((n, i) => (
              <StringColumn key={i} number={STRING_COUNT - i} note={noteName(n, picked?.name === 'Half step down')} onNudge={(steps) => onChange(nudgeString(tuning, i, steps))} />
            ))}
          </View>
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>Lowest string first. Each tap moves a string a half step.</Text>
        </View>
      </ScrollView>
    </Modal>
  );
}

function StringColumn({ number, note, onNudge }: { number: number; note: string; onNudge: (steps: number) => void }) {
  const c = useColors();
  const button = (label: string, glyph: string, steps: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} string ${number} a half step`}
      onPress={() => {
        tap();
        onNudge(steps);
      }}
      style={({ pressed }) => ({ minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: c.fill, opacity: pressed ? 0.6 : 1 })}
    >
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{glyph}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, gap: space.xs }}>
      {button('Raise', '+', 1)}
      <View accessible accessibilityLabel={`String ${number}: ${note}`} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>{note}</Text>
      </View>
      {button('Lower', '−', -1)}
      <Text style={{ color: c.inkFaint, fontSize: size.tiny, textAlign: 'center' }}>{number}</Text>
    </View>
  );
}
