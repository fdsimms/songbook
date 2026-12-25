import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { clampGain, gainOffered, inputGainOf } from '../core/recordingInput';
import { useApp } from '../state/AppState';
import { useInputs } from '../state/useInputs';
import { clampTyped } from '../core/typedValue';
import { Group, Row, Slider, Switch } from './kit';
import { ListenSwitch } from './ListenSwitch';
import { TypedValue } from './TypedValue';
import { size, space, useColors } from './theme';

/**
 * Settings' Recording group: the microphone (chosen on its own screen, src/ui/screens/MicrophoneSettings.tsx),
 * its input level, the phone's processing for speech, hearing yourself in wired headphones, taking the song out of
 * what's recorded without any, and listening while the song plays.
 */
export function RecordingGroup() {
  const c = useColors();
  const router = useRouter();
  const { settings, updateSettings } = useApp();
  const { inputs, inUse } = useInputs();

  const gainShown = gainOffered(inUse);
  // The slider moves smoothly and saves once it's let go.
  const savedGain = inUse ? inputGainOf(settings, inUse) : 1;
  const [gain, setGain] = useState(savedGain);
  useEffect(() => setGain(savedGain), [savedGain]);

  const inset = { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs };

  return (
    <Group
      title="Recording"
      // Nothing about the microphone's level until it's known which one it is.
      footer={
        inputs === null
          ? undefined
          : gainShown
            ? 'Set Input level so the meter stays out of the red on your loudest part.'
            : inUse?.kind === 'usb'
              ? "This interface's level can't be set from the phone. Set it on the interface so the meter stays out of the red on your loudest part."
              : "This microphone's level can't be set from the phone: sing softer or move back if the meter goes red."
      }
    >
      <Row title="Microphone" onPress={() => router.push('/microphone')}>
        {inputs === null ? (
          <ActivityIndicator size="small" color={c.inkSoft} accessibilityLabel="Looking for microphones" />
        ) : (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.body, flexShrink: 1, maxWidth: '55%' }}>
            {inUse?.name ?? (inputs.length === 0 ? 'None found' : '')}
          </Text>
        )}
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
      {/* On is the phone's own processing for speech; off is `rawInput`, iOS's measurement mode. */}
      <Row title="Phone's voice processing" subtitle="Off records a fuller, more natural sound. Real room always records without it.">
        <Switch value={!settings.rawInput} onValueChange={(on) => void updateSettings({ rawInput: !on })} accessibilityLabel="Phone's voice processing" />
      </Row>
      <Row title="Hear yourself while recording" subtitle="Wired headphones or a USB audio interface.">
        <Switch value={settings.monitor} onValueChange={(monitor) => void updateSettings({ monitor })} accessibilityLabel="Hear yourself while recording" />
      </Row>
      <Row title="Take the song out of speaker recordings" subtitle="Without headphones, the microphone hears the song too.">
        <Switch value={settings.songOut} onValueChange={(songOut) => void updateSettings({ songOut })} accessibilityLabel="Take the song out of speaker recordings" />
      </Row>
      <Row title="Listen while the song plays" subtitle="So you can keep what you just played without pressing Record. iOS shows its orange microphone dot while it listens.">
        <ListenSwitch />
      </Row>
    </Group>
  );
}
