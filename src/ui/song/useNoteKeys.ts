import { useIsFocused } from 'expo-router';
import type { RollZoom } from '../../core/noteZoom';
import { useKeyCommands } from '../../state/keyCommands';

/**
 * The piano roll's editing keys, for the notes picked in it: the ones that act on the open clip while none is
 * (LayersPane.tsx), so these come first while there's something for them to do. Up and Down move the picked notes a half step, and with
 * Shift an octave; Left and Right stay the playhead's, which is where Paste puts notes. The timeline's zoom keys zoom the
 * roll while it's open, and with Shift its rows. While notes are being moved onto the grid only the zoom is left, and Escape
 * puts them back.
 */
export function useNoteKeys({ active, moving, cancelMove, zoomBy, picked, copied, pickAll, pickNone, duplicate, copy, cut, paste, remove, transpose }: {
  /** The piano roll is showing. */
  active: boolean;
  /** Notes are being moved onto the grid (useGridMove.ts). */
  moving: boolean;
  cancelMove: () => void;
  zoomBy: (way: keyof RollZoom, more: boolean) => void;
  /** Whether any note is picked, and whether any is copied. */
  picked: boolean;
  copied: boolean;
  pickAll: () => void;
  pickNone: () => void;
  duplicate: () => void;
  copy: () => void;
  cut: () => void;
  paste: () => void;
  remove: () => void;
  transpose: (semitones: number) => void;
}): void {
  const focused = useIsFocused();
  useKeyCommands(
    [
      { input: '=', modifiers: ['command'], title: 'Zoom the notes in', run: () => zoomBy('across', true) },
      { input: '-', modifiers: ['command'], title: 'Zoom the notes out', run: () => zoomBy('across', false) },
      { input: '=', modifiers: ['command', 'shift'], title: 'Taller rows', run: () => zoomBy('tall', true) },
      { input: '-', modifiers: ['command', 'shift'], title: 'Shorter rows', run: () => zoomBy('tall', false) },
      // Shift turns = into + and - into _, and Apple's docs don't say which of the two a UIKeyCommand is matched against, so both are
      // registered. These have no title, so the list of keys shows each once.
      { input: '+', modifiers: ['command', 'shift'], title: '', run: () => zoomBy('tall', true) },
      { input: '_', modifiers: ['command', 'shift'], title: '', run: () => zoomBy('tall', false) },
      ...(moving ? [{ input: 'escape', title: 'Put the notes back', unlessTyping: true, run: cancelMove }] : []),
    ],
    { priority: 2, active: active && focused },
  );
  useKeyCommands(
    [
      { input: 'a', modifiers: ['command'], title: 'Pick every note', unlessTyping: true, run: pickAll },
      ...(copied ? [{ input: 'v', modifiers: ['command' as const], title: 'Paste the copied notes at the playhead', unlessTyping: true, run: paste }] : []),
      ...(picked
        ? [
            { input: 'escape', title: 'Let go of the picked notes', unlessTyping: true, run: pickNone },
            { input: 'd', modifiers: ['command' as const], title: 'Duplicate the picked notes', run: duplicate },
            { input: 'c', modifiers: ['command' as const], title: 'Copy the picked notes', unlessTyping: true, run: copy },
            { input: 'x', modifiers: ['command' as const], title: 'Cut the picked notes', unlessTyping: true, run: cut },
            { input: 'delete', title: 'Delete the picked notes', unlessTyping: true, run: remove },
            { input: 'up', title: 'Move the picked notes up a half step', unlessTyping: true, run: () => transpose(1) },
            { input: 'down', title: 'Move the picked notes down a half step', unlessTyping: true, run: () => transpose(-1) },
            { input: 'up', modifiers: ['shift' as const], title: 'Move the picked notes up an octave', unlessTyping: true, run: () => transpose(12) },
            { input: 'down', modifiers: ['shift' as const], title: 'Move the picked notes down an octave', unlessTyping: true, run: () => transpose(-12) },
          ]
        : []),
    ],
    { priority: 2, active: active && focused && !moving },
  );
}
