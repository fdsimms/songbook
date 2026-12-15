import { useEffect } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { nativeInputOptions } from '../core/recordingInput';
import type { Settings } from '../core/types';

/**
 * Tells the engine which microphone records and how whenever the settings change (and once they've
 * loaded). It applies them the next time the transport or the tuner starts.
 */
export function useInputOptions(settings: Settings) {
  const { input, stereo, rawInput, inputGains, armedInputs } = settings;
  useEffect(() => {
    void SongAudio?.setInputOptions(nativeInputOptions({ input, stereo, rawInput, inputGains, armedInputs })).catch(() => {});
  }, [input, stereo, rawInput, inputGains, armedInputs]);
}
