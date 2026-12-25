import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';

/** How long after a pick the page is still settling: a panel growing in, the clip's strip taking the toolbar's place. */
const SETTLING_MS = 800;
/** How long the page keeps one height before it counts as settled. */
const STILL_MS = 60;

/**
 * Scrolls the Tracks page to the row picked on it, each time `picked` changes, and again when `opened` turns true: a
 * clip picked by holding it leaves the page where it is, so its settings would open on top of it. The panel that opens for the row takes
 * height from the page a moment later, and a page can't scroll further than it reaches at the time, so a row
 * near the bottom would end up under the panel: once the page has stopped changing size it scrolls there again. After
 * that the page is left alone, so dragging the panel's handle or scrolling away isn't undone.
 * `rowTop` says where the row is when it's asked, or null for nothing to show.
 */
export function useRowInView(page: RefObject<ScrollViewInstance | null>, picked: string, opened: boolean, rowTop: () => number | null): { onLayout: () => void; onScrollBeginDrag: () => void } {
  const latest = useRef(rowTop);
  latest.current = rowTop;
  const until = useRef(0);
  const still = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    until.current = 0;
    if (still.current) clearTimeout(still.current);
    still.current = null;
  }, []);
  const show = useCallback(() => {
    const y = latest.current();
    if (y !== null) page.current?.scrollTo({ y: Math.max(0, y), animated: true });
    return y !== null;
  }, [page]);
  const start = useCallback(() => {
    cancel();
    if (show()) until.current = Date.now() + SETTLING_MS;
  }, [show, cancel]);
  useEffect(start, [picked, start]);
  useEffect(() => {
    if (opened) start();
  }, [opened, start]);
  useEffect(() => cancel, [cancel]);
  const onLayout = useCallback(() => {
    if (Date.now() > until.current) return;
    if (still.current) clearTimeout(still.current);
    still.current = setTimeout(() => {
      still.current = null;
      show();
    }, STILL_MS);
  }, [show]);
  return { onLayout, onScrollBeginDrag: cancel };
}
