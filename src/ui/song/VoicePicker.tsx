import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NO_INSTRUMENTS, instrumentChoices, pickedNow, type KeysSound } from '../../core/instruments';
import { COLUMN } from '../../core/layout';
import { pluginStatus, samePlugin, type PluginInfo } from '../../core/plugins';
import { isSweep, LIVE_SWEEP } from '../../core/sweep';
import { PITCHED_VOICES, SYNTH_VOICES, SYNTH_VOICE_LABEL, type SynthVoice } from '../../core/synth';
import type { Song, TrackPlugin } from '../../core/types';
import { keyDown, keyUp } from '../../state/keysSound';
import { deviceName, pluginsUnavailable, useInstalledPlugins, useInstalledPluginsFailure } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import { keysReady, useInstrumentOpening, usePlayKeys } from '../../state/usePlayKeys';
import { Body, Icon, Label, pressedRow, tap } from '../kit';
import { PickPill } from '../MenuPill';
import { FindPlugins } from './FindPlugins';
import { usePresetHeard } from './usePresetHeard';
import { SheetHeader } from '../SheetHeader';
import { SheetModal } from '../SheetModal';
import { useHover } from '../useHover';
import { dim, radius, size, space, useColors, useContentMax, weight } from '../theme';

/** What each sound is like, under its name in the list and behind the help mark beside Sound. */
export const VOICE_HINT: Record<SynthVoice, string> = {
  bright: 'A buzzy sawtooth, like a classic analog synth.',
  hollow: 'A square wave, hollow like a clarinet or an old video game.',
  soft: 'Rounded and gentle, like a flute.',
  warm: 'Three slightly detuned sawtooths that swell in and fade out slowly, like strings.',
  organ: 'Clean sine tones stacked at the note and above it, held at full level while a key is down, like a drawbar organ.',
  electricPiano: 'Mellow and bell-like. Notes fade as they are held, and hard ones are brighter.',
  piano: 'A simple piano. Notes fade as they are held, and hard ones are brighter.',
  noiseUp: 'Hiss that gets brighter and louder until the note ends, for building into a chorus. Make the note as long as the build. Higher notes sweep higher.',
  noiseDown: 'Hiss that starts bright and gets darker and quieter until the note ends, for the start of a chorus. Higher notes sweep higher.',
};

/** The note played when a sound is tapped (middle C), how loud, and for how long. A sweep plays all the way. */
const TRY_NOTE = 60;
const TRY_VELOCITY = 96;
const TRY_MS = 900;
const tryMs = (sound: KeysSound) => (!sound.instrument && sound.voice && isSweep(sound.voice) ? LIVE_SWEEP * 1000 : TRY_MS);

export interface PickerProps {
  song: Song;
  storage: Storage | null;
  /** The Keys track the sound is for, whose effects it's tried through; null for a sound with no track yet. */
  trackId: string | null;
  voice: SynthVoice;
  onPick: (voice: SynthVoice) => void;
  /**
   * For a Keys track: the instruments from other apps, in the same list (src/core/instruments.ts). `picked` is the one
   * it's on, in place of `voice`; `make` is an installed one as the track's; `controls` is its presets and controls
   * (InstrumentControls.tsx), shown under it in the list. Absent where only Tinpan's sounds
   * can be used: a synth version and notes from a take. Those play a tune, so they aren't offered the noise sweeps.
   */
  instruments?: { picked: TrackPlugin | null; make: (info: PluginInfo) => TrackPlugin; onPick: (instrument: TrackPlugin) => void; controls: (instrument: TrackPlugin) => React.ReactNode };
  /** While recording: a tap picks the sound without playing it, since the microphone would hear it. */
  quiet?: boolean;
  disabled?: boolean;
}

/**
 * A sound picked from a list: the row says which it is, and opens the sheet. Used wherever a sound is
 * chosen: a Keys track's Notes card (TrackSound.tsx), a synth version and notes from a take.
 */
