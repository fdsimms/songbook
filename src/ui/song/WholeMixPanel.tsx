import React from 'react';
import { View } from 'react-native';
import { editSong } from '../../core/song';
import { DEFAULT_WHOLE_MIX, wholeMixOf, type WholeMix } from '../../core/wholeMix';
import type { Song } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { PanelBody, PanelHeader } from '../kit';
import { useTermHelp } from '../TermHelp';
import { space, useColors } from '../theme';
import { StereoWidthEffect } from './Effects';
import { Effect, Level, percent, strengthReadout, Toggle, typedPercent } from './EffectParts';
import { EqControls } from './EqPanel';
import type { PluginPlayback } from './Plugins';
import { WholeMixPlugins } from './WholeMixPlugins';

/**
 * The whole mix's panel (src/core/wholeMix.ts), opened from its strip in the mixer (Mixer.tsx): the EQ,
 * Glue and stereo width every track goes through, the plugins after them, and Hear in mono.
 */

export function WholeMixPanel({
  song,
  storage,
  playback,
  change,
  mono,
  onMono,
  matched,
  onMatched,
  playing,
  onDone,
}: {
  song: Song;
  storage: Storage | null;
  /** Starting and stopping the song from a plugin's controls (Plugins.tsx). */
  playback: PluginPlayback;
  change: Change;
  /** Hear in mono, the transport's (not saved with the song). */
  mono: boolean;
  onMono: (on: boolean) => void;
  /** Match loudness, a setting of this device (not saved with the song). */
  matched: boolean;
  onMatched: (on: boolean) => void;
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
    <PanelBody>
      <PanelHeader kind="Whole mix" mark={help.button} onClose={onDone} />
      {help.panel}
      <Effect title="EQ" help="eq" on={m.eq.on} onToggle={(on) => set('eq', { on })}>
        <EqControls eq={m.eq} onChange={(eq) => set('eq', eq)} spectrum={{ kind: 'mix', live: playing }} />
      </Effect>
      <Effect title="Saturation" help="saturation" on={m.saturation.on} onToggle={(on) => set('saturation', { on })}>
        <Level typed={typedPercent} label="Amount" value={m.saturation.amount} shown={percent} resetTo={DEFAULT_WHOLE_MIX.saturation.amount} onDone={(amount) => set('saturation', { amount })} />
      </Effect>
      <Effect title="Glue" help="glue" on={m.glue.on} onToggle={(on) => set('glue', { on })}>
        <Level label="Amount" value={m.glue.amount} shown={strengthReadout} resetTo={DEFAULT_WHOLE_MIX.glue.amount} onDone={(amount) => set('glue', { amount })} />
      </Effect>
      <StereoWidthEffect
        width={m.width}
        pan={0}
        onChange={(changes) => set('width', changes)}
      />
      <WholeMixPlugins song={song} storage={storage} change={change} playback={playback} />
      <HearInMono on={mono} onToggle={onMono} />
      <MatchLoudness on={matched} onToggle={onMatched} />
    </PanelBody>
  );
}

/** Hear in mono: for listening only, so it's the transport's (`Transport.mono`), not the song's. */
function HearInMono({ on, onToggle }: { on: boolean; onToggle: (on: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <Toggle title="Hear in mono" help="hearInMono" on={on} onToggle={onToggle} strong />
    </View>
  );
}

/** Match loudness: for listening only, so it's this device's (`Settings.matchLoudness`), not the song's. */
function MatchLoudness({ on, onToggle }: { on: boolean; onToggle: (on: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <Toggle title="Match loudness" help="matchLoudness" on={on} onToggle={onToggle} strong />
    </View>
  );
}
