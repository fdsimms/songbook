import React from 'react';
import { View } from 'react-native';
import { groupLabel, inputChoiceOf, inputCount, multiOffered, pairOf, setInputChoice, type InputChoice, type InputInfo } from '../core/recordingInput';
import { useApp } from '../state/AppState';
import { Row, Segmented } from './kit';
import { HelpGroup } from './TermHelp';

/**
 * The Microphone screen's setup for recording several inputs of an audio interface at once, each onto its own
 * track (src/core/recordingInput.ts decides what's offered). Shown only when the microphone in use is
 * an interface that sends more than one input. Each input is Off, Mono (a track of its own), or part of
 * its pair (1+2, 3+4) as one stereo track (`setInputChoice`).
 */
export function InterfaceInputs({ input }: { input: InputInfo | null }) {
  const { settings, updateSettings } = useApp();
  if (!input || !multiOffered(input)) return null;
  const count = inputCount(input);
  const armed = settings.armedInputs[input.uid] ?? [];
  const choose = (i: number, choice: InputChoice) => {
    // Arming an input also chooses this interface, since that is what the engine asks for the inputs.
    void updateSettings((now) => ({ input: input.uid, armedInputs: { ...now.armedInputs, [input.uid]: setInputChoice(now.armedInputs[input.uid] ?? [], i, count, choice) } }));
  };

  return (
    <HelpGroup
      title={`${input.name} inputs`}
      help={{ name: 'Interface inputs', text: "The first input that's on records onto the track you record on, and each of the others onto a track named for it. 1+2 records two inputs as one stereo track, e.g. overheads. With all of them off, recording uses one input." }}
      footer="Set each input's level on the interface."
    >
      {Array.from({ length: count }, (_, i) => {
        const pair = pairOf(i, count);
        const options: { value: InputChoice; label: string }[] = [
          { value: 'off', label: 'Off' },
          { value: 'mono', label: 'Mono' },
          ...(pair ? [{ value: 'pair' as const, label: `${pair[0] + 1}+${pair[1] + 1}` }] : []),
        ];
        return (
          <Row key={i} title={groupLabel([i])}>
            <View style={{ width: pair ? 186 : 124 }}>
              <Segmented options={options} value={inputChoiceOf(armed, i, count)} onChange={(choice) => choose(i, choice)} />
            </View>
          </Row>
        );
      })}
    </HelpGroup>
  );
}