export function VoiceRow(props: PickerProps) {
  const [open, setOpen] = useState(false);
  const { voice, disabled } = props;
  const instrument = props.instruments?.picked;
  return (
    <>
      <SoundRowButton name={instrument?.name ?? SYNTH_VOICE_LABEL[voice]} maker={instrument?.maker} disabled={disabled} onPress={() => setOpen(true)} />
      <SheetModal visible={open} onClose={() => setOpen(false)}>
        <VoiceSheet {...props} onClose={() => setOpen(false)} />
      </SheetModal>
    </>
  );
}

/** The row naming a track's sound, and its maker when it's another app's, that opens the list. */
function SoundRowButton({ name, maker, disabled, onPress }: { name: string; maker?: string; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={`Sound: ${name}${maker ? `, by ${maker}` : ''}. Change it.`}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.smd,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: radius.md,
        backgroundColor: pressedRow(c, pressed, hover.hovered && !disabled ? c.hoverWash : c.bg),
        opacity: disabled ? dim.disabled : 1,
      })}
    >
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text style={{ color: c.ink, fontSize: size.body }}>{name}</Text>
        {maker ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{maker}</Text> : null}
      </View>
      <Icon name="chevron.right" color={c.inkFaint} size={13} fallback="›" />
    </Pressable>
  );
}

/** The same list behind a pill named after the sound, at the top of the notes' editor. */
export function VoiceButton(props: PickerProps) {
  const [open, setOpen] = useState(false);
  const opening = useInstrumentOpening();
  const { voice, disabled } = props;
  const name = props.instruments?.picked?.name ?? SYNTH_VOICE_LABEL[voice];
  return (
    <>
      <PickPill text={name} label={`Sound: ${name}. Pick another.`} busy={opening && !!props.instruments?.picked} disabled={disabled} onPress={() => setOpen(true)} />
      <SheetModal visible={open} onClose={() => setOpen(false)}>
        <VoiceSheet {...props} onClose={() => setOpen(false)} />
      </SheetModal>
    </>
  );
}

/** The list itself. Tapping a sound picks it and plays a note on it, and a MIDI keyboard plays it while the list is open. */
function VoiceSheet({ song, storage, trackId, voice: first, onPick, instruments, quiet, onClose }: PickerProps & { onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const [sound, setSound] = useState<KeysSound>({ voice: first, instrument: instruments?.picked ?? null });
  const voices = instruments ? SYNTH_VOICES : PITCHED_VOICES;
  // Counted, so tapping the sound already picked plays it again.
  const [taps, setTaps] = useState(0);
  const instrument = pickedNow(sound.instrument, instruments?.picked ?? null);
  usePlayKeys(song, storage, trackId ?? '', { voice: sound.voice, instrument }, 'always');
  usePresetHeard(instrument, () => setTaps((n) => n + 1));

  // After `usePlayKeys`, whose own effect has asked for the new sound by the time this waits for it.
  const muted = useRef(quiet);
  muted.current = quiet;
  const playing = useRef(sound);
  playing.current = sound;
  useEffect(() => {
    if (taps === 0 || muted.current) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    void keysReady().then((ready) => {
      // Another sound was tapped, or the list closed, while this one was being opened.
      if (!live || !ready) return;
      keyDown(TRY_NOTE, TRY_VELOCITY);
      timer = setTimeout(() => {
        timer = null;
        keyUp(TRY_NOTE);
      }, tryMs(playing.current));
    });
    return () => {
      live = false;
      if (!timer) return;
      clearTimeout(timer);
      keyUp(TRY_NOTE);
    };
  }, [taps]);

  return (
    <>
      <SheetHeader title="Sound" onDone={onClose} />
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ gap: space.sm }}>
          {instruments ? <Label>Tinpan</Label> : null}
          <SoundList>
            {voices.map((v, i) => (
              <SoundChoice
                key={v}
                name={SYNTH_VOICE_LABEL[v]}
                detail={VOICE_HINT[v]}
                on={!sound.instrument && v === sound.voice}
                last={i === voices.length - 1}
                onPress={() => {
                  tap();
                  setSound({ voice: v, instrument: null });
                  setTaps((n) => n + 1);
                  if (v !== sound.voice || sound.instrument) onPick(v);
                }}
              />
            ))}
          </SoundList>
        </View>
        {instruments && trackId ? (
          <InstrumentList
            picked={instrument}
            controls={instruments.controls}
            onPick={(info) => {
              tap();
              const again = instrument && samePlugin(instrument, info);
              const next = again ? instrument : instruments.make(info);
              setSound({ voice: sound.voice, instrument: next });
              setTaps((n) => n + 1);
              if (!again) instruments.onPick(next);
            }}
          />
        ) : null}
      </ScrollView>
    </>
  );
}

