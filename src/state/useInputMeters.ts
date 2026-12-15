import { useCallback, useEffect, useState } from 'react';
import type { SongAudioNative } from '../../modules/song-audio';
import { inputMeters } from '../core/recordingInput';

/**
 * The meter of each input while several inputs of an interface are recorded (`onInputLevels`): a label
 * and a level for each, in the order the engine reports them. `begin` is given what the recording
 * started with (`StartedRecording.labels`) and `end` clears it when the recording stops. Empty
 * while one input records, whose meter is the transport's `level`.
 */
export function useInputMeters(engine: SongAudioNative | null) {
  const [labels, setLabels] = useState<string[]>([]);
  const [levels, setLevels] = useState<number[]>([]);
  useEffect(() => {
    if (!engine) return;
    const sub = engine.addListener('onInputLevels', (e) => setLevels(e.levels));
    return () => sub.remove();
  }, [engine]);
  const begin = useCallback((names: string[]) => {
    setLevels([]);
    setLabels(names);
  }, []);
  const end = useCallback(() => begin([]), [begin]);
  return { meters: inputMeters(labels, levels), begin, end };
}
