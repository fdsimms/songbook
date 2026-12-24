import React from 'react';
import { View } from 'react-native';
import { editSong } from '../../core/song';
import { wholeMixControls } from '../../core/effectControls';
import { effectPicture } from '../../core/effectPictures';
import { DEFAULT_EFFECTS, withCompressionAmount } from '../../core/effects';
import type { TermId } from '../../core/termHelp';
import { wholeMixOf, type WholeMix } from '../../core/wholeMix';
import type { Song } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { PanelBody, PanelHeader } from '../kit';
import { useTermHelp } from '../TermHelp';
import { space, useColors } from '../theme';
import { ControlsCard } from './EffectCard';
import { Toggle } from './EffectParts';
import { EqCard } from './EqCard';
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
  const put = <K extends keyof WholeMix>(key: K, to: WholeMix[K]) => change((s) => editSong(s, { wholeMix: { ...wholeMixOf(s), [key]: to } }, new Date()));
  const card = (title: string, key: 'saturation' | 'glue' | 'width') => (
    <ControlsCard
      title={title}
      help={key satisfies TermId}
      on={m[key].on}
      onToggle={(on) => put(key, { ...m[key], on })}
      saved={m}
      controlsOf={(mix) => wholeMixControls(mix, key)}
      onChange={(next) => put(key, next[key])}
      picture={(mix, w, h) => wholeMixPicture(mix, key, w, h)}
      place={{ shape: 'sheet' }}
    />
  );
  const help = useTermHelp('wholeMix');
  return (
    <PanelBody>
      <PanelHeader kind="Whole mix" mark={help.button} onClose={onDone} />
      {help.panel}
      <EqCard eq={m.eq} onChange={(eq) => put('eq', eq)} spectrum={{ kind: 'mix', live: playing }} place={{ shape: 'sheet' }} />
      {card('Saturation', 'saturation')}
      {card('Glue', 'glue')}
      {card('Stereo width', 'width')}
      <WholeMixPlugins song={song} storage={storage} change={change} playback={playback} />
      <HearInMono on={mono} onToggle={onMono} />
      <MatchLoudness on={matched} onToggle={onMatched} />
    </PanelBody>
  );
}

/** The same pictures a track's effects have: Glue is a compressor, so it's drawn as one that strong. */
function wholeMixPicture(m: WholeMix, key: 'saturation' | 'glue' | 'width', w: number, h: number) {
  if (key === 'glue') return effectPicture({ ...DEFAULT_EFFECTS, compression: withCompressionAmount(DEFAULT_EFFECTS.compression, m.glue.amount) }, 'compression', w, h);
  return effectPicture({ ...DEFAULT_EFFECTS, [key]: m[key] }, key, w, h);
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
