import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CHORD_KINDS, chordRoots, keyNames, offeredChords, pickedKey } from '../../core/chords';
import { SECTION_NAMES } from '../../core/loop';
import { SURENESS_LABEL, SURENESS_LEVELS } from '../../core/sureness';
import type { SurenessLevel } from '../../core/types';
import { repeatableSections } from '../../core/repeats';
import { pressDim, tap } from '../kit';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { SurenessDot } from './Sureness';

/**
 * The bar of buttons for the lyrics editor: Sections (Intro, Verse, Chorus...) and Chords (the song's
 * key, then the chords it already uses, then any chord through More). It sits above the keyboard, or
 * under the editor where there is no on-screen keyboard. The buttons only report what was tapped; where
 * it goes in the lyrics is `insertSection` and `insertChord` (src/core/chords.ts). Sections starts with
 * Repeat for each section already written out ("Repeat Chorus"), which puts in its heading alone: a heading
 * with no lines under it repeats that section (src/core/repeats.ts). With `sure`, a third
 * mode marks how sure the writer is of the line the cursor is on (src/core/sureness.ts); tapping the
 * mark it already has takes it off.
 */
export function EditBar({
  songKey,
  lyrics,
  onSection,
  onChord,
  onKeyChange,
  mainKey = '',
  sure,
}: {
  /** The key at the cursor: the song's, or the last key change above it. The chord buttons are its chords. */
  songKey: string;
  lyrics: string;
  onSection: (name: string) => void;
  onChord: (chord: string) => void;
  /** Puts a key change at the cursor (src/core/keyChanges.ts). `mainKey` is the song's own key, offered as a way back to it. */
  onKeyChange?: (key: string) => void;
  mainKey?: string;
  sure?: { markable: boolean; level: SurenessLevel | null; onPick: (level: SurenessLevel | null) => void };
}) {
  const c = useColors();
  const [mode, setMode] = useState<'sections' | 'chords' | 'sure'>('sections');
  // The "More" picker: null while closed, then the root once one is picked ('' before that).
  const [more, setMore] = useState<string | null>(null);

  const pill = (label: string, onPress: () => void, opts: { on?: boolean; soft?: boolean; a11y?: string; role?: 'button' | 'switch' } = {}) => (
    <Pressable
      key={label}
      accessibilityRole={opts.role ?? 'button'}
      accessibilityLabel={opts.a11y ?? label}
      accessibilityState={opts.role === 'switch' ? { checked: !!opts.on } : undefined}
      onPress={() => {
        if (opts.role === 'switch') tap();
        onPress();
      }}
      style={({ pressed }) => ({ minHeight: 34, minWidth: 40, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center', alignItems: 'center', backgroundColor: opts.on ? c.accentSoft : c.fill, cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
    >
      <Text style={{ color: opts.on ? c.accent : opts.soft ? c.inkSoft : c.ink, fontSize: size.small, fontWeight: weight.medium }}>{label}</Text>
    </Pressable>
  );
  const row = (children: React.ReactNode) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: space.xs, alignItems: 'center' }}>
      {children}
    </ScrollView>
  );

  const offered = mode === 'chords' ? offeredChords(songKey, lyrics) : null;
  const repeatable = mode === 'sections' ? repeatableSections(lyrics) : [];
  const roots = chordRoots(songKey);
  const keyItems = (): MenuItem[] => {
    const mode = (minor: boolean): MenuItem => ({
      title: minor ? 'Minor' : 'Major',
      onPress: () => {},
      items: keyNames(minor).map((name, tonic) => ({ title: name, onPress: () => onKeyChange?.(pickedKey(tonic, minor)) })),
    });
    const back = mainKey.trim();
    return [mode(false), mode(true), ...(back && back !== songKey.trim() ? [{ title: `Back to ${back}, the song's key`, icon: 'arrow.uturn.backward' as const, group: true, onPress: () => onKeyChange?.(back) }] : [])];
  };

  return (
    <View style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs }}>
      {more !== null
        ? row(
            <>
              {pill('Back', () => setMore(null), { soft: true, a11y: 'Back to the chords' })}
              {roots.map((r) => pill(r, () => setMore(r), { on: more === r, a11y: `${r} chord`, role: 'switch' }))}
            </>,
          )
        : row(
            <>
              {pill('Sections', () => setMode('sections'), { on: mode === 'sections', role: 'switch' })}
              {pill('Chords', () => setMode('chords'), { on: mode === 'chords', role: 'switch' })}
              {sure ? pill('How sure', () => setMode('sure'), { on: mode === 'sure', role: 'switch', a11y: 'How sure you are of this line' }) : null}
              <View style={{ width: 1, height: 20, backgroundColor: c.border, marginHorizontal: space.xs }} />
              {repeatable.map((n) => pill(`Repeat ${n}`, () => onSection(n), { a11y: `Repeat the ${n} here` }))}
              {repeatable.length > 0 ? <View style={{ width: 1, height: 20, backgroundColor: c.border, marginHorizontal: space.xs }} /> : null}
              {mode === 'sections' ? SECTION_NAMES.map((n) => pill(n, () => onSection(n), { a11y: `Add ${n} section` })) : null}
              {sure && mode === 'sure' ? (
                sure.markable ? (
                  SURENESS_LEVELS.map((level) => {
                    const on = sure.level === level;
                    return (
                      <Pressable
                        key={level}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={SURENESS_LABEL[level]}
                        onPress={() => {
                          tap();
                          sure.onPick(on ? null : level);
                        }}
                        style={pressDim({ minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: on ? c.accentSoft : c.fill })}
                      >
                        <SurenessDot level={level} />
                        <Text style={{ color: on ? c.accent : c.ink, fontSize: size.small, fontWeight: weight.medium }}>{SURENESS_LABEL[level]}</Text>
                      </Pressable>
                    );
                  })
                ) : (
                  <Text style={{ color: c.inkSoft, fontSize: size.small }}>Put the cursor on a line of lyrics to mark it.</Text>
                )
              ) : null}
              {offered ? offered.inKey.map((ch) => pill(ch, () => onChord(ch), { a11y: `Add ${ch} chord` })) : null}
              {offered && offered.others.length > 0 ? <View style={{ width: 1, height: 20, backgroundColor: c.border, marginHorizontal: space.xs }} /> : null}
              {offered ? offered.others.map((ch) => pill(ch, () => onChord(ch), { a11y: `Add ${ch} chord` })) : null}
              {offered && onKeyChange ? (
                <MoreMenu label="Add a key change here" title="Key from here on" items={keyItems()} trigger={(open) => pill('Key change', open, { soft: true, a11y: 'Add a key change here' })} />
              ) : null}
              {offered ? pill('More…', () => setMore(''), { soft: true, a11y: 'Pick any chord' }) : null}
            </>,
          )}
      {more ? (
        row(
          CHORD_KINDS.map((kind) =>
            pill(more + kind, () => {
              onChord(more + kind);
              setMore(null);
            }, { a11y: `Add ${more + kind} chord` }),
          ),
        )
      ) : null}
    </View>
  );
}
