import { useEffect, useRef } from 'react';
import { caretAfter, typedOver } from '../../core/mergeText';
import type { Song } from '../../core/types';
import type { Arrived } from '../../state/useSong';

/** How long a key pressed before the field showed new words can take to report the old ones. */
const LATE_MS = 500;

/**
 * Typing in a field whose words can be changed under it by a save that brought in another device's lines.
 * The field ignores the new words when a key was pressed meanwhile, and reports its own without them, which
 * would take them out of the song. Returns what each change the field reports makes the words (`typedOver`),
 * given the words as they are now.
 */
export function useTypedOver(words: string): (typed: string, now: string) => { text: string; caret: number | null } {
  /** The words the field is known to have shown. */
  const shown = useRef(words);
  useEffect(() => {
    const t = setTimeout(() => (shown.current = words), LATE_MS);
    return () => clearTimeout(t);
  }, [words]);
  return (typed, now) => {
    const r = now === shown.current ? { text: typed, caret: null } : typedOver(shown.current, now, typed);
    shown.current = typed;
    return r;
  };
}

/**
 * Keeps the caret in the line it was in when another device's lines arrive while the lyrics are being
 * written (`caretAfter`). `wordsOf` is the lyrics being edited, the song's own or a draft's.
 */
export function useCaretKept(arrived: Arrived | null, wordsOf: (song: Song) => string | null, caret: number, moveTo: (caret: number) => void): void {
  const latest = useRef({ wordsOf, caret, moveTo });
  latest.current = { wordsOf, caret, moveTo };
  const seen = useRef(arrived);
  useEffect(() => {
    if (!arrived || arrived === seen.current) return;
    seen.current = arrived;
    const { wordsOf: words, caret: at, moveTo: move } = latest.current;
    const before = words(arrived.before);
    const after = words(arrived.after);
    if (before !== null && after !== null && before !== after) move(caretAfter(before, after, at));
  }, [arrived]);
}
