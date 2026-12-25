import React, { useState } from 'react';
import { Pressable, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon } from '../kit';
import { appear, disappear } from '../motion';
import { useHover } from '../useHover';
import { dim, radius, shadow, size, space, useColors, weight } from '../theme';

const HEIGHT = 52;
/** Under the lyrics, so the last of them can be scrolled clear of the button. */
export const WRITE_BUTTON_ROOM = HEIGHT + space.lg;

/** Focus writing's page and the button that opens it, which the song screen floats over the lyrics (`WriteButton`) and LyricsPane.tsx fills. */
export interface Writing {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Whether there's anything to write here: not in Learn, which hides the lyrics. */
  offered: boolean;
  setOffered: (offered: boolean) => void;
}

export function useWriting(): Writing {
  const [open, setOpen] = useState(false);
  const [offered, setOffered] = useState(true);
  return { open, setOpen, offered, setOffered };
}

/** Write, floating at the bottom right of the lyrics in Edit and Read: opens Focus writing (FocusWriting.tsx). */
export function WriteButton({ writing }: { writing: Writing }) {
  const c = useColors();
  const hover = useHover();
  if (!writing.offered) return null;
  return (
    <Animated.View entering={appear} exiting={disappear} style={[{ position: 'absolute', right: space.lg, bottom: space.lg, borderRadius: radius.pill }, shadow.float]}>
      <Pressable
        {...hover.props}
        accessibilityRole="button"
        accessibilityLabel="Write"
        accessibilityHint="Opens the lyrics full screen"
        onPress={() => writing.setOpen(true)}
        style={({ pressed }) => ({
          minHeight: HEIGHT,
          paddingHorizontal: space.xl,
          borderRadius: radius.pill,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          backgroundColor: c.accent,
          cursor: 'pointer',
          // Solid while pressed: the lyrics are right behind it.
          transform: [{ scale: pressed ? dim.squeeze : 1 }],
        })}
      >
        <Icon name="pencil" color={c.onAccent} size={20} fallback="✎" />
        <Text style={{ color: c.onAccent, fontSize: size.lead, fontWeight: weight.semibold }}>Write</Text>
      </Pressable>
    </Animated.View>
  );
}
