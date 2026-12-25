import { useEffect } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { DEFAULT_SETTINGS } from '../core/library';
import { nativeInputOptions, type NativeInputOptions } from '../core/recordingInput';
import type { Settings } from '../core/types';

let set: NativeInputOptions = nativeInputOptions(DEFAULT_SETTINGS);

/** What the engine was last told, for a recording that puts it back after a choice of its own (`recordUnprocessed`). */
export function inputOptionsNow(): NativeInputOptions {
  return set;
}

/**
 * Tells the engine which microphone records and how whenever the settings change (and once they've
 * loaded). It applies them the next time the transport or the tuner starts.
 */
export function useInputOptions(settings: Settings) {
  const { input, stereo, rawInput, inputGains, armedInputs } = settings;
  useEffect(() => {
    set = nativeInputOptions({ input, stereo, rawInput, inputGains, armedInputs });
    void SongAudio?.setInputOptions(set).catch(() => {});
  }, [input, stereo, rawInput, inputGains, armedInputs]);
}
