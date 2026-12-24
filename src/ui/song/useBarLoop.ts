import { useEffect, useRef } from 'react';
import { barsLabel, type BarLoop } from '../../core/barLoop';
import { rangeIsOn, rangeOver, type LoopRange } from '../../core/loopRange';

/**
 * An editor's own Loop, for the bars it shows (`win`, src/core/barLoop.ts): the beat's (useBeat.ts) or the notes'
 * (useNoteEntry.ts). It sets the loop over the ruler, and one switched on here follows what the editor shows (another
 * part, another bar), until the range is changed anywhere else.
 */
export function useBarLoop(win: BarLoop | null, loopRange: LoopRange | null, onLoop: (range: LoopRange | null) => void, locked: boolean): { on: boolean; disabled: boolean; title: string; toggle: () => void } {
  const on = !!win && rangeIsOn(loopRange, win.start, win.end);
  const owned = useRef(false);
  const last = useRef(win);
  useEffect(() => {
    const was = last.current;
    last.current = win;
    if (!owned.current) return;
    if (!loopRange?.on || !win) {
      owned.current = false;
      return;
    }
    if (rangeIsOn(loopRange, win.start, win.end)) return;
    if (was && rangeIsOn(loopRange, was.start, was.end)) onLoop(rangeOver(win.start, win.end));
    else owned.current = false;
    // Only a change of the bars or of the range matters, not the callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win?.start, win?.end, loopRange]);
  return {
    on,
    disabled: !win || locked,
    title: win ? `Loop ${barsLabel(win).toLowerCase()}` : 'Loop',
    toggle: () => {
      if (!win) return;
      owned.current = !on;
      onLoop(on && loopRange ? { ...loopRange, on: false } : rangeOver(win.start, win.end));
    },
  };
}
