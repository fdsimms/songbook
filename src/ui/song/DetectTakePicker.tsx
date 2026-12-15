import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shortDateTime } from '../../core/dates';
import { COLUMN } from '../../core/layout';
import { formatTime } from '../../core/timeline';
import type { Take } from '../../core/types';
import { Icon, tap } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { radius, size, space, useColors, useContentMax, weight } from '../theme';

/**
 * Which take "Work out from a take" listens to (DetectPanel): a row naming the chosen take, and a sheet
 * of every take that can be listened to, each with when it was recorded, how long it is and its note,
 * so a take can be told apart from the others by more than its name.
 */
export function DetectTakePicker({ takes, value, onPick, disabled }: { takes: Take[]; value: string | null; onPick: (id: string) => void; disabled: boolean }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const chosen = takes.find((t) => t.id === value) ?? null;
  if (!chosen) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Listen to</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Listen to ${chosen.name}. Choose another take`}
        disabled={disabled}
        onPress={() => {
          tap();
          setOpen(true);
        }}
        style={{ opacity: disabled ? 0.5 : 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}
      >
        <View style={{ flex: 1 }}>
          <TakeLines take={chosen} />
        </View>
        <Icon name="chevron.down" color={c.inkFaint} size={14} fallback="⌄" />
      </Pressable>
      <TakeSheet
        open={open}
        onClose={() => setOpen(false)}
        takes={takes}
        value={value}
        onPick={(id) => {
          setOpen(false);
          onPick(id);
        }}
      />
    </View>
  );
}

/** A take's name, then each fact about it on its own line. */
function TakeLines({ take, starred }: { take: Take; starred?: boolean }) {
  const c = useColors();
  const when = shortDateTime(take.recordedAt);
  const soft = { color: c.inkSoft, fontSize: size.small } as const;
  return (
    <View style={{ gap: 2 }}>
      <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
        {starred ? `${take.name} ★` : take.name}
      </Text>
      {when ? <Text style={soft}>{when}</Text> : null}
      <Text style={soft}>{`${formatTime(take.duration)} long`}</Text>
      {take.note ? (
        <Text numberOfLines={2} style={{ ...soft, fontStyle: 'italic' }}>
          {take.note}
        </Text>
      ) : null}
    </View>
  );
}

function TakeSheet({ open, onClose, takes, value, onPick }: { open: boolean; onClose: () => void; takes: Take[]; value: string | null; onPick: (id: string) => void }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>Choose a take</BigTitle>
          </View>
          <HeaderButton icon="xmark" label="Done" onPress={onClose} fallback="×" />
        </View>
        <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>
          {takes.map((t, i) => (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityState={{ selected: t.id === value }}
              accessibilityLabel={`${t.name}${t.id === value ? ', chosen' : ''}`}
              onPress={() => {
                tap();
                onPick(t.id);
              }}
              style={{ flexDirection: 'row', gap: space.md, padding: space.md, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}
            >
              <View style={{ width: 20, paddingTop: 2 }}>{t.id === value ? <Icon name="checkmark" color={c.ink} size={16} fallback="✓" /> : null}</View>
              <View style={{ flex: 1 }}>
                <TakeLines take={t} starred={t.starred} />
              </View>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </Modal>
  );
}
