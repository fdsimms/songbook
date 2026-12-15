import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { editSong } from '../../core/song';
import { DEFAULT_WHOLE_MIX, wholeMixOf, wholeMixSummary, type WholeMix } from '../../core/wholeMix';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Card, Icon, PanelHeader } from '../kit';
import { useTermHelp } from '../TermHelp';
import { size, space, useColors, weight } from '../theme';
import { SATURATION_HINT, StereoWidthEffect } from './Effects';
import { Effect, Level, percent, strength, Toggle } from './EffectParts';
import { EqControls } from './EqPanel';
import { SONG_REVERB_H } from './SongReverbPanel';
import { MixLaneCell } from './MixLaneCell';

/**
 * The whole mix on Layers (src/core/wholeMix.ts): a row under the song reverb, beside a lane that says
 * what's on, and the panel the row opens, with the EQ, Glue and stereo width every track goes through,
 * and Hear in mono.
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
export function WholeMixLane({ song, width, selected, onPress }: { song: Song; width: number; selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <MixLaneCell label="Whole mix" width={width} selected={selected} onPress={onPress}>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{wholeMixSummary(song)}</Text>
    </MixLaneCell>
  );
}

export function WholeMixPanel({
  song,
  change,
  mono,
  onMono,
  playing,
  onDone,
}: {
  song: Song;
  change: Change;
  /** Hear in mono, the transport's (not saved with the song). */
  mono: boolean;
  onMono: (on: boolean) => void;
  /** Whether the song is playing, for the EQ's spectrum. */
  playing: boolean;
  onDone: () => void;
}) {
  const m = wholeMixOf(song);
  const set = <K extends keyof WholeMix>(key: K, changes: Partial<WholeMix[K]>) =>
    change((s) => {
      const now = wholeMixOf(s);
      return editSong(s, { wholeMix: { ...now, [key]: { ...now[key], ...changes } } }, new Date());
    });
  const help = useTermHelp('wholeMix');
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Whole mix" mark={help.button} onClose={onDone} />
      {help.panel}
      <Body soft>Effects on every track at once, after the song reverb and song echo. Share mix sets the loudness after these.</Body>
      <Effect title="EQ" help="eq" on={m.eq.on} onToggle={(on) => set('eq', { on })}>
        <EqControls eq={m.eq} onChange={(eq) => set('eq', eq)} spectrum={{ kind: 'mix', live: playing }} />
      </Effect>
      <Effect title="Saturation" help="saturation" on={m.saturation.on} onToggle={(on) => set('saturation', { on })}>
        <Level label="Amount" value={m.saturation.amount} shown={percent} resetTo={DEFAULT_WHOLE_MIX.saturation.amount} onDone={(amount) => set('saturation', { amount })} />
        <Body soft>{`${SATURATION_HINT} On the whole mix, a little is usually enough.`}</Body>
      </Effect>
      <Effect title="Glue" help="glue" on={m.glue.on} onToggle={(on) => set('glue', { on })}>
        <Level label="Amount" value={m.glue.amount} shown={strength} resetTo={DEFAULT_WHOLE_MIX.glue.amount} onDone={(amount) => set('glue', { amount })} />
        <Body soft>A gentle compressor on the whole song, so the parts move together. It's slow to act, so drums keep their punch.</Body>
      </Effect>
      <StereoWidthEffect
        width={m.width}
        pan={0}
        hint="Spreads the whole mix wider or draws it together. Much past 130% can sound hollow on one speaker, so check it with Hear in mono."
        onChange={(changes) => set('width', changes)}
      />
      <HearInMono on={mono} onToggle={onMono} />
    </Card>
  );
}

/** Hear in mono: for listening only, so it's the transport's (`Transport.mono`), not the song's. */
function HearInMono({ on, onToggle }: { on: boolean; onToggle: (on: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <Toggle title="Hear in mono" help="hearInMono" on={on} onToggle={onToggle} strong />
      <Body soft>
        {on
          ? 'Playing in mono, the way one speaker plays it. Listen for anything that goes quiet or disappears.'
          : "Plays the song in mono while it's on, to check nothing disappears on one speaker. Share mix stays stereo."}
      </Body>
    </View>
  );
}
