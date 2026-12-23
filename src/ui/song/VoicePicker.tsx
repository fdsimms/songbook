import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLUMN } from '../../core/layout';
import { SYNTH_VOICES, SYNTH_VOICE_LABEL, type SynthVoice } from '../../core/synth';
import type { Song } from '../../core/types';
import { keyDown, keyUp } from '../../state/keysSound';
import type { Storage } from '../../state/storage';
import { keysReady, usePlayKeys } from '../../state/usePlayKeys';
import { Button, Icon, pressedRow, tap } from '../kit';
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
};

/** The note played when a sound is tapped (middle C), how loud, and for how long. */
const TRY_NOTE = 60;
const TRY_VELOCITY = 96;
const TRY_MS = 900;

interface PickerProps {
  song: Song;
  storage: Storage | null;
  /** The Keys track the sound is for, whose effects it's tried through; null for a sound with no track yet. */
  trackId: string | null;
  voice: SynthVoice;
  onPick: (voice: SynthVoice) => void;
  /** While recording: a tap picks the sound without playing it, since the microphone would hear it. */
  quiet?: boolean;
  disabled?: boolean;
}

/**
 * A synth sound picked from a list: the row says which it is, and opens the sheet. Used wherever a sound is
 * chosen: a Keys track's Notes card (NoteVoice.tsx), a synth version and notes from a take.
 */
export function VoiceRow(props: PickerProps) {
  const c = useColors();
  const hover = useHover();
  const [open, setOpen] = useState(false);
  const { voice, disabled } = props;
  return (
    <>
      <Pressable
        {...hover.props}
        accessibilityRole="button"
        accessibilityLabel={`Sound: ${SYNTH_VOICE_LABEL[voice]}. Change it.`}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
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
        <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{SYNTH_VOICE_LABEL[voice]}</Text>
        <Icon name="chevron.right" color={c.inkFaint} size={13} fallback="›" />
      </Pressable>
      <SheetModal visible={open} onClose={() => setOpen(false)}>
        <VoiceSheet {...props} onClose={() => setOpen(false)} />
      </SheetModal>
    </>
  );
}

/** The same list behind a small button named after the sound, for the toolbars of the keyboard and the note editor. */
export function VoiceButton(props: PickerProps) {
  const [open, setOpen] = useState(false);
  const { voice, disabled } = props;
  return (
    <>
      <Button title={SYNTH_VOICE_LABEL[voice]} icon="pianokeys" small disabled={disabled} accessibilityLabel={`Sound: ${SYNTH_VOICE_LABEL[voice]}. Change it.`} onPress={() => setOpen(true)} />
      <SheetModal visible={open} onClose={() => setOpen(false)}>
        <VoiceSheet {...props} onClose={() => setOpen(false)} />
      </SheetModal>
    </>
  );
}

/** The list itself. Tapping a sound picks it and plays a note on it, and a MIDI keyboard plays it while the list is open. */
function VoiceSheet({ song, storage, trackId, voice: first, onPick, quiet, onClose }: PickerProps & { onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const [voice, setVoice] = useState(first);
  // Counted, so tapping the sound already picked plays it again.
  const [taps, setTaps] = useState(0);
  usePlayKeys(song, storage, trackId ?? '', voice);

  // After `usePlayKeys`, whose own effect has asked for the new sound by the time this waits for it.
  const muted = useRef(quiet);
  muted.current = quiet;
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
      }, TRY_MS);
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
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>
          {SYNTH_VOICES.map((v, i) => (
            <VoiceChoice
              key={v}
              voice={v}
              on={v === voice}
              last={i === SYNTH_VOICES.length - 1}
              onPress={() => {
                tap();
                setVoice(v);
                setTaps((n) => n + 1);
                if (v !== voice) onPick(v);
              }}
            />
          ))}
        </View>
      </ScrollView>
    </>
  );
}

function VoiceChoice({ voice, on, last, onPress }: { voice: SynthVoice; on: boolean; last: boolean; onPress: () => void }) {
  const c = useColors();
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="radio"
      accessibilityLabel={SYNTH_VOICE_LABEL[voice]}
      accessibilityHint={VOICE_HINT[voice]}
      accessibilityState={{ checked: on }}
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
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{SYNTH_VOICE_LABEL[voice]}</Text>
        <Text style={{ color: c.inkSoft, fontSize: size.small }}>{VOICE_HINT[voice]}</Text>
      </View>
      {/* Always there, so picking a sound moves nothing. */}
      <View style={{ width: 18, alignItems: 'center' }}>{on ? <Icon name="checkmark" color={c.accent} size={16} fallback="✓" /> : null}</View>
    </Pressable>
  );
}
