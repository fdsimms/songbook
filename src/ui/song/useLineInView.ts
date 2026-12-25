import { useEffect, useRef } from 'react';
import { Keyboard, type HostInstance } from 'react-native';
import { scrollToShow } from '../../core/edgeScroll';
import { rectOf } from '../rectOf';
import { space } from '../theme';
import type { DragStore } from './ChordDrag';
import type { SlotStore } from './LineField';
import type { LineTyping } from './useLineTyping';

/** What's kept clear over and under the line: its chords are over it. */
const ROOM = space.xxl;

/**
 * Keeps the line being typed on in view: over the keyboard and its bar, and on the page as the cursor goes from line to line. iOS scrolls to a text
 * box when the keyboard comes up, but not to one that's moved while it's typed in, as this one is (LineField.tsx).
 */
export function useLineInView(slot: SlotStore, { on, caret, text }: LineTyping, drag: DragStore | null) {
  const show = useRef(() => undefined as void);
  show.current = () => {
    if (!on || !slot.words || !drag?.scroller) return;
    const line = rectOf(slot.words);
    const page = rectOf(drag.scroller as unknown as HostInstance);
    // A browser has no keyboard to measure.
    const keyboard = Keyboard.metrics?.()?.screenY ?? Infinity;
    const by = scrollToShow(line.y, line.y + line.height, page.y, Math.min(page.y + page.height, keyboard), ROOM);
    if (Math.abs(by) > 1) drag.scroller.scrollTo({ y: Math.max(0, drag.scrollY + by), animated: true });
  };
  useEffect(() => {
    // Once the header has folded and the bar is drawn.
    const t = setTimeout(() => show.current(), 60);
    return () => clearTimeout(t);
  }, [on, caret.line, text]);
  useEffect(() => {
    if (!on) return;
    const subs = (['keyboardDidShow', 'keyboardDidChangeFrame'] as const).map((e) => Keyboard.addListener(e, () => show.current()));
    return () => subs.forEach((s) => s.remove());
  }, [on]);
}
