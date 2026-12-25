import { useEffect, useRef, useState } from 'react';
import { rangeOnGrid } from '../core/gridChange';
import type { LoopRange } from '../core/loopRange';
import type { Song } from '../core/types';
import type { Transport } from './useTransport';

/**
 * The loop on the Tracks tab (src/core/loopRange.ts). It isn't saved with the song, so a change of tempo or bar 1
 * can't move it as `withGrid` moves the sections: it's moved here, onto the same bars of the new ones, whoever
 * changed them (Song details, Undo, the other device).
 *
 * Moving the playhead out of the loop while the song goes round it leaves the loop (`movePlayhead`), so Loop is
 * switched off then, with the range kept: what the button says is what's heard.
 */
export function useLoopRange(song: Pick<Song, 'id' | 'bpm' | 'barOne' | 'beatsPerBar' | 'beatUnit'> | null, transport: Pick<Transport, 'mode' | 'looping'>): [LoopRange | null, (range: LoopRange | null) => void] {
  const [range, setRange] = useState<LoopRange | null>(null);
  const was = useRef(song);
  useEffect(() => {
    const before = was.current;
    was.current = song;
    if (before && song && before.id === song.id) setRange((r) => r && rangeOnGrid(r, before, song));
  }, [song?.id, song?.bpm, song?.barOne, song?.beatsPerBar, song?.beatUnit]);
  const { mode, looping } = transport;
  const round = useRef(looping);
  useEffect(() => {
    const left = mode === 'playing' && round.current && !looping;
    round.current = looping;
    if (left) setRange((r) => (r?.on ? { ...r, on: false } : r));
  }, [mode, looping]);
  return [range, setRange];
}
