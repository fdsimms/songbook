import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { COLUMN } from '../../core/layout';
import { inputKindLine, stereoOffered } from '../../core/recordingInput';
import { useApp } from '../../state/AppState';
import { useInputs } from '../../state/useInputs';
import { InterfaceInputs } from '../InterfaceInputs';
import { Body, Group, Mark, Row, Switch, usePageEnd, Waiting } from '../kit';
import { HelpGroup } from '../TermHelp';
import { ScreenHeader } from '../ScreenHeader';
import { size, space, useColors, useContentMax } from '../theme';

/**
 * Settings, Microphone: which microphone records, recording in stereo where it can, and an interface's
 * inputs (src/ui/InterfaceInputs.tsx). This device only.
 */
export function MicrophoneSettingsScreen() {
  const pageEnd = usePageEnd();
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const { inputs, inUse, list } = useInputs();

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Microphone" small column={COLUMN.form} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: pageEnd, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <HelpGroup title="Plugged in now" help={{ name: 'Bluetooth microphones', text: "AirPods and other Bluetooth microphones aren't listed: recording with one turns what you hear down to phone-call quality." }}>
          {inputs === null ? (
            <View style={{ minHeight: 52, paddingHorizontal: space.lg, justifyContent: 'center' }}>
              <Waiting text="Looking for microphones." />
            </View>
          ) : inputs.length === 0 ? (
            <Body soft style={{ padding: space.lg }}>
              No microphone found.
            </Body>
          ) : (
            inputs.map((input) => {
              const on = input.uid === inUse?.uid;
              return (
                <Pressable
                  key={input.uid}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${input.name}, ${inputKindLine(input)}`}
                  onPress={() => {
                    if (on) return;
                    void updateSettings({ input: input.uid }).then(list);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.md,
                    minHeight: 52,
                    paddingHorizontal: space.lg,
                    paddingVertical: space.md,
                    backgroundColor: pressed ? c.fill : undefined,
                  })}
                >
                  <View style={{ flex: 1, gap: space.xxs }}>
                    <Text style={{ color: c.ink, fontSize: size.body }}>{input.name}</Text>
                    <Text style={{ color: c.inkSoft, fontSize: size.small }}>{inputKindLine(input)}</Text>
                  </View>
                  <Mark kind="tick" on={on} />
                </Pressable>
              );
            })
          )}
        </HelpGroup>

        {stereoOffered(inUse) ? (
          <Group>
            <Row title="Record in stereo" subtitle="For an instrument or a room. Hold the phone upright with the screen toward you.">
              <Switch value={settings.stereo} onValueChange={(stereo) => void updateSettings({ stereo })} accessibilityLabel="Record in stereo" />
            </Row>
          </Group>
        ) : null}

        <InterfaceInputs input={inUse} />
      </ScrollView>
    </View>
  );
}
