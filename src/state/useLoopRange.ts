import { useEffect, useRef, useState } from 'react';
import { rangeOnGrid } from '../core/gridChange';
import type { LoopRange } from '../core/loopRange';
import type { Song } from '../core/types';

/**
 * The loop on the Tracks tab (src/core/loopRange.ts). It isn't saved with the song, so a change of tempo or bar 1
 * can't move it as `withGrid` moves the sections: it's moved here, onto the same bars of the new ones, whoever
 * changed them (Song details, Undo, the other device).
 */
export function useLoopRange(song: Pick<Song, 'id' | 'bpm' | 'barOne'> | null): [LoopRange | null, (range: LoopRange | null) => void] {
  const [range, setRange] = useState<LoopRange | null>(null);
  const was = useRef(song);
  useEffect(() => {
    const before = was.current;
    was.current = song;
    if (before && song && before.id === song.id) setRange((r) => r && rangeOnGrid(r, before, song));
  }, [song?.id, song?.bpm, song?.barOne]);
  return [range, setRange];
}
