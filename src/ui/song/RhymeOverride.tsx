import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { rhymeCandidates, overrideFor, rhymeLineKey, setRhymeOverride } from '../../core/rhymeOverrides';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { LyricsFont } from '../AppFont';
import { Body, Button, Card, Label, tap } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';

/**
 * Under a line in the chord sheet, opened by tapping its rhyme letter: which other line of the section
 * it rhymes with, or no rhyme, for a slant rhyme the dictionary misses or a pair it wrongly links
 * (src/core/rhymeOverrides.ts). "Worked out from the words" takes the correction away. Each choice is
 * an ordinary change to the song, so Undo takes it back.
 */
export function RhymeOverride({ song, lineIndex, change, onDone }: { song: Song; lineIndex: number; change: Change; onDone: () => void }) {
  const c = useColors();
  const lines = song.lyrics.split('\n');
  const current = overrideFor(song, lines[lineIndex] ?? '');
  const choose = (rhymesWith: number | null | undefined) => {
    tap();
    change((s) => setRhymeOverride(s, lineIndex, rhymesWith, new Date()), { now: true });
  };
  const row = (key: string, label: string, on: boolean, onPress: () => void, lyric?: boolean) => {
    const text = <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{label}</Text>;
    return (
      <Pressable
        key={key}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: on ? c.accentSoft : 'transparent', opacity: pressed ? dim.pressed : 1 })}
      >
        {lyric ? <LyricsFont>{text}</LyricsFont> : text}
        {on ? <Text style={{ color: c.accent, fontWeight: weight.bold }}>✓</Text> : null}
      </Pressable>
    );
  };
  const candidates = rhymeCandidates(song.lyrics, lineIndex);
  return (
    <Card style={{ padding: space.md, gap: space.sm, marginVertical: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Label style={{ flex: 1 }}>Rhymes with</Label>
        <Button title="Done" kind="ghost" onPress={onDone} />
      </View>
      {row('auto', 'Worked out from the words', !current, () => choose(undefined))}
      {row('none', 'No rhyme', current !== null && current.with === null, () => choose(null))}
      {candidates.map((i) => row(`l${i}`, rhymeLineKey(lines[i]), current?.with === rhymeLineKey(lines[i]), () => choose(i), true))}
      {candidates.length === 0 ? <Body soft>There are no other lines in this section to rhyme with.</Body> : null}
    </Card>
  );
}