/**
 * The instruments from other apps on this device, the one picked even when it isn't here, and Find instruments. The
 * one picked has its presets and controls open under it, so the rows below it move when another is picked (the owner's
 * choice over a Settings button in its row, which moves nothing but is one tap more).
 */
export function InstrumentList({ picked, controls, onPick }: { picked: TrackPlugin | null; controls: (instrument: TrackPlugin) => React.ReactNode; onPick: (info: PluginInfo) => void }) {
  const c = useColors();
  const installed = useInstalledPlugins();
  const lookupFailure = useInstalledPluginsFailure();
  const opening = useInstrumentOpening();
  const [finding, setFinding] = useState(false);
  const unavailable = pluginsUnavailable();
  const choices = installed ? instrumentChoices(installed) : null;
  // Not on this device, but what the track is on: shown, so the list says what's picked.
  const missing = picked && pluginStatus(picked, installed, null, false).kind === 'missing' ? picked : null;
  const rows = (choices?.length ?? 0) + (missing ? 1 : 0);
  return (
    <View style={{ gap: space.sm }}>
      <Label>Instruments from other apps</Label>
      {unavailable ? (
        <Body soft>{unavailable}</Body>
      ) : !choices ? (
        <ActivityIndicator color={c.inkSoft} style={{ alignSelf: 'flex-start' }} />
      ) : rows === 0 ? (
        <Body soft>{lookupFailure ?? NO_INSTRUMENTS}</Body>
      ) : (
        <SoundList>
          {missing ? <SoundChoice name={missing.name} detail={`Not installed on this ${deviceName()}`} on last={rows === 1} disabled /> : null}
          {choices.map((p, i) => {
            const on = !!picked && samePlugin(picked, p);
            const last = i === choices.length - 1;
            return (
              <React.Fragment key={`${p.subtype}|${p.manufacturer}`}>
                <SoundChoice name={p.name} detail={p.maker} on={on} busy={on && opening} last={last && !on} onPress={() => onPick(p)} />
                {on ? <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, gap: space.md, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>{controls(picked)}</View> : null}
              </React.Fragment>
            );
          })}
        </SoundList>
      )}
      {finding ? (
        <FindPlugins installed={installed} instruments onDone={() => setFinding(false)} />
      ) : (
        <SoundList>
          <SoundChoice name="Find instruments" detail="Browse instruments in the App Store" opens last onPress={() => setFinding(true)} />
        </SoundList>
      )}
    </View>
  );
}

export function SoundList({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>{children}</View>;
}

export function SoundChoice({
  name,
  detail,
  on = false,
  busy,
  opens,
  last,
  disabled,
  onPress,
}: {
  name: string;
  detail: string;
  on?: boolean;
  /** It's being opened, which an instrument from another app can take a few seconds over. */
  busy?: boolean;
  /** Opens more under it rather than being a sound to pick. */
  opens?: boolean;
  last: boolean;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const c = useColors();
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole={opens ? 'button' : 'radio'}
      accessibilityLabel={name}
      accessibilityHint={detail}
      accessibilityState={opens ? undefined : { checked: on, disabled: !!disabled, busy: !!busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.border,
        backgroundColor: pressedRow(c, pressed, on ? c.accentSoft : hover.hovered ? c.hoverWash : undefined),
      })}
    >
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{name}</Text>
        {detail ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{detail}</Text> : null}
      </View>
      {/* Always there, so picking a sound moves nothing. */}
      <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
        {opens ? <Icon name="chevron.right" color={c.inkFaint} size={13} fallback="›" /> : busy ? <ActivityIndicator size="small" color={c.accent} /> : on ? <Icon name="checkmark" color={c.accent} size={16} fallback="✓" /> : null}
      </View>
    </Pressable>
  );
}
