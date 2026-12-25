import { useEffect, useRef, useState } from 'react';
import type { NativeSyntheticEvent, TextInput, TextInputProps } from 'react-native';
import { alternatesFor } from '../../core/alternates';
import { letteredSections } from '../../core/chords';
import { baseOf, caretBeside, caretIn, caretKept, cursorOf, joinAbove, lineBelow, lineParts, renameSection, typeInto, withVersionsOf, type FieldBase, type LineCaret, type LineEdit, type LineParts } from '../../core/lineTyping';
import { editSong } from '../../core/song';
import type { Song } from '../../core/types';
import { selectedWord } from '../../core/wordLookup';
import { useKeyCommands } from '../../state/keyCommands';
import type { Change } from '../../state/useSong';

/** Over the shortcuts of the screens under it (src/state/keyCommands.ts), as a text box's own are. */
const PRIORITY = 10;

/** How long the box can take to put the caret where it's told: until then the one it reports is its own, the end of its words as it's first typed in. */
const SETTLE_MS = 300;

/** Whether the lyrics are being typed on, and where. The song's screen holds it, since its header folds for it, and since turning the phone makes the pane anew. */
export interface TypingHeld {
  on: boolean;
  set: (on: boolean) => void;
  at: { current: LineCaret | null };
}

export function useTypingHeld(): TypingHeld {
  const [on, set] = useState(false);
  const at = useRef<LineCaret | null>(null);
  return { on, set, at };
}

/** What the box held when it reported, for a key pressed before it showed the words it was given since. */
interface Held extends FieldBase {
  /** Words of its line that weren't in the box: a line joined to the one above, whose words the box didn't have yet. */
  before: string;
  /** Where its selection ended. */
  end: number;
}

export interface LineTyping {
  on: boolean;
  caret: LineCaret;
  /** The caret as a character of the lyrics, which is what the writing tools go by. */
  cursor: number;
  /** The caret's line. */
  raw: string;
  parts: LineParts;
  /** What the box holds: the line's words, or a section's name as far as it's typed. */
  text: string;
  /** The one word selected, if any. */
  picked: string | null;
  field: TextInputProps | null;
  input: { current: React.ComponentRef<typeof TextInput> | null };
  /** Puts the caret here, and starts typing if it isn't. */
  start: (caret: LineCaret) => void;
  stop: () => void;
  focus: () => void;
  /** Changes the lyrics where the caret is and moves the caret to where the edit says. `more` is the rest of what it does to the song. The box takes the keyboard back unless `focus` is false. */
  edit: (edit: (lyrics: string, caret: LineCaret) => LineEdit, more?: (song: Song) => Song, opts?: { focus?: boolean }) => void;
  /** The same for an edit that counts the caret in characters of the lyrics (src/core/slash.ts and the other tools). */
  place: (insert: (lyrics: string, cursor: number) => { lyrics: string; cursor: number }, opts?: { focus?: boolean }) => void;
}

/**
 * Typing on the lyrics page, a line at a time (src/core/lineTyping.ts works out what each edit does to the lyrics). The box (LineField.tsx) holds the words of
 * the caret's line. A line break typed in it, Delete at its start, a tap on another line and the arrow keys move it to another line.
 * `onReturn` is asked first when Return is pressed at the end of a line, and answers whether it was for it (a "/" command).
 */
