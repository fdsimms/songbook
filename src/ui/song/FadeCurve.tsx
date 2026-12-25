import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { fadeCurve } from '../../core/fadeShape';
import { fadesOf } from '../../core/timeline';
import type { Clip, FadeShape } from '../../core/types';

const POINTS = 16;
/** Room for the line's own thickness above and below. */
const INSET = 2;

/** A fade's curve as a path `width` wide, from silent at the bottom to full at the top (or the other way, for a fade out), starting at `x`. */
function curvePath(shape: FadeShape | undefined, edge: 'in' | 'out', x: number, width: number, height: number): string {
  let d = '';
  for (let i = 0; i <= POINTS; i++) {
    const f = i / POINTS;
    const level = fadeCurve(shape, edge === 'in' ? f : 1 - f);
    d += `${i === 0 ? 'M' : 'L'}${(x + f * width).toFixed(1)} ${(height - INSET - level * (height - INSET * 2)).toFixed(1)}`;
  }
  return d;
}

/** A clip's fades drawn over its waveform: a thin line each, rising or falling as the fade does. `width` is the whole clip's. */
export function FadeLines({ clip, width, height, color }: { clip: Clip; width: number; height: number; color: string }) {
  const { fadeIn, fadeOut } = fadesOf(clip);
  if (fadeIn <= 0 && fadeOut <= 0) return null;
  const px = width / clip.length;
  const d = [
    fadeIn > 0 ? curvePath(clip.fadeInShape, 'in', 0, fadeIn * px, height) : '',
    fadeOut > 0 ? curvePath(clip.fadeOutShape, 'out', width - fadeOut * px, fadeOut * px, height) : '',
  ].join('');
  return (
    <Svg pointerEvents="none" width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
      <Path d={d} stroke={color} strokeWidth={1.5} strokeOpacity={0.7} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** One shape on its button in the clip's panel. */
export function FadePicture({ shape, edge, color }: { shape: FadeShape; edge: 'in' | 'out'; color: string }) {
  return (
    <Svg width={30} height={20}>
      <Path d={curvePath(shape, edge, INSET, 30 - INSET * 2, 20)} stroke={color} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    </Svg>
  );
}
