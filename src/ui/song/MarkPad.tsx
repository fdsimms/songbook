import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Transport } from '../../state/useTransport';
import { Icon, tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/** The pad's height: tall enough to hit with a thumb without looking, while a guitar is in your lap. */
const PAD_H = 64;

/**
 * "Mark this moment" while recording, as a wide pad above the transport rather than a small flag in it. A tap
 * marks the moment (put `Settings.markBackUp` seconds back, `markTime` in src/core/marks.ts) and ticks; the count
 * of moments marked so far is on the pad, so a tap can be seen to have landed. The M key does the same.
 */
export function MarkPad({ transport }: { transport: Transport }) {
  const c = useColors();
  const n = transport.marksMade;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={n > 0 ? `Mark this moment. ${n} marked so far.` : 'Mark this moment'}
      onPress={() => {
        tap();
        transport.mark();
      }}
      style={({ pressed }) => ({
        height: PAD_H,
        marginBottom: space.sm,
        borderRadius: radius.md,
        backgroundColor: pressed ? c.accent : c.accentSoft,
        borderWidth: 1,
        borderColor: c.border,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      {({ pressed }) => (
        <View style={{ alignItems: 'center', gap: space.xxs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name={n > 0 ? 'flag.fill' : 'flag'} color={pressed ? c.onAccent : c.accent} size={20} fallback="⚑" />
            <Text style={{ color: pressed ? c.onAccent : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Mark this moment</Text>
          </View>
          {n > 0 ? <Text style={{ color: pressed ? c.onAccent : c.inkSoft, fontSize: size.small }}>{n === 1 ? '1 moment marked' : `${n} moments marked`}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}