export function useLineTyping({ song, change, held, onReturn, onFocus, onBlur, barId }: { song: Song; change: Change; held: TypingHeld; onReturn: () => boolean; onFocus: () => void; onBlur: () => void; /** The bar over the keyboard. */ barId: string | undefined }): LineTyping {
  const { lyrics } = song;
  const [at, setAt] = useState<{ lyrics: string; caret: LineCaret }>(() => ({ lyrics, caret: held.at.current ?? caretIn(lyrics, lyrics.length) }));
  const caret = caretKept(at.lyrics, lyrics, at.caret);
  const raw = lyrics.split('\n')[caret.line] ?? '';
  const parts = lineParts(raw, letteredSections(lyrics));
  // A section's name while it's typed: the heading keeps the last one it had while this is empty.
  const [name, setName] = useState<{ line: number; text: string } | null>(null);
  const text = parts.kind === 'section' && name?.line === caret.line ? name.text : parts.words;
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>(undefined);
  const [picked, setPicked] = useState<string | null>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const selection = useRef({ start: caret.at, end: caret.at });
  /** Where this stretch of typing began in the line. */
  const run = useRef(caret.at);
  const late = useRef<Held | null>(null);
  const settled = useRef(0);
  /** The line's other versions, which stay with it as it's typed in. */
  const versions = useRef<string | null>(null);
  const now = useRef({ song, lyrics, caret, text, parts });
  now.current = { song, lyrics, caret, text, parts };
  held.at.current = caret;

  /** The caret goes where the box doesn't know it is yet. */
  const put = (next: string, to: LineCaret, from: Song) => {
    const was = now.current;
    if (to.line !== was.caret.line || versions.current === null) versions.current = alternatesFor(from, next.split('\n')[to.line] ?? '')?.id ?? null;
    setAt({ lyrics: next, caret: to });
    setForced({ start: to.at, end: to.at });
    selection.current = { start: to.at, end: to.at };
    run.current = to.at;
    settled.current = Date.now() + SETTLE_MS;
  };
  // Something else changed the lyrics (Undo, another device): the caret has moved with its line, and the box has to be told.
  useEffect(() => {
    if (at.lyrics === lyrics) return;
    late.current = null;
    setName(null);
    put(lyrics, caret, song);
  }, [lyrics]);

  // Done is also at the top of the screen, which only turns typing off.
  useEffect(() => {
    if (held.on) return;
    late.current = null;
    setName(null);
    setPicked(null);
  }, [held.on]);

  /** Runs `make` on the lyrics as they are, and hands back what it made. */
  const make = (edit: (lyrics: string) => LineEdit, more: (song: Song, edit: LineEdit) => Song = (s) => s, opts?: { now: boolean }): { edit: LineEdit; song: Song } => {
    let made: { edit: LineEdit; song: Song } | null = null;
    change((s) => {
      const e = edit(s.lyrics);
      const next = more(e.lyrics === s.lyrics ? s : editSong(s, { lyrics: e.lyrics }, new Date()), e);
      made = { edit: { ...e, at: Math.min(e.at, lineParts(next.lyrics.split('\n')[e.line] ?? '', letteredSections(next.lyrics)).words.length), lyrics: next.lyrics }, song: next };
      return next;
    }, opts);
    return made ?? { edit: { lyrics, ...caret, kept: caret.line }, song };
  };

  const onChangeText = (next: string) => {
    const { caret: c, text: shown, parts: line } = now.current;
    const current: Held = { line: c.line, text: shown, before: '', end: selection.current.end };
    // The words a box reports are never the ones it had.
    const bases = [current, ...(late.current ? [late.current] : [])].filter((b) => b.text !== next);
    if (bases.length === 0) return;
    const base = bases[baseOf(bases, next)];
    if (base === current && next === `${shown.slice(0, current.end)}\n${shown.slice(current.end)}` && current.end === shown.length && onReturn()) {
      late.current = { ...current, text: next, end: next.length };
      return;
    }
    if (line.kind === 'section' && base === current) return nameTyped(next, c.line);
    const made = make(
      (l) => typeInto(l, { line: base.line, text: base.before + base.text }, base.before + next, base.before.length + base.end, base === current ? run.current : base.before.length + base.end),
      (s, e) => withVersionsOf(s, versions.current, e.kept),
    );
    const { edit } = made;
    // A key pressed before the box moved to another line goes in the line it was pressed on, and the caret stays in the new one.
    const follows = c.line >= base.line && c.line < base.line + base.text.split('\n').length;
    if (!follows) return put(edit.lyrics, caretKept(now.current.lyrics, edit.lyrics, c), made.song);
    const given = lineParts(edit.lyrics.split('\n')[edit.line] ?? '', letteredSections(edit.lyrics));
    setName(null);
    if (given.kind !== 'section' && given.words === next && edit.line === c.line) {
      late.current = null;
      setAt({ lyrics: edit.lyrics, caret: { line: edit.line, at: edit.at } });
      setForced(undefined);
      selection.current = { start: edit.at, end: edit.at };
      run.current = Math.min(run.current, edit.at);
      return;
    }
    late.current = { line: base.line, text: next, before: base.before, end: edit.line === base.line ? edit.at : next.length };
    put(edit.lyrics, { line: edit.line, at: edit.at }, made.song);
  };

  /** A section's name is typed: Return goes on to an empty line under it. */
  const nameTyped = (next: string, line: number) => {
    const [typed, ...rest] = next.split('\n');
    const under = rest.join('\n');
    const made = make((l) => {
      const renamed = typed.trim() ? renameSection(l, line, typed) : l;
      if (rest.length === 0) return { lyrics: renamed, line, at: typed.length, kept: line };
      const below = lineBelow(renamed, line);
      return under ? typeInto(below.lyrics, { line: below.line, text: '' }, under, 0, 0) : below;
    });
    if (rest.length > 0) {
      late.current = { line, text: next, before: '', end: next.length };
      setName(null);
      return put(made.edit.lyrics, made.edit, made.song);
    }
    late.current = null;
    const place = Math.min(typed.length, Math.max(0, selection.current.end + typed.length - now.current.text.length));
    setName({ line, text: typed });
    setForced(undefined);
    setAt({ lyrics: made.edit.lyrics, caret: { line, at: Math.min(place, made.edit.lyrics.split('\n')[line].length - 2) } });
    selection.current = { start: place, end: place };
  };

  const onSelectionChange = (e: NativeSyntheticEvent<{ selection: { start: number; end: number } }>) => {
    const { start, end } = e.nativeEvent.selection;
    // It comes with the words it's in, on the phone and in a browser, though the types don't say so.
    const inText = (e.nativeEvent as { text?: string }).text;
    const { lyrics: l, caret: c, text: shown } = now.current;
    if (inText !== undefined && inText !== shown) {
      if (late.current?.text === inText) late.current.end = end;
      return;
    }
    late.current = null;
    if (Date.now() < settled.current && start === end && start === shown.length && start !== c.at) return;
    if (start !== c.at || start !== end) run.current = start;
    selection.current = { start, end };
    setForced(undefined);
    setPicked(selectedWord(shown, start, end));
    if (start !== c.at) setAt({ lyrics: l, caret: { line: c.line, at: start } });
  };

  const move = (to: LineCaret) => {
    const { caret: c, text: shown, lyrics: l, song: s } = now.current;
    if (held.on && to.line !== c.line) late.current = { line: c.line, text: shown, before: '', end: selection.current.end };
    setName(null);
    setPicked(null);
    put(l, to, s);
  };
  const go = (by: -1 | 1, to?: number) => {
    const { lyrics: l, caret: c } = now.current;
    const next = caretBeside(l, c, by, to);
    if (next) move(next);
  };
  /** Delete with nothing before the caret in the box. */
  const deleteBack = () => {
    const { caret: c, text: shown, parts: line, lyrics: l } = now.current;
    if (line.kind === 'section') {
      if (shown !== '') return;
      const above = caretBeside(l, c, -1, Infinity);
      const { edit, song: after } = make((words) => ({ lyrics: renameSection(words, c.line, ''), ...(above ?? { line: 0, at: 0 }), kept: c.line }));
      setName(null);
      return put(edit.lyrics, edit, after);
    }
    const joined = joinAbove(l, c.line);
    if (!joined) return;
    // The line joined to keeps its versions, or takes this one's when it has none.
    const lines = l.split('\n');
    const id = (alternatesFor(now.current.song, lines[joined.line] ?? '') ?? alternatesFor(now.current.song, lines[c.line]))?.id ?? null;
    const { edit, song: after } = make((words) => (words === l ? joined : (joinAbove(words, c.line) ?? { lyrics: words, ...c, kept: c.line })), (s, e) => withVersionsOf(s, id, e.line));
    late.current = { line: edit.line, text: shown, before: edit.line === c.line ? '' : lineParts(edit.lyrics.split('\n')[edit.line] ?? '', letteredSections(edit.lyrics)).words.slice(0, edit.at), end: 0 };
    versions.current = null;
    put(edit.lyrics, edit, after);
  };

  const onKeyPress: TextInputProps['onKeyPress'] = (e) => {
    const { key } = e.nativeEvent;
    const { start, end } = selection.current;
    if (key === 'Backspace') {
      if (start === 0 && end === 0) {
        // A browser would go on to delete in the words the line was joined to.
        e.preventDefault();
        deleteBack();
      }
      return;
    }
    // Only a browser reports these here; a keyboard on the phone or the Mac comes through `useKeyCommands`.
    const act = key === 'ArrowUp' ? () => go(-1) : key === 'ArrowDown' ? () => go(1) : key === 'ArrowLeft' && end === 0 ? () => go(-1, Infinity) : key === 'ArrowRight' && start === now.current.text.length ? () => go(1, 0) : key === 'Escape' ? stop : null;
    if (!act) return;
    e.preventDefault();
    act();
  };

  const focus = () => input.current?.focus();
  const start = (to: LineCaret) => {
    move(to);
    if (!held.on) held.set(true);
    else focus();
  };
  const stop = () => held.set(false);
  const atStart = caret.at === 0;
  const atEnd = caret.at >= text.length;
  useKeyCommands(
    [
      { input: 'escape', title: 'Done writing', beforeTyping: true, run: stop },
      { input: 'up', title: 'Line above', beforeTyping: true, run: () => go(-1) },
      { input: 'down', title: 'Line below', beforeTyping: true, run: () => go(1) },
      ...(atStart ? [{ input: 'left', title: 'End of the line above', beforeTyping: true, run: () => go(-1, Infinity) }] : []),
      ...(atEnd ? [{ input: 'right', title: 'Start of the line below', beforeTyping: true, run: () => go(1, 0) }] : []),
    ],
    { priority: PRIORITY, active: held.on },
  );

  const edit: LineTyping['edit'] = (fn, more, opts) => {
    // A chord put over the line changes its text too, which its versions are filed under.
    const { edit: made, song: after } = make((l) => fn(l, caretKept(now.current.lyrics, l, now.current.caret)), (s, e) => (more ?? ((same) => same))(withVersionsOf(s, versions.current, e.kept)), { now: true });
    late.current = null;
    setName(null);
    put(made.lyrics, made, after);
    if (!held.on) held.set(true);
    else if (opts?.focus !== false) focus();
  };

  return {
    on: held.on,
    caret,
    cursor: cursorOf(lyrics, caret),
    raw,
    parts,
    text,
    picked,
    input,
    start,
    stop,
    focus,
    edit,
    place: (insert, opts) =>
      edit(
        (l, c) => {
          const r = insert(l, cursorOf(l, c));
          return { lyrics: r.lyrics, ...caretIn(r.lyrics, r.cursor), kept: c.line };
        },
        undefined,
        opts,
      ),
    field: held.on ? { value: text, onChangeText, onSelectionChange, onKeyPress, onFocus, onBlur, selection: forced, inputAccessoryViewID: barId } : null,
  };
}
