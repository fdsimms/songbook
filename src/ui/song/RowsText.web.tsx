import React, { useLayoutEffect, useRef } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

/** The web preview's `RowsText`: a browser has no `onTextLayout`, so each letter is asked where it is. */
export function RowsText({ style, onRows, children }: { style: StyleProp<TextStyle>; onRows: (rows: { length: number; y: number }[]) => void; children: React.ReactNode }) {
  const ref = useRef<React.ComponentRef<typeof Text>>(null);
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const rows: { length: number; y: number }[] = [];
    const range = document.createRange();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let bottom = -Infinity;
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      for (let i = 0; i < (node.nodeValue ?? '').length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const box = range.getClientRects()[0];
        // A space hanging past the end of a row has no box of its own.
        if (box && box.top >= bottom - 1) {
          // A letter is shorter than its row, which it's in the middle of.
          const tall = parseFloat(getComputedStyle(node.parentElement!).lineHeight) || box.height;
          rows.push({ length: 0, y: Math.round(box.top + box.height / 2 - tall / 2 - top) });
          bottom = box.bottom;
        }
        if (rows.length > 0) rows[rows.length - 1].length++;
      }
    }
    onRows(rows);
  });
  return (
    <Text ref={ref} style={style}>
      {children}
    </Text>
  );
}
