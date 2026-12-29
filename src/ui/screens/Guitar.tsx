import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useIsFocused } from 'expo-router';
import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ampSteps, GUITAR_CARDS, pickedSound, type Guitar } from '../../core/guitar';
import { COLUMN } from '../../core/layout';
import { beatUnitOf } from '../../core/timeSignature';
import type { Track } from '../../core/types';
import { useApp } from '../../state/AppState';
import { changeGuitarSong, guitarStorage, guitarTabOpen, switchGuitar, useGuitar, useGuitarOn } from '../../state/guitar';
import { useGuitarPlay, type GuitarPlay } from '../../state/useGuitarPlay';
import { AmpBlock } from '../guitar/AmpBlock';
import { GuitarDock, useGuitarDockHeight } from '../guitar/GuitarDock';
import { useTightForWords } from '../guitar/room';
import { SoundRow } from '../guitar/SoundRow';
import { TunerCard } from '../guitar/TunerCard';
import { Icon, Notice, Switch } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { GuitarSkeleton } from '../skeletons/Guitar';
import { EffectGrid, useEffectChain } from '../song/EffectChain';
import type { PluginPlayback } from '../song/Plugins';
import { KnobScrollView } from '../song/ScrollHold';
import { TrackAccent } from '../song/TrackAccent';
import { size, space, useColors, useContentMax, weight } from '../theme';
import { Toast, useShownFor } from '../Toast';

const AWAKE = 'guitar-tab';

const EFFECTS_NOTE = "Effects change how you hear the guitar, and don't change what you record. A recording in Scraps keeps this sound to play with.";

/**
 * Playing an electric guitar with no song and nothing to set up: plug an interface in, open the tab and play (src/core/guitar.ts).
 * It stays on when a song is opened, to play along (src/ui/GuitarLine.tsx).
 */
export function GuitarScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { guitar, status } = useGuitar();
  const on = useGuitarOn();
  const play = useGuitarPlay(guitar, focused);
  const [savedShown] = useShownFor(play.savedCount || undefined, 3000);
  const dockH = useGuitarDockHeight();

  useEffect(() => {
    guitarTabOpen(focused);
    return () => guitarTabOpen(false);
  }, [focused]);

  // Playing a guitar touches nothing on the screen for minutes.
  const awake = focused && on;
  useEffect(() => {
    if (!awake) return;
    void activateKeepAwakeAsync(AWAKE).catch(() => undefined);
    return () => void deactivateKeepAwake(AWAKE).catch(() => undefined);
  }, [awake]);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Guitar" column={COLUMN.form} actions={<OnSwitch wanted={guitar ? guitar.on : null} busy={status.kind === 'starting'} />} />
      {guitar ? <GuitarPage guitar={guitar} track={pickedSound(guitar)} listening={focused} play={play} /> : <GuitarSkeleton />}
      {/* Straight over the bar that was tapped, wherever the page is scrolled to. */}
      {play.message ? <Notice text={play.message} onDismiss={play.clearMessage} style={{ marginHorizontal: space.lg, marginBottom: space.sm }} /> : null}
      {guitar ? <GuitarDock guitar={guitar} play={play} column={COLUMN.form} bottom={insets.bottom} /> : null}
      {savedShown ? (
        <Toast bottom={dockH + insets.bottom + space.sm} fit>
          <Icon name="checkmark.circle" size={18} fallback="✓" />
          <Saved />
        </Toast>
      ) : null}
    </View>
  );
}

function Saved() {
  const c = useColors();
  return <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>Saved to Scraps, with this sound.</Text>;
}

function OnSwitch({ wanted, busy }: { /** Null while that's being read: its place is kept. */ wanted: boolean | null; busy: boolean }) {
  const c = useColors();
  const tight = useTightForWords();
  return (
    <View accessibilityElementsHidden={wanted === null} importantForAccessibility={wanted === null ? 'no-hide-descendants' : 'auto'} pointerEvents={wanted === null ? 'none' : 'auto'} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.xs, opacity: wanted === null ? 0 : 1 }}>
      {/* As wide for "On" as for "Off", so the search button beside it stays put. */}
      {tight ? null : <Text accessible={false} importantForAccessibility="no" style={{ minWidth: 24, textAlign: 'right', color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{wanted ? 'On' : 'Off'}</Text>}
      <Switch accessibilityLabel="Guitar" value={wanted ?? false} busy={busy} onValueChange={(next) => switchGuitar(next)} />
    </View>
  );
}

function GuitarPage({ guitar, track, listening, play }: { guitar: Guitar; track: Track; listening: boolean; play: GuitarPlay }) {
  const maxWidth = useContentMax(COLUMN.form);
  const { storage } = useApp();
  const { song } = guitar;
  const playback: PluginPlayback = { play: () => void play.play(), loop: () => undefined, stop: () => void play.stop(), looping: null, at: null };
  return (
    <KnobScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md, maxWidth, width: '100%', alignSelf: 'center' }}>
      <TunerCard guitar={guitar} listening={listening} />
      <SoundRow guitar={guitar} track={track} storage={storage} />
      <TrackAccent song={song} track={track}>
        <AmpBlock key={`amp ${track.id}`} guitar={guitar} track={track} times={{ bpm: song.bpm, beatsPerBar: song.beatsPerBar, beatUnit: beatUnitOf(song) }} playback={playback} />
        {/* Its own for each sound: which cards there are is that sound's. */}
        <Effects key={track.id} guitar={guitar} track={track} playback={playback} />
      </TrackAccent>
    </KnobScrollView>
  );
}

function Effects({ guitar, track, playback }: { guitar: Guitar; track: Track; playback: PluginPlayback }) {
  const chain = useEffectChain({ song: guitar.song, track, storage: guitarStorage(), change: changeGuitarSong, playing: false, playback, live: { apart: ampSteps(track), always: GUITAR_CARDS, note: EFFECTS_NOTE } });
  return <EffectGrid chain={chain} />;
}
