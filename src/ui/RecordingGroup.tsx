import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { clampGain, gainOffered, INPUT_KIND_LABEL, inputGainOf, inputInUse, stereoOffered, type InputInfo } from '../core/recordingInput';
import { useApp } from '../state/AppState';
import { demoInputs } from '../state/demo';
import { clampTyped } from '../core/typedValue';
import { Group, Icon, Row, Slider, Switch, tap } from './kit';
import { InterfaceInputs } from './InterfaceInputs';
import { TypedValue } from './TypedValue';
import { size, space, useColors } from './theme';

/** Settings' Recording group: which microphone, stereo, the phone's processing for speech, and the input level. */
export function RecordingGroup() {
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const [inputs, setInputs] = useState<InputInfo[]>(() => (SongAudio ? [] : demoInputs()));

  const list = useCallback(() => {
    SongAudio?.inputs()
      .then(setInputs)
      .catch(() => setInputs([]));
  }, []);
  // Listed again each time Settings is opened, since a microphone may have been plugged in.
  useFocusEffect(list);

  const inUse = inputInUse(inputs, settings.input);
  const gainShown = gainOffered(inUse);
  // The slider moves smoothly and saves once it's let go.
  const [gain, setGain] = useState(inUse ? inputGainOf(settings, inUse) : 1);
  const savedGain = inUse ? inputGainOf(settings, inUse) : 1;
  useEffect(() => setGain(savedGain), [savedGain]);

  const footerText = { color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4 };
  const inset = { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs };

  // Its own gap: Settings spaces its groups, but sees this one View, so the interface's group below would sit on this footer.
  return (
    <View style={{ gap: space.xl }}>
    <Group
      title="Recording"
      footer={
        <>
          <Text style={footerText}>Only microphones plugged in now are listed. Bluetooth ones, like AirPods, aren't: using one turns what you hear down to phone-call quality.</Text>
          <Text style={footerText}>
            {gainShown
              ? 'Set Input level so the meter stays out of the red on your loudest part.'
              : inUse?.kind === 'usb'
                ? "This interface's level can't be set from the phone. Set it on the interface so the meter stays out of the red on your loudest part."
                : "This microphone's level can't be set from the phone: sing softer or move back if the meter goes red."}
          </Text>
        </>
      }
    >
      <View style={{ paddingTop: space.md }}>
        <Text style={{ color: c.ink, fontSize: size.body, paddingHorizontal: space.lg, paddingBottom: space.xs }}>Microphone</Text>
        {inputs.length === 0 ? (
          <Text style={{ color: c.inkSoft, fontSize: size.small, paddingHorizontal: space.lg, paddingBottom: space.md }}>No microphone found.</Text>
        ) : (
          inputs.map((input) => {
            const on = input.uid === inUse?.uid;
            return (
              <Pressable
                key={input.uid}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${input.name}, ${INPUT_KIND_LABEL[input.kind]}`}
                onPress={() => {
                  if (on) return;
                  tap();
                  void updateSettings({ input: input.uid }).then(list);
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.md,
                  minHeight: 48,
                  paddingHorizontal: space.lg,
                  paddingVertical: space.xs,
                  backgroundColor: pressed ? c.fill : undefined,
                })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: c.ink, fontSize: size.body }}>{input.name}</Text>
                  <Text style={{ color: c.inkSoft, fontSize: size.small }}>{INPUT_KIND_LABEL[input.kind]}</Text>
                </View>
                {on ? <Icon name="checkmark" color={c.switchOn} size={17} fallback="✓" /> : null}
              </Pressable>
            );
          })
        )}
      </View>
      {stereoOffered(inUse) ? (
        <Row title="Record in stereo" subtitle="For an instrument or a room. Hold the phone upright with the screen toward you.">
          <Switch value={settings.stereo} onValueChange={(stereo) => void updateSettings({ stereo })} accessibilityLabel="Record in stereo" />
        </Row>
      ) : null}
      <Row
        title="Record without the phone's sound processing"
        subtitle="The phone tunes its microphone for speech. With this on, it records more like a studio microphone: fuller low end, a little quieter."
      >
        <Switch value={settings.rawInput} onValueChange={(rawInput) => void updateSettings({ rawInput })} accessibilityLabel="Record without the phone's sound processing" />
      </Row>
      {gainShown && inUse ? (
        <View style={inset}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={{ color: c.ink, fontSize: size.body }}>Input level</Text>
            <TypedValue
              label="Input level"
              unit="%"
              shown={`${Math.round(gain * 100)}%`}
              initial={String(Math.round(gain * 100))}
              onCommit={(percent) => {
                const v = Math.round(clampTyped(percent, 0, 100)) / 100;
                setGain(v);
                void updateSettings((now) => ({ inputGains: { ...now.inputGains, [inUse.uid]: v } }));
              }}
            />
          </View>
          <Slider
            label="Input level"
            value={gain}
            resetTo={clampGain(inUse.gain ?? 1)}
            onChange={setGain}
            onDone={(v) => void updateSettings((now) => ({ inputGains: { ...now.inputGains, [inUse.uid]: v } }))}
          />
        </View>
      ) : null}
    </Group>
      <InterfaceInputs input={inUse} />
    </View>
  );
}
