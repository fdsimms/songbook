import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { inputInUse, type InputInfo } from '../core/recordingInput';
import { useApp } from './AppState';
import { demoInputs } from './demo';

/**
 * The microphones plugged in now and the one a recording would use, for Settings' Recording group and
 * the Microphone screen. Listed again each time the screen is shown, since a microphone may have been
 * plugged in; `list` lists them again after a choice, since iOS changes the one it says is current. `inputs` is null
 * until the first list is in, which isn't the same as none.
 */
export function useInputs(): { inputs: InputInfo[] | null; inUse: InputInfo | null; list: () => void } {
  const { settings } = useApp();
  const [inputs, setInputs] = useState<InputInfo[] | null>(() => (SongAudio ? null : demoInputs()));
  const list = useCallback(() => {
    SongAudio?.inputs()
      .then(setInputs)
      .catch(() => setInputs([]));
  }, []);
  useFocusEffect(list);
  return { inputs, inUse: inputInUse(inputs ?? [], settings.input), list };
}
