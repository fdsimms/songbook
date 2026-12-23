import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bankOf, drumNoteName, padBanks, padRows } from '../../core/drumRows';
import { COLUMN } from '../../core/layout';
import { Body, Chips, pressDim, tap } from '../kit';
import { SheetButton, SheetHeader } from '../SheetHeader';
import { radius, size, space, tabular, useColors, useContentMax, weight } from '../theme';

/** The note a Drums row plays on another app's drums, picked by ear: sixteen pads at a time, laid out as drum pads are (src/core/drumRows.ts `padRows`). */
export function NotePads({ name, appName, note, heard, onHear, onUse, onClose }: { name: string; appName: string; note: number; heard: boolean; onHear: (note: number) => void; onUse: (note: number) => void; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const banks = padBanks();
  const [picked, setPicked] = useState(note);
  const [bank, setBank] = useState(bankOf(note));
  return (
    <>
      <SheetHeader title={`Note for ${name}`} onCancel={onClose} trailing={<SheetButton title={`Use ${picked}`} strong onPress={() => onUse(picked)} />} />
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <Chips options={banks.map((b, i) => ({ value: i, title: `${b.from} to ${b.to}` }))} value={bank} onPick={setBank} label={(t) => `Notes ${t}`} wrap />
        <View style={{ gap: space.sm }}>
          {padRows(banks[bank]).map((row) => (
            <View key={row[0]} style={{ flexDirection: 'row', gap: space.sm }}>
              {row.map((n) => {
                const on = n === picked;
                const label = drumNoteName(n);
                return (
                  <Pressable
                    key={n}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={label ? `${label}, note ${n}` : `Note ${n}`}
                    onPress={() => {
                      tap();
                      setPicked(n);
                      onHear(n);
                    }}
                    style={pressDim({ flex: 1, height: 72, padding: space.xsm, borderRadius: radius.md, justifyContent: 'space-between', backgroundColor: on ? c.accent : c.fill })}
                  >
                    <Text numberOfLines={2} style={{ color: on ? c.onAccent : c.ink, fontSize: size.caption, fontWeight: weight.semibold }}>{label ?? ''}</Text>
                    <Text style={{ color: on ? c.onAccent : c.inkSoft, fontSize: size.tiny, ...tabular }}>{n}</Text>
                  </Pressable>
                );
              })}
              {Array.from({ length: 4 - row.length }, (_, i) => <View key={`none${i}`} style={{ flex: 1 }} />)}
            </View>
          ))}
        </View>
        <Body soft>{heard ? `Tap a pad to hear what ${appName} plays on it.` : `${appName} can't be heard here, so the pads are silent.`}</Body>
        <Body soft>The names are the usual ones. {appName} may play something else.</Body>
      </ScrollView>
    </>
  );
}
