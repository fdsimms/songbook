import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CHORD_KINDS, chordRoots, offeredChords } from '../../core/chords';
import { SECTION_NAMES } from '../../core/loop';
import { repeatableSections } from '../../core/repeats';
import { tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * The bar of buttons for the lyrics editor: Sections (Intro, Verse, Chorus...) and Chords (the song's
 * key, then the chords it already uses, then any chord through More). It sits above the keyboard, or
 * under the editor where there is no on-screen keyboard. The buttons only report what was tapped; where
 * it goes in the lyrics is `insertSection` and `insertChord` (src/core/chords.ts). Sections starts with
 * Repeat for each section already written out ("Repeat Chorus"), which puts in its heading alone: a heading
 * with no lines under it repeats that section (src/core/repeats.ts).
 */
export function EditBar({
  songKey,
  lyrics,
  onSection,
  onChord,
}: {
  songKey: string;
  lyrics: string;
  onSection: (name: string) => void;
  onChord: (chord: string) => void;
}) {
  const c = useColors();
  const [mode, setMode] = useState<'sections' | 'chords'>('sections');
  // The "More" picker: null while closed, then the root once one is picked ('' before that).
  const [more, setMore] = useState<string | null>(null);

  const pill = (label: string, onPress: () => void, opts: { on?: boolean; soft?: boolean; a11y?: string; role?: 'button' | 'switch' } = {}) => (
    <Pressable
      key={label}
      accessibilityRole={opts.role ?? 'button'}
      accessibilityLabel={opts.a11y ?? label}
      accessibilityState={opts.role === 'switch' ? { checked: !!opts.on } : undefined}
      onPress={() => {
        tap();
        onPress();
      }}
      style={{ minHeight: 34, minWidth: 40, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center', alignItems: 'center', backgroundColor: opts.on ? c.accentSoft : c.fill }}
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
              <View style={{ width: 1, height: 20, backgroundColor: c.border, marginHorizontal: space.xs }} />
              {repeatable.map((n) => pill(`Repeat ${n}`, () => onSection(n), { a11y: `Repeat the ${n} here` }))}
              {repeatable.length > 0 ? <View style={{ width: 1, height: 20, backgroundColor: c.border, marginHorizontal: space.xs }} /> : null}
              {mode === 'sections' ? SECTION_NAMES.map((n) => pill(n, () => onSection(n), { a11y: `Add ${n} section` })) : null}
              {offered ? offered.inKey.map((ch) => pill(ch, () => onChord(ch), { a11y: `Add ${ch} chord` })) : null}
              {offered && offered.others.length > 0 ? <View style={{ width: 1, height: 20, backgroundColor: c.border, marginHorizontal: space.xs }} /> : null}
              {offered ? offered.others.map((ch) => pill(ch, () => onChord(ch), { a11y: `Add ${ch} chord` })) : null}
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
