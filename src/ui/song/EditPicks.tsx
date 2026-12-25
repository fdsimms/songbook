import type { SFSymbol } from 'expo-symbols';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CHORD_KINDS, chordRoots, keyNames, offeredChords, pickedKey } from '../../core/chords';
import { SECTION_NAMES } from '../../core/loop';
import { repeatableSections } from '../../core/repeats';
import { SURENESS_LABEL, SURENESS_LEVELS } from '../../core/sureness';
import type { SurenessLevel } from '../../core/types';
import { Icon, tap } from '../kit';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { useHover } from '../useHover';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { SurenessDot } from './Sureness';

/**
 * The rows of things to tap into the lyrics, for the bar over the keyboard (WritingBar.tsx) and the one for the lyrics as text
 * (EditBar.tsx): section names, chords, and how sure the writer is of a line. They only report what was tapped.
 */

/** How tall every button in the rows is, so a row changing its buttons doesn't move the bar. */
const PICK = 36;

/** One of them. With `on` given it's one that's on or off, and says so. */
export function Pick({ label, onPress, on, soft, a11y, hint, role, icon, fallback, lead, disabled }: { label: string; onPress: () => void; on?: boolean; soft?: boolean; a11y?: string; hint?: string; role?: 'button' | 'switch' | 'radio'; icon?: SFSymbol; fallback?: string; lead?: React.ReactNode; disabled?: boolean }) {
  const c = useColors();
  const hover = useHover();
  const ink = on ? c.accent : soft ? c.inkSoft : c.ink;
  const kind = role ?? (on === undefined ? 'button' : 'switch');
  return (
    <Pressable
      {...hover.props}
      accessibilityRole={kind}
      accessibilityLabel={a11y ?? label}
      accessibilityHint={hint}
      accessibilityState={{ disabled, ...(kind === 'button' ? {} : { checked: !!on }) }}
      disabled={disabled}
      onPress={() => {
        if (kind !== 'button') tap();
        onPress();
      }}
      hitSlop={{ top: space.xs, bottom: space.xs }}
      style={({ pressed }) => ({ minHeight: PICK, minWidth: 40, maxWidth: 280, paddingHorizontal: space.md, borderRadius: radius.pill, flexDirection: 'row', gap: space.xsm, justifyContent: 'center', alignItems: 'center', backgroundColor: on ? c.accentSoft : hover.hovered ? c.hover : c.fill, cursor: 'pointer', opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
    >
      {lead}
      {icon ? <Icon name={icon} color={ink} size={15} fallback={fallback} /> : null}
      <Text numberOfLines={1} style={{ flexShrink: 1, color: ink, fontSize: size.small, fontWeight: weight.medium }}>{label}</Text>
    </Pressable>
  );
}

/** A row that scrolls sideways when there's more than fits. */
export function PickRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: space.xs, alignItems: 'center', minHeight: PICK }}>
      {children}
    </ScrollView>
  );
}

export function PickLine() {
  const c = useColors();
  return <View style={{ width: 1, height: 20, backgroundColor: c.border, marginHorizontal: space.xs }} />;
}

/** What a row says when there's nothing in it to tap. */
export function PickNote({ children }: { children: string }) {
  const c = useColors();
  return <Text style={{ color: c.inkSoft, fontSize: size.small }}>{children}</Text>;
}

/**
 * The sections' names, then Repeat for each one already written out ("Repeat Chorus"), which puts in its heading alone: a heading with no
 * lines under it repeats that section (src/core/repeats.ts).
 */
export function SectionPicks({ lyrics, onSection }: { lyrics: string; onSection: (name: string, repeats: boolean) => void }) {
  const repeatable = repeatableSections(lyrics);
  return (
    <>
      {SECTION_NAMES.map((n) => (
        <Pick key={n} label={n} a11y={`Add ${n} section`} onPress={() => onSection(n, false)} />
      ))}
      {repeatable.length > 0 ? <PickLine /> : null}
      {repeatable.map((n) => (
        <Pick key={`repeat ${n}`} label={`Repeat ${n}`} a11y={`Repeat the ${n} here`} onPress={() => onSection(n, true)} />
      ))}
    </>
  );
}

/**
 * The key's chords, the others the song uses, a key change, and any chord through More, which has the notes and then what can be built on
 * the one picked. `over` is the chord over the word the cursor is at, which is marked.
 */
export function ChordPicks({ songKey, mainKey, lyrics, over, onChord, onKeyChange }: { /** The key at the cursor: the song's, or the last key change above it. */ songKey: string; /** The song's own key, offered as a way back to it. */ mainKey: string; lyrics: string; over?: string | null; onChord: (chord: string) => void; onKeyChange: (key: string) => void }) {
  // The "More" picker: null while closed, then the root once one is picked ('' before that).
  const [more, setMore] = useState<string | null>(null);
  if (more !== null) {
    return (
      <>
        <Pick label="Back" soft a11y={more ? 'Back to the notes' : 'Back to the chords'} onPress={() => setMore(more ? '' : null)} />
        {more
          ? CHORD_KINDS.map((kind) => (
              <Pick
                key={more + kind}
                label={more + kind}
                a11y={`Add ${more + kind} chord`}
                onPress={() => {
                  onChord(more + kind);
                  setMore(null);
                }}
              />
            ))
          : chordRoots(songKey).map((r) => <Pick key={r} label={r} a11y={`${r} chords`} onPress={() => setMore(r)} />)}
      </>
    );
  }
  const { inKey, others } = offeredChords(songKey, lyrics);
  const back = mainKey.trim();
  const keysOf = (minor: boolean): MenuItem => ({
    title: minor ? 'Minor' : 'Major',
    onPress: () => {},
    items: keyNames(minor).map((name, tonic) => ({ title: name, onPress: () => onKeyChange(pickedKey(tonic, minor)) })),
  });
  const keys = [keysOf(false), keysOf(true), ...(back && back !== songKey.trim() ? [{ title: `Back to ${back}, the song's key`, icon: 'arrow.uturn.backward' as const, group: true, onPress: () => onKeyChange(back) }] : [])];
  const chord = (ch: string) => <Pick key={ch} label={ch} on={ch === over ? true : undefined} role="button" a11y={ch === over ? `Take off the ${ch} chord` : `Add ${ch} chord`} onPress={() => onChord(ch)} />;
  return (
    <>
      {over && !inKey.includes(over) && !others.includes(over) ? chord(over) : null}
      {inKey.map(chord)}
      {others.length > 0 ? <PickLine /> : null}
      {others.map(chord)}
      <MoreMenu label="Add a key change here" title="Key from here on" items={keys} trigger={(open) => <Pick label="Key change" soft a11y="Add a key change here" onPress={open} />} />
      <Pick label="More…" soft a11y="Pick any chord" onPress={() => setMore('')} />
    </>
  );
}

/** How sure the writer is of the line the cursor is on (src/core/sureness.ts). Tapping the mark it already has takes it off. */
export function SurePicks({ markable, level, onPick }: { markable: boolean; level: SurenessLevel | null; onPick: (level: SurenessLevel | null) => void }) {
  if (!markable) return <PickNote>Put the cursor on a line of lyrics to mark it.</PickNote>;
  return SURENESS_LEVELS.map((l) => <Pick key={l} label={SURENESS_LABEL[l]} role="radio" on={level === l} lead={<SurenessDot level={l} />} onPress={() => onPick(level === l ? null : l)} />);
}
