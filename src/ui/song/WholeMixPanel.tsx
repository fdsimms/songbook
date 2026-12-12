import React from 'react';
import { Pressable, Text } from 'react-native';
import { editSong } from '../../core/song';
import { wholeMixOf, wholeMixSummary, wholeMixUsed, type WholeMix } from '../../core/wholeMix';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Card, Icon, PanelHeader } from '../kit';
import { size, space, useColors, weight } from '../theme';
import { Effect, EqControls, Level, strength } from './Effects';
import { SONG_REVERB_H } from './SongReverbPanel';

/**
 * The whole mix on Layers (src/core/wholeMix.ts): a row under the song reverb, beside a lane that says
 * what's on, and the panel the row opens, with the EQ and Glue every track goes through.
 */

/** The row under the track names: tap it for the panel. As tall as the song reverb's. */
export function WholeMixHeader({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Whole mix"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        height: SONG_REVERB_H,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        paddingHorizontal: space.sm,
        backgroundColor: selected ? c.fill : c.accentSoft,
      }}
    >
      <Icon name="slider.vertical.3" size={14} color={c.accent} fallback="≡" />
      <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
        Whole mix
      </Text>
    </Pressable>
  );
}

/** Its lane on the timeline: what's on, or that nothing is; a tap opens the panel too. */
export function WholeMixLane({ song, width, onPress }: { song: Song; width: number; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityLabel="Whole mix timeline"
      onPress={onPress}
      style={{ width, height: SONG_REVERB_H, borderBottomWidth: 1, borderBottomColor: c.border, justifyContent: 'center', paddingHorizontal: space.sm }}
    >
      <Text style={{ color: wholeMixUsed(song) ? c.inkSoft : c.inkFaint, fontSize: size.small }}>{wholeMixSummary(song)}</Text>
    </Pressable>
  );
}

export function WholeMixPanel({ song, change, onDone }: { song: Song; change: Change; onDone: () => void }) {
  const m = wholeMixOf(song);
  const set = <K extends keyof WholeMix>(key: K, changes: Partial<WholeMix[K]>) =>
    change((s) => {
      const now = wholeMixOf(s);
      return editSong(s, { wholeMix: { ...now, [key]: { ...now[key], ...changes } } }, new Date());
    });
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Whole mix" onClose={onDone} />
      <Body soft>Effects on every track at once, after the song reverb. Share mix sets the loudness after these.</Body>
      <Effect title="EQ" on={m.eq.on} onToggle={(on) => set('eq', { on })}>
        <EqControls eq={m.eq} onChange={(changes) => set('eq', changes)} />
      </Effect>
      <Effect title="Glue" on={m.glue.on} onToggle={(on) => set('glue', { on })}>
        <Level label="Amount" value={m.glue.amount} shown={strength} onDone={(amount) => set('glue', { amount })} />
        <Body soft>A gentle compressor on the whole song, so the parts move together. It's slow to act, so drums keep their punch.</Body>
      </Effect>
    </Card>
  );
}
