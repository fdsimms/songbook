import { useRef, useState } from 'react';
import type { TextInputSelectionChangeEvent } from 'react-native';
import type { Modifier, Shortcut } from '../core/keys';
import {
  addCaret,
  changeCase,
  collapse,
  deleteLines,
  duplicateLines,
  joinLines,
  move,
  moveLines,
  native,
  newLine,
  others,
  selectAll,
  selected,
  selectLine,
  selectNext,
  single,
  skipNext,
  splitIntoLines,
  transpose,
  typed,
  typedInto,
  undoSelect,
  type Motion,
  type Range,
  type TextState,
} from '../core/textEdit';
import { emptyHistory, record, redo, undo } from '../core/textHistory';
import { useKeyCommands } from './keyCommands';

/**
 * Atom's text shortcuts on a text box while it has the cursor (src/core/textEdit.ts does the editing). With
 * `multi`, the box can hold several selections: the field shows the newest, `marks` are the others for the
 * screen to draw over it (src/ui/song/SectionTokens.tsx), and what's typed is done at all of them. Without,
 * every shortcut keeps one selection: ⌘D jumps to the next match instead of adding it.
 *
 * Spread `input` onto the TextInput in place of the screen's own onChangeText, onSelectionChange and selection;
 * the screen's are called from it. ⌘Z while the box has the cursor is this box's own undo (src/core/textHistory.ts),
 * selections included; once it lets go, ⌘Z is the song's again.
 */

/** Above every screen's shortcuts, so ⌘D, ⌘K and ⌘Z are the text's while a box has the cursor. */
const PRIORITY = 10;
/** How long ⌘K waits for its second key (⌘D, ⌘U or ⌘L). */
const CHORD_MS = 1500;
/**
 * After the box is given a selection, how long the selection it reports is not taken as the person moving it:
 * the field reports where its own edit left the caret before the text with every selection's edit arrives.
 */
const SETTLE_MS = 300;

type Selection = { start: number; end: number };

export interface TextEditing {
  input: {
    onChangeText: (text: string) => void;
    onSelectionChange: (e: TextInputSelectionChangeEvent) => void;
    selection: { start: number; end?: number } | undefined;
    onFocus: () => void;
    onBlur: () => void;
  };
  /** The selections the field doesn't show, to draw over it; none while it hasn't the cursor. */
  marks: Range[];
}

