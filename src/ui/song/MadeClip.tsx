import React, { useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { clipMarks } from '../../core/clipMarks';
import type { Clip, Song, Track } from '../../core/types';

/** Room above the marks, clear of the clip's name, and below them, so the lowest isn't cut in half. */
const TOP = 9;
const BOTTOM = 4;

/** A Drums or Keys clip's beats or notes, drawn where a recording's clip has its waveform (src/core/clipMarks.ts). */
export function MadeClip({ song, track, clip, pps, height, color }: { song: Song; track: Track; clip: Pick<Clip, 'start' | 'length'>; pps: number; height: number; color: string }) {
  const { start, length } = clip;
  const marks = useMemo(() => clipMarks(song, track, { start, length }), [song, track, start, length]);
  const width = Math.max(1, length * pps);
  const y = (h: number) => (TOP + (1 - h) * (height - TOP - BOTTOM)).toFixed(1);
  // One line each: a round-ended one with no length is a dot.
  const d = marks.map((m) => `M${(m.at * pps + 3).toFixed(1)} ${y(m.height)} h${Math.max(0.01, m.length * pps - 5).toFixed(2)}`).join('');
  return (
    <Svg width={width} height={height} pointerEvents="none">
      <Path d={d} stroke={color} strokeWidth={4} strokeLinecap="round" fill="none" />
    </Svg>
  );
}
