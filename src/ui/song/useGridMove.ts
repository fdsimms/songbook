import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SNAP } from '../../core/noteEntry';
import { backInTime, DEFAULT_GRID_MOVE, gridMoveControls, ontoGrid, placesLeft, timesOf, type GridMove, type NoteTimes } from '../../core/noteGrid';
import type { Note, Song } from '../../core/types';
import { useCardControls } from './EffectCardParts';

/**
 * Moving notes onto the grid (src/core/noteGrid.ts), while its knobs are out (GridMovePanel.tsx). The notes shown move as a
 * knob turns, and the song's own each time it's let go of, so the track's sound follows while the song plays. Those
 * edits stay out of undo: Done puts the notes back and moves them once more as one step, and Cancel only puts them back.
 * Leaving without either (closing the notes, another view) is Done, since what's heard and seen by then is the moved notes.
 */
export function useGridMove({ notes, song, snap, edit }: { notes: readonly Note[]; song: Song; /** What notes snap to on the roll, which it starts from. */ snap: number; edit: (fn: (notes: Note[]) => Note[], opts?: { history: false }) => void }) {
  // Where the notes were when it was opened: the picked ones, or all of them. Null while it's shut.
  const [from, setFrom] = useState<{ times: NoteTimes; all: boolean } | null>(null);
  // Strength, Swing and Move ends too stay as they were set, for the next notes.
  const [move, setMove] = useState<GridMove>(DEFAULT_GRID_MOVE);
  const [grid, setGrid] = useState(DEFAULT_SNAP);
  const apply = (next: GridMove, on: number) => {
    setMove(next);
    if (from) edit((ns) => ontoGrid(ns, from.times, next, on, song), { history: false });
  };
  const turns = useCardControls(move, (m) => gridMoveControls(m, grid), (next) => apply(next, grid));
  const now = turns.shown;
  const shown = useMemo(() => (from ? ontoGrid(notes, from.times, now, grid, song) : notes), [notes, from, now, grid, song]);
  const left = useMemo(() => (from ? placesLeft(shown, from.times) : NONE), [shown, from]);

  const back = () => from && edit((ns) => backInTime(ns, from.times), { history: false });
  const done = () => {
    if (!from) return;
    back();
    edit((ns) => ontoGrid(ns, from.times, move, grid, song));
    setFrom(null);
  };
  const finish = useRef(done);
  finish.current = done;
  useEffect(() => () => finish.current(), []);

  return {
    open: from !== null,
    /** How many notes it moves, null for every one. */
    count: from && !from.all ? from.times.size : null,
    /** The notes as they'd be let go of now, and where the ones that moved were. */
    shown, left,
    grid, move, turns,
    setGrid: (g: number) => {
      setGrid(g);
      apply(move, g);
    },
    toggleEnds: () => apply({ ...move, ends: !move.ends }, grid),
    /** Opens it for these notes, or for every note, on the roll's snap (a sixteenth note where that's off). */
    start: (ids: readonly string[] | null) => {
      const times = timesOf(notes, ids);
      const on = snap > 0 ? snap : DEFAULT_SNAP;
      setGrid(on);
      setFrom({ times, all: ids === null });
      edit((ns) => ontoGrid(ns, times, move, on, song), { history: false });
    },
    done,
    cancel: () => {
      back();
      setFrom(null);
    },
  };
}

const NONE: readonly Note[] = [];

export type GridMoving = ReturnType<typeof useGridMove>;
