import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { SURENESS_LABEL, SURENESS_LEVELS, setSureness, surenessFor, surenessKey, surenessLevels } from '../../core/sureness';
import type { Song, SurenessLevel } from '../../core/types';
import type { Change } from '../../state/useSong';
import { LyricsFont } from '../AppFont';
import { Card, Label, tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/** How far a level fills its dot, from the bottom: nothing for a placeholder, all of it for done. */
const FILL: Record<SurenessLevel, number> = { placeholder: 0, unsure: 0.34, mostly: 0.67, done: 1 };

/**
 * How sure the writer is of a line, as a small circle that fills up as the line gets more finished
 * (src/core/sureness.ts): a dashed ring for a placeholder, to full for done. A line with no mark is a
 * faint dotted ring, so there is still something to tap. Shape and fill carry it, not color.
 */
export function SurenessDot({ level, scale = 1 }: { level: SurenessLevel | null; scale?: number }) {
  const c = useColors();
  const d = 14 * scale;
  return (
    <View
      style={{
        width: d,
        height: d,
        borderRadius: d / 2,
        borderWidth: 1.5,
        borderColor: level ? c.ink : c.inkFaint,
        borderStyle: level === null ? 'dotted' : level === 'placeholder' ? 'dashed' : 'solid',
        overflow: 'hidden',
        justifyContent: 'flex-end',
      }}
    >
      {level && FILL[level] > 0 ? <View style={{ height: `${FILL[level] * 100}%`, backgroundColor: c.ink }} /> : null}
    </View>
  );
}

/** What VoiceOver says for a line's dot. */
export function surenessSpoken(level: SurenessLevel | null): string {
  return level ? `Marked ${SURENESS_LABEL[level].toLowerCase()}` : 'Not marked';
}

/**
 * Under a line in the chord sheet, opened by tapping its dot: how sure you are of the line, or not
 * marked. Choosing one is an ordinary change to the song, so Undo takes it back, and closes the card.
 */
export function SurenessPicker({ song, lineIndex, change, onDone }: { song: Song; lineIndex: number; change: Change; onDone: () => void }) {
  const c = useColors();
  const raw = song.lyrics.split('\n')[lineIndex] ?? '';
  const current = surenessFor(song, raw);
  const choose = (level: SurenessLevel | null) => {
    tap();
    change((s) => setSureness(s, lineIndex, level, new Date()), { now: true });
    onDone();
  };
  const row = (level: SurenessLevel | null, label: string) => {
    const on = level === current;
    return (
      <Pressable
        key={level ?? 'none'}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={label}
        onPress={() => choose(level)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: on ? c.accentSoft : 'transparent', opacity: pressed ? 0.6 : 1 })}
      >
        <SurenessDot level={level} />
        <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: on ? weight.bold : weight.regular }}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <Card style={{ padding: space.sm, gap: 2, marginVertical: space.xs }}>
      <Label style={{ paddingHorizontal: space.sm, paddingTop: space.xs }}>How sure are you of this line?</Label>
      <LyricsFont>
        <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small, paddingHorizontal: space.sm, paddingBottom: space.xs }}>
          {surenessKey(raw)}
        </Text>
      </LyricsFont>
      {SURENESS_LEVELS.map((level) => row(level, SURENESS_LABEL[level]))}
      {row(null, 'Not marked')}
    </Card>
  );
}

/** The lyrics' progress: how many lines are done, and a bar with one segment per line, fuller as the line is more finished. */
export function SurenessSummary({ song }: { song: Song }) {
  const c = useColors();
  const levels = surenessLevels(song);
  if (!levels.some((l) => l !== null)) return null;
  const done = levels.filter((l) => l === 'done').length;
  const fade: Record<SurenessLevel, number> = { placeholder: 0.28, unsure: 0.5, mostly: 0.75, done: 1 };
  return (
    <View
      accessible
      accessibilityLabel={`${done} of ${levels.length} ${levels.length === 1 ? 'line' : 'lines'} done`}
      style={{ gap: space.sm }}
    >
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>
        {done} of {levels.length} {levels.length === 1 ? 'line' : 'lines'} done
      </Text>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {levels.map((l, i) => (
          <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: l ? c.ink : c.border, opacity: l ? fade[l] : 1 }} />
        ))}
      </View>
    </View>
  );
}
