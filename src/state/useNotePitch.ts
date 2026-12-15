import { useEffect, useState } from 'react';
import { errorDetail } from '../core/failure';
import { readPitch } from './notePitch';
import type { Storage } from './storage';

export type PitchState = { kind: 'reading'; done: number } | { kind: 'ready'; pitch: Float32Array } | { kind: 'failed'; reason: string };

/**
 * A recording's pitch for drawing its notes (notePitch.ts follows it once a session): how far along
 * following it is, then the pitch, or why it couldn't be read. Null `path` reads nothing.
 */
export function useNotePitch(path: string | null, duration: number, storage: Pick<Storage, 'ensureDownloaded'> | null): PitchState | null {
  const [state, setState] = useState<{ path: string; value: PitchState } | null>(null);
  useEffect(() => {
    if (!path || !storage) return;
    let current = true;
    setState({ path, value: { kind: 'reading', done: 0 } });
    readPitch(path, duration, (p) => storage.ensureDownloaded(p), (done) => current && setState({ path, value: { kind: 'reading', done } })).then(
      (pitch) => current && setState({ path, value: { kind: 'ready', pitch } }),
      (e) => current && setState({ path, value: { kind: 'failed', reason: errorDetail(e) } }),
    );
    return () => {
      current = false;
    };
  }, [path, duration, storage]);
  // What was read for another recording isn't this one's.
  return path && state?.path === path ? state.value : path ? { kind: 'reading', done: 0 } : null;
}
