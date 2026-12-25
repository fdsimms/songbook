import React from 'react';
import { Text, View } from 'react-native';
import { useTextScale } from '../AppFont';
import { radius, size, space, tabular, useColors, weight } from '../theme';

/** What a badge says: a second line goes under the first when there is one. */
export interface ClipBadgeText {
  side: 'start' | 'end';
  /** From that side of the clip, in points. */
  inset: number;
  lines: readonly string[];
}

const WIDTH = 116;

/**
 * What a clip being dragged says about where it is ("Bar 3, beat 1"), in a corner of it. It has room for its words
 * even on a clip narrower than they are, and moves over to stay in the part of the timeline that's on screen.
 */
export function ClipBadge({ side, inset, lines, clip, view }: ClipBadgeText & { /** The clip, in points from the timeline's start. */ clip: { left: number; width: number }; /** What's on screen of the timeline: how far it's scrolled, and how wide it is. */ view: { x: number; viewW: number } }) {
  const c = useColors();
  const width = WIDTH * useTextScale();
  const wanted = clip.left + (side === 'start' ? inset : clip.width - inset - width);
  const first = view.x + space.xxs;
  const last = view.x + view.viewW - space.xxs - width;
  const left = Math.max(first, Math.min(last, wanted)) - clip.left;
  return (
    <View style={{ position: 'absolute', top: 2, width, left, alignItems: side === 'start' ? 'flex-start' : 'flex-end' }}>
      <View style={{ paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: lines.length > 1 ? radius.sm : radius.pill, backgroundColor: c.accent }}>
        {lines.map((line, i) => (
          <Text key={i} numberOfLines={i === 0 ? 1 : 2} style={{ color: c.onAccent, fontSize: size.tiny, fontWeight: weight.semibold, textAlign: 'center', ...tabular }}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}