export function useTextEditing({
  value,
  onChangeText,
  onSelectionChange,
  selection,
  multi,
}: {
  value: string;
  onChangeText?: (text: string) => void;
  onSelectionChange?: (e: TextInputSelectionChangeEvent) => void;
  /** A selection the screen sets itself (after putting in a chord from the bar), which takes over from these. */
  selection?: { start: number; end?: number };
  multi: boolean;
}): TextEditing {
  const [focused, setFocused] = useState(false);
  const [, redraw] = useState(0);
  const state = useRef<TextState>(single(value, value.length));
  // The state before the latest edit made at several selections, while the field may still be showing it.
  const behind = useRef<TextState | null>(null);
  const history = useRef(emptyHistory());
  const given = useRef<Selection | undefined>(undefined);
  const settleUntil = useRef(0);
  const chordAt = useRef(0);
  const screenSelection = useRef(selection);
  const latest = useRef({ onChangeText, onSelectionChange });
  latest.current = { onChangeText, onSelectionChange };

  // The screen set a selection of its own: it's the one selection now.
  if (selection !== screenSelection.current) {
    screenSelection.current = selection;
    if (selection) {
      state.current = single(value, selection.start, selection.end ?? selection.start);
      given.current = undefined;
      behind.current = null;
    }
  }
  // The text changed from outside (a chord put in from the bar, the song's undo, the other device's save): one caret,
  // where the field's was, and a step to take back.
  if (state.current.text !== value) {
    const before = state.current;
    const n = native(before);
    state.current = single(value, Math.min(n.start, value.length), Math.min(n.end, value.length));
    behind.current = null;
    if (focused) history.current = record(history.current, before, state.current, false, Date.now());
  }

  const give = (next: TextState) => {
    given.current = native(next);
    settleUntil.current = Date.now() + SETTLE_MS;
  };

  /** Shows `next`: the text to the screen, the newest selection to the field. */
  const commit = (raw: TextState, typing = false) => {
    const before = state.current;
    const next = multi ? raw : collapse(raw);
    if (next === before) return;
    state.current = next;
    behind.current = null;
    if (next.text !== before.text) history.current = record(history.current, before, next, typing, Date.now());
    give(next);
    if (next.text !== before.text) latest.current.onChangeText?.(next.text);
    redraw((n) => n + 1);
  };
  const run = (edit: (s: TextState) => TextState) => () => commit(edit(state.current));

  const changeText = (text: string) => {
    const before = state.current;
    if (before.ranges.length === 1 && !behind.current) {
      const next = typed(before, text);
      state.current = next;
      history.current = record(history.current, before, next, true, Date.now());
      latest.current.onChangeText?.(text);
      return;
    }
    const { state: next, from } = typedInto(behind.current ? [before, behind.current] : [before], text);
    // Typed into the text with every edit in it: the field has caught up, so this is the state it may be behind now.
    if (from === 0) behind.current = before.ranges.length > 1 ? before : null;
    state.current = next;
    history.current = record(history.current, before, next, true, Date.now());
    if (next.text !== text) give(next);
    latest.current.onChangeText?.(next.text);
    redraw((n) => n + 1);
  };

  const changeSelection = (e: TextInputSelectionChangeEvent) => {
    latest.current.onSelectionChange?.(e);
    const { start, end } = e.nativeEvent.selection;
    const g = given.current;
    if (g && g.start === start && g.end === end) {
      given.current = undefined;
      settleUntil.current = 0;
      redraw((n) => n + 1);
      return;
    }
    if (Date.now() < settleUntil.current) return;
    const had = given.current;
    given.current = undefined;
    const next = selected(state.current, start, end);
    if (next === state.current && !had) return;
    if (next !== state.current) {
      state.current = next;
      behind.current = null;
    }
    redraw((n) => n + 1);
  };

  const undoOrRedo = (back: boolean) => () => {
    const r = back ? undo(history.current, state.current) : redo(history.current, state.current, Date.now());
    if (!r) return;
    history.current = r.history;
    const before = state.current;
    state.current = r.state;
    behind.current = null;
    give(r.state);
    if (r.state.text !== before.text) latest.current.onChangeText?.(r.state.text);
    redraw((n) => n + 1);
  };

  const chord = () => Date.now() - chordAt.current < CHORD_MS && ((chordAt.current = 0), true);
  const several = multi && state.current.ranges.length > 1;
  const key = (input: string, modifiers: Modifier[], title: string, go: () => void): Shortcut => ({ input, modifiers, title, beforeTyping: true, run: go });

  const shortcuts: Shortcut[] = [
    key('d', ['command'], multi ? 'Select the next match' : 'Select the word, then the next match', () => (chord() ? run(skipNext)() : run(selectNext)())),
    key('k', ['command'], 'Then ⌘D skips the match, ⌘U makes capitals, ⌘L small letters', () => {
      chordAt.current = Date.now();
    }),
    key('u', ['command'], multi ? 'Undo the last ⌘D' : 'Capitals (after ⌘K)', () => (chord() ? run((s) => changeCase(s, 'upper'))() : multi ? run(undoSelect)() : undefined)),
    key('l', ['command'], 'Select the line', () => (chord() ? run((s) => changeCase(s, 'lower'))() : run(selectLine)())),
    key('up', ['control', 'command'], 'Move the line up', run((s) => moveLines(s, -1))),
    key('down', ['control', 'command'], 'Move the line down', run((s) => moveLines(s, 1))),
    key('d', ['command', 'shift'], 'Duplicate the line', run(duplicateLines)),
    key('k', ['shift', 'control'], 'Delete the line', run(deleteLines)),
    key('return', ['command'], 'New line below', run((s) => newLine(s, 1))),
    key('return', ['command', 'shift'], 'New line above', run((s) => newLine(s, -1))),
    key('j', ['command'], 'Join with the next line', run(joinLines)),
    key('t', ['control'], 'Swap the letters either side', run(transpose)),
    key('z', ['command'], 'Undo', undoOrRedo(true)),
    key('z', ['command', 'shift'], 'Redo', undoOrRedo(false)),
    ...(multi
      ? [
          key('g', ['control', 'command'], 'Select every match', run(selectAll)),
          key('l', ['command', 'shift'], 'One selection on each line', run(splitIntoLines)),
          key('up', ['shift', 'control'], 'Add a cursor above', run((s) => addCaret(s, -1))),
          key('down', ['shift', 'control'], 'Add a cursor below', run((s) => addCaret(s, 1))),
        ]
      : []),
    ...(several ? [key('escape', [], 'Back to one cursor', run(collapse)), ...arrows((m, extend) => run((s) => move(s, m, extend)))] : []),
  ];
  useKeyCommands(shortcuts, { priority: PRIORITY, active: focused });

  return {
    input: {
      onChangeText: changeText,
      onSelectionChange: changeSelection,
      selection: given.current ?? selection,
      onFocus: () => {
        history.current = emptyHistory();
        setFocused(true);
      },
      onBlur: () => {
        state.current = collapse(state.current);
        behind.current = null;
        setFocused(false);
      },
    },
    marks: focused ? others(state.current) : [],
  };
}

/** The arrow keys every cursor follows while there are several: ⌥ by words, ⌘ to a line's ends, Shift to select. */
function arrows(go: (m: Motion, extend: boolean) => () => void): Shortcut[] {
  const out: Shortcut[] = [];
  const add = (input: string, modifiers: Modifier[], m: Motion, title: string) => {
    for (const extend of [false, true]) {
      out.push({ input, modifiers: extend ? [...modifiers, 'shift'] : modifiers, title: extend ? `Select ${title}` : `Move ${title}`, beforeTyping: true, run: go(m, extend) });
    }
  };
  add('left', [], 'left', 'left');
  add('right', [], 'right', 'right');
  add('up', [], 'up', 'up');
  add('down', [], 'down', 'down');
  add('left', ['option'], 'wordLeft', 'a word left');
  add('right', ['option'], 'wordRight', 'a word right');
  add('left', ['command'], 'lineStart', 'to the line start');
  add('right', ['command'], 'lineEnd', 'to the line end');
  add('up', ['command'], 'top', 'to the top');
  add('down', ['command'], 'bottom', 'to the bottom');
  return out;
}
