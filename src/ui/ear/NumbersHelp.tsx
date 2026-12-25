import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keyName, type EarMode, type Scale } from '../../core/ear';
import { earHint, numberName, numberNote, numbersHelp, numberSound, spokenName } from '../../core/earNumbers';
import { bassOf } from '../../core/earStairs';
import { COLUMN } from '../../core/layout';
import { useApp } from '../../state/AppState';
import { NoTextScale } from '../AppFont';
import { HintNote } from '../HintNote';
import { Body, Icon, Label, Notice, pressedRow } from '../kit';
import { SheetHeader } from '../SheetHeader';
import { SheetModal } from '../SheetModal';
import { TermHelpButton } from '../TermHelp';
import { radius, size, space, stroke, useColors, useContentMax, weight } from '../theme';
import { BlockLabel, Foot, FOOT } from './Block';
import { useNumberLook } from './numberLook';
import { spoken } from './parts';
import { useEarSound } from './useEarSound';

interface Key {
  mode: EarMode;
  tonic: number;
  scale: Scale;
  /** What's been asked for so far (`numbersHelp`). */
  asked: readonly string[];
}

/** The mark beside the key, and the sheet it opens: what the numbers mean, and each one in this key to hear (src/core/earNumbers.ts). */
export function NumbersHelp(key: Key) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <TermHelpButton name="the numbers" open={open} onPress={() => setOpen(true)} />
      <SheetModal visible={open} onClose={close}>
        <SheetHeader title="What the numbers mean" onDone={close} />
        <NumbersSheet {...key} />
      </SheetModal>
    </>
  );
}

/** The note over a question the first time its numbers come up, until "Got it" (`earHint`). */
export function EarHint({ mode, step, tonic }: { mode: EarMode; step: number; tonic: number }) {
  const { settings } = useApp();
  const now = earHint(mode, step, tonic, settings.hintsSeen);
  return now ? <HintNote id={now.id} hint={now.hint} /> : null;
}

function NumbersSheet({ mode, tonic, scale, asked }: Key) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.drill);
  const { play, sounding, error } = useEarSound<string>();
  const help = numbersHelp(mode, scale, asked);
  const rows = Array.from({ length: Math.ceil(help.inKey.length / 2) }, (_, r) => help.inKey.slice(r * 2, r * 2 + 2));
  const hear = (label: string) => ({ label, name: numberName(mode, label, tonic, scale), on: sounding?.name === label, onPress: () => play(label, numberSound(mode, label, tonic, scale)) });
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
      <Body>{help.intro}</Body>
      <View style={{ gap: space.sm }}>
        {help.marks.map((m) => (
          <View key={m.label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <NumberChip label={m.label} />
            <Body style={{ flex: 1 }}>{m.text}</Body>
          </View>
        ))}
      </View>
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
          <Label>In the key of {keyName(tonic, scale)}</Label>
          <Label>Tap to hear</Label>
        </View>
        <Rows>
          {rows.map((row, r) => (
            <View key={row[0]} style={{ flexDirection: 'row', borderTopWidth: r === 0 ? 0 : stroke.line, borderTopColor: c.border }}>
              {row.map((label, i) => (
                <View key={label} style={{ flex: 1, borderLeftWidth: i === 0 ? 0 : stroke.line, borderLeftColor: c.border }}>
                  <NumberRow {...hear(label)} />
                </View>
              ))}
            </View>
          ))}
        </Rows>
      </View>
      {help.others.map(({ name, labels }) => (
        <View key={name} style={{ gap: space.sm }}>
          <Label>{name}</Label>
          <Rows>
            {labels.map((label, i) => (
              <View key={label} style={{ borderTopWidth: i === 0 ? 0 : stroke.line, borderTopColor: c.border }}>
                <NumberRow {...hear(label)} note={numberNote(mode, scale, label)} />
              </View>
            ))}
          </Rows>
        </View>
      ))}
      {error ? <Notice text={error} /> : null}
      <Body soft style={{ fontSize: size.small }}>
        {help.footer}
      </Body>
    </ScrollView>
  );
}

function Rows({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ borderRadius: radius.lg, borderWidth: stroke.line, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>{children}</View>;
}

/** A number and what it is in this key. A tap plays it, and it's washed while it sounds. With a `note`, which has the room, it says so with a play mark. */
function NumberRow({ label, name, note, on, onPress }: { label: string; name: string; note?: string | null; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${spoken(label)}, ${spokenName(name)}${note ? `. ${note}` : ''}`}
      accessibilityHint="Plays it"
      onPress={onPress}
      style={({ pressed }) => ({ flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md, paddingVertical: space.sm, cursor: 'pointer', backgroundColor: on ? c.fill : pressedRow(c, pressed) })}
    >
      <NumberChip label={label} />
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{name}</Text>
        {note ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{note}</Text> : null}
      </View>
      {note ? <Icon name="play.fill" color={c.inkFaint} size={14} fallback="▶" /> : null}
    </Pressable>
  );
}

const CHIP = { width: 46, height: 34 };

/** A number in its color, a flat as an outline and an inversion with its bass note's color along the bottom, as they are on the staircase while a question is open (Stairs.tsx). */
function NumberChip({ label }: { label: string }) {
  const c = useColors();
  const lookOf = useNumberLook();
  const look = lookOf(label);
  const bass = bassOf(label);
  return (
    <NoTextScale>
      <View style={{ ...CHIP, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: look.flat ? look.pale : look.bright, borderWidth: look.flat ? stroke.ring : 0, borderColor: look.line, overflow: 'hidden', paddingBottom: bass ? FOOT : 0 }}>
        {bass ? <Foot color={lookOf(bass).bright} height={FOOT} faint={false} /> : null}
        <BlockLabel text={label} width={CHIP.width} color={look.flat ? c.ink : c.onTrack} />
      </View>
    </NoTextScale>
  );
}
