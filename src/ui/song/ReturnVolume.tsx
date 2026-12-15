import React from 'react';
import { returnFaderOf, returnOfFader, volumeLabel } from '../../core/volume';
import { Level } from './EffectParts';

/**
 * How loud the song reverb or song echo comes back into the mix (src/core/songReverb.ts `songReverbLevelOf`,
 * src/core/songEcho.ts `songEchoLevelOf`), on the same scale as a track's volume but stopping at 0 dB
 * (`returnFaderOf`). Turning it down turns down every track's share at once.
 */
export function ReturnVolume({ level, onDone }: { level: number; onDone: (level: number) => void }) {
  return <Level label="Volume" value={returnFaderOf(level)} shown={(v) => volumeLabel(returnOfFader(v))} resetTo={1} onDone={(v) => onDone(returnOfFader(v))} />;
}
