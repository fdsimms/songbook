import { useSyncExternalStore } from 'react';
import { NO_ZOOM, type RollZoom } from '../core/noteZoom';

/**
 * How the piano roll was left: its zoom (src/core/noteZoom.ts) and the tracks whose notes show behind the ones being edited
 * (src/core/ghostNotes.ts), kept in memory for as long as the app runs, so closing the notes or going to another track's
 * doesn't put them back. Track ids are never used twice, so one list does for every song.
 */
interface RollLook {
  zoom: RollZoom;
  ghosts: readonly string[];
}

let look: RollLook = { zoom: NO_ZOOM, ghosts: [] };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function put(next: Partial<RollLook>) {
  look = { ...look, ...next };
  for (const l of listeners) l();
}

export function setRollZoom(zoom: RollZoom) {
  put({ zoom });
}

/** Shows a track's notes behind the ones being edited, or puts them away. */
export function toggleGhost(trackId: string) {
  put({ ghosts: look.ghosts.includes(trackId) ? look.ghosts.filter((id) => id !== trackId) : [...look.ghosts, trackId] });
}

export function useRollLook(): RollLook {
  return useSyncExternalStore(subscribe, () => look);
}
