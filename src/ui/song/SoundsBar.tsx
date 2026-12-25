import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { SoundFamily } from '../../core/soundMarks';
import { tap } from '../kit';
import { dim, paleWash, radius, size, space, trackColors, useColors, useIsDark, weight } from '../theme';
import { CloseTool, ToolBar, ToolHeader, ToolNote } from './ToolParts';

/** How many of a sound's words its button names. */
const WORDS_SHOWN = 4;

/**
 * Sounds (src/core/soundMarks.ts): the sounds that repeat in the section being written, each a button in the color its
 * words have on the page. Tapping one shows only it. Closing this leaves the colors on; Turn off takes them away.
 */
export function SoundsBar({ families, only, onOnly, onOff, onClose }: { families: readonly SoundFamily[]; /** The one sound shown, or null for all. */ only: string | null; onOnly: (sound: string | null) => void; onOff: () => void; onClose: () => void }) {
  const c = useColors();
  const isDark = useIsDark();
  return (
    <ToolBar>
      <ToolHeader title="Sounds that repeat">
        <CloseTool title="Turn off" onPress={onOff} />
        <CloseTool onPress={onClose} />
      </ToolHeader>
      {/* As tall with nothing in it, so the page doesn't move as the first sound repeats. */}
      <View style={{ minHeight: 40, justifyContent: 'center' }}>
        {families.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: space.xs, alignItems: 'center' }}>
            {families.map((f) => {
              const on = only === f.sound;
              const words = f.words.slice(0, WORDS_SHOWN).join(', ');
              const block = trackColors.block[f.color];
              return (
                <Pressable
                  key={f.sound}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Show only ${words}`}
                  onPress={() => {
                    tap();
                    onOnly(on ? null : f.sound);
                  }}
                  style={({ pressed }) => ({
                    minHeight: 40,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.xsm,
                    paddingHorizontal: space.md,
                    borderRadius: radius.pill,
                    backgroundColor: paleWash(block, c, isDark),
                    cursor: 'pointer',
                    opacity: pressed ? dim.pressed : only !== null && !on ? dim.disabled : 1,
                  })}
                >
                  <View style={{ width: space.md, height: space.md, borderRadius: radius.xxs, backgroundColor: block }} />
                  <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{words}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <ToolNote>No sounds repeat in this section yet.</ToolNote>
        )}
      </View>
      <ToolNote>A solid color rhymes. An underline shares only the vowel.</ToolNote>
    </ToolBar>
  );
}
