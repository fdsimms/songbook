import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { NOTE_BUBBLE } from '../../core/noteEntry';
import { tap } from '../kit';
import { radius, size, useColors, weight } from '../theme';

/**
 * What can be done to the note picked on the piano roll, in a bubble over it: Duplicate and Delete. It floats
 * over the roll at `left` and `top` (`bubbleSpot`, src/core/noteEntry.ts) and takes no room of its own, so
 * nothing on the screen moves when a note is picked.
 */
export function NoteBubble({ left, top, onDuplicate, onDelete }: { left: number; top: number; onDuplicate: () => void; onDelete: () => void }) {
  const c = useColors();
  const part = (title: string, label: string, color: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.fill : 'transparent' })}
    >
      <Text style={{ color, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
  );
  return (
    <View
      style={{
        position: 'absolute',
        left,
        top,
        width: NOTE_BUBBLE.w,
        height: NOTE_BUBBLE.h,
        flexDirection: 'row',
        backgroundColor: c.pane,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: radius.md,
        overflow: 'hidden',
      }}
    >
      {part('Duplicate', 'Duplicate this note right after itself', c.ink, onDuplicate)}
      <View style={{ width: 1, backgroundColor: c.border }} />
      {part('Delete', 'Delete this note', c.danger, onDelete)}
    </View>
  );
}
