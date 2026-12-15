import React from 'react';
import { Text } from 'react-native';
import { groupLabel, inputCount, isArmed, multiOffered, pairsOf, setArmed, type InputGroup, type InputInfo } from '../core/recordingInput';
import { useApp } from '../state/AppState';
import { Group, Row, Switch } from './kit';
import { size, useColors } from './theme';

/**
 * Settings' setup for recording several inputs of an audio interface at once, each onto its own track
 * (src/core/recordingInput.ts decides what's offered). Shown under Recording only when the microphone in
 * use is an interface that sends more than one input. Each input has a switch, and so does each pair
 * (1 and 2, 3 and 4) for recording two as one stereo track; turning one on turns the other off.
 */
export function InterfaceInputs({ input }: { input: InputInfo | null }) {
  const c = useColors();
  const { settings, updateSettings } = useApp();
  if (!input || !multiOffered(input)) return null;
  const count = inputCount(input);
  const armed = settings.armedInputs[input.uid] ?? [];
  const arm = (group: InputGroup, on: boolean) => {
    // Arming an input also chooses this interface, since that is what the engine asks for the inputs.
    void updateSettings((now) => ({ input: input.uid, armedInputs: { ...now.armedInputs, [input.uid]: setArmed(now.armedInputs[input.uid] ?? [], group, on) } }));
  };
  const footerText = { color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4 };
  const single = Array.from({ length: count }, (_, i) => [i]);

  return (
    <Group
      title={`${input.name} inputs`}
      footer={
        <>
          <Text style={footerText}>Each input you turn on records onto its own track. The first one records onto the track you record on. The others go onto tracks named for them, e.g. "Input 2", made if the song has none.</Text>
          <Text style={footerText}>With none turned on, recording uses one input, as before. Set each input's level on the interface.</Text>
        </>
      }
    >
      {single.map((group) => (
        <Row key={group[0]} title={groupLabel(group)}>
          <Switch value={isArmed(armed, group)} onValueChange={(on) => arm(group, on)} accessibilityLabel={`Record ${groupLabel(group)}`} />
        </Row>
      ))}
      {pairsOf(count).map((pair) => (
        <Row key={`pair${pair[0]}`} title={`${groupLabel(pair)} as one stereo track`} subtitle="For two microphones that belong together, e.g. overheads.">
          <Switch value={isArmed(armed, pair)} onValueChange={(on) => arm(pair, on)} accessibilityLabel={`Record ${groupLabel(pair)} as one stereo track`} />
        </Row>
      ))}
    </Group>
  );
}
