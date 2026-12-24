import { useEffect, useState } from 'react';
import { errorDetail } from '../core/failure';
import type { TakeToHear } from '../core/tune';
import { readPitch } from './notePitch';
import type { Storage } from './storage';

export type PitchState = { kind: 'reading'; done: number } | { kind: 'ready'; pitch: Float32Array } | { kind: 'failed'; reason: string };

/**
 * A recording's pitch for drawing its notes (notePitch.ts follows it once a session): how far along
 * following it is, then the pitch, or why it couldn't be read. `path` is where `hear`'s file is on
 * this device; null reads nothing.
 */
export function useNotePitch(path: string | null, hear: Pick<TakeToHear, 'reads'> | null, duration: number, storage: Pick<Storage, 'ensureDownloaded'> | null): PitchState | null {
  // As one string, so it's read again only when the file or the parts of it change.
  const wanted = path ? JSON.stringify({ path, reads: hear?.reads ?? null }) : null;
  const [state, setState] = useState<{ wanted: string; value: PitchState } | null>(null);
  useEffect(() => {
    if (!wanted || !storage) return;
    const { path, reads } = JSON.parse(wanted) as { path: string } & Pick<TakeToHear, 'reads'>;
    let current = true;
    setState({ wanted, value: { kind: 'reading', done: 0 } });
    readPitch(path, duration, (p) => storage.ensureDownloaded(p), (done) => current && setState({ wanted, value: { kind: 'reading', done } }), reads).then(
      (pitch) => current && setState({ wanted, value: { kind: 'ready', pitch } }),
      (e) => current && setState({ wanted, value: { kind: 'failed', reason: errorDetail(e) } }),
    );
    return () => {
      current = false;
    };
  }, [wanted, duration, storage]);
  // What was read for another recording isn't this one's.
  return wanted && state?.wanted === wanted ? state.value : wanted ? { kind: 'reading', done: 0 } : null;
}
