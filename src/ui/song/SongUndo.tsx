import { createContext, useContext } from 'react';

/**
 * The song screen's undo, for a sheet over it (the Notes editor) whose changes are undo steps but which
 * covers the header's Undo button. `undo` is null where there's nothing to undo, or while the song
 * plays or records, the same moments the header's button is greyed out.
 */
export const SongUndoContext = createContext<(() => void) | null>(null);

export function useSongUndo(): (() => void) | null {
  return useContext(SongUndoContext);
}
