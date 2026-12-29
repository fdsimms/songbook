import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Guitar } from '../../core/guitar';
import { beatName, GUITAR_BEATS } from '../../core/guitarBeat';
import { formatTime, tempoText } from '../../core/timeline';
import { changeGuitar, changeGuitarSong, useGuitarOn } from '../../state/guitar';
import type { GuitarPlay } from '../../state/useGuitarPlay';
import { pressDim } from '../kit';
import { MenuPill } from '../MenuPill';
import { SheetButton } from '../SheetHeader';
import { SetTempo } from '../song/SetTempo';
import { PlayStopButton, RecordButton } from '../song/TransportButtons';
import { radius, size, space, stroke, tabular, useColors, useContentMax, useWideScale, weight } from '../theme';

const BUTTON = 48;

/** How tall the bar is over the safe area, for what floats over it. */
export function useGuitarDockHeight(): number {
  return Math.round(BUTTON * useWideScale()) + 2 * space.md + stroke.line;
}

/**
 * The bar along the bottom of the Guitar tab: the click or beat to play along to, its tempo, Play and Record. While it records, how
 * long it's been takes the place of the first two, which can't be changed then.
 */
export function GuitarDock({ guitar, play, column, bottom }: { guitar: Guitar; play: GuitarPlay; column: number; /** The safe area under the bar. */ bottom: number }) {
  const c = useColors();
  const maxWidth = useContentMax(column);
  const on = useGuitarOn();
  const beat = beatName(guitar.beat);
  const { playing, recording, starting, saving } = play;
  return (
    <View style={{ borderTopWidth: stroke.line, borderTopColor: c.border, backgroundColor: c.surface, paddingVertical: space.md, paddingBottom: Math.max(bottom, space.md) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, maxWidth, width: '100%', alignSelf: 'center' }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          {recording ? (
            <Text accessibilityLabel={`Recording, ${formatTime(play.recorded)}`} style={{ color: c.record, fontSize: size.clock, fontWeight: weight.bold, ...tabular }}>
              {formatTime(play.recorded)}
            </Text>
          ) : (
            <>
              <MenuPill text={beat} label={`Play along to: ${beat}`} title="Play along to" background={c.fill} items={GUITAR_BEATS.map((b) => ({ title: b.name, checked: b.id === guitar.beat, onPress: () => changeGuitar((g) => ({ ...g, beat: b.id })) }))} />
              <TempoPill guitar={guitar} />
            </>
          )}
        </View>
        <PlayStopButton playing={playing} starting={starting === 'beat'} label={playing ? 'Stop' : `Play the ${beat === 'Click' ? 'click' : `${beat} beat`}`} disabled={recording || starting === 'recording'} diameter={BUTTON} onPress={() => void (playing ? play.stop() : play.play())} />
        <RecordButton
          recording={recording}
          starting={starting === 'recording'}
          saving={saving}
          label={recording ? 'Stop recording' : 'Record into Scraps'}
          disabled={!recording && (!on || starting === 'beat')}
          diameter={BUTTON}
          onPress={() => void (recording ? play.stop() : play.record())}
        />
      </View>
    </View>
  );
}

/** The tempo, which opens a card to type another or tap it. */
function TempoPill({ guitar }: { guitar: Guitar }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const text = tempoText(guitar.song);
  const close = () => setOpen(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Tempo, ${text} beats a minute`} onPress={() => setOpen(true)} style={pressDim({ minHeight: 40, minWidth: 48, paddingHorizontal: space.md, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, cursor: 'pointer' })}>
        <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{text}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          {/* Behind the card rather than around it: VoiceOver reads a button as one element, and couldn't reach the field inside it. */}
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
          <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'center', padding: space.lg }}>
            <View style={{ alignSelf: 'center', width: '100%', maxWidth: 360, gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
              <SetTempo song={guitar.song} change={changeGuitarSong} />
              <View style={{ alignItems: 'flex-end' }}>
                <SheetButton title="Done" strong onPress={close} />
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
