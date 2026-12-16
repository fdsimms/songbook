import React from 'react';
import { fromDb, toDb } from '../../core/loudness';
import { LEAST_VOLUME_DB, returnFaderOf, returnOfFader, volumeLabel } from '../../core/volume';
import { Level, type Typing } from './EffectParts';

/** The return's volume typed in dB, from its lowest (silent) to 0 dB. */
export const typedReturnDb: Typing = {
  unit: 'dB',
  initial: (v) => (v > 0 ? String(Math.round(toDb(returnOfFader(v)) * 10) / 10) : ''),
  toValue: (db) => returnFaderOf(fromDb(Math.min(0, Math.max(LEAST_VOLUME_DB, db)))),
  hint: 'Silent to 0 dB.',
};

/**
 * How loud the song reverb or song echo comes back into the mix (src/core/songReverb.ts `songReverbLevelOf`,
 * src/core/songEcho.ts `songEchoLevelOf`), on the same scale as a track's volume but stopping at 0 dB
 * (`returnFaderOf`). Turning it down turns down every track's share at once.
 */
export function ReturnVolume({ level, onDone }: { level: number; onDone: (level: number) => void }) {
  return <Level typed={typedReturnDb} label="Volume" value={returnFaderOf(level)} shown={(v) => volumeLabel(returnOfFader(v))} resetTo={1} onDone={(v) => onDone(returnOfFader(v))} />;
}
