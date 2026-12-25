import { useEffect, useRef } from 'react';
import { presetPicked } from '../../core/instruments';
import type { TrackPlugin } from '../../core/types';

/**
 * Calls `play` when a preset of the instrument picked in a Sound list (VoicePicker.tsx, DrumSound.tsx) is picked there,
 * so a preset is heard as it's tapped, the way a sound is. Used after the list's `usePlayKeys`, whose own effect has
 * asked for the keys on that preset by the time this one plays.
 */
export function usePresetHeard(instrument: TrackPlugin | null, play: () => void): void {
  const was = useRef(instrument);
  useEffect(() => {
    const before = was.current;
    was.current = instrument;
    if (presetPicked(before, instrument)) play();
  }, [instrument]);
}
