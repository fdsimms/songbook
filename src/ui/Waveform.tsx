import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { tooLoud } from '../core/levels';
import { fadeGain } from '../core/loop';

/** How far apart the bars are, and how wide each is. */
const BAR_GAP = 5;
const BAR_W = 3;

/**
 * A recording's waveform: a row of rounded bars, as on the app's icon, each the loudest moment in its slice, drawn centered.
 * Draws the part of the take from `offset` for `length` seconds, quieter over a clip's fades as it will
 * sound (`fadeGain`). A flat line until the peaks are read. `marks` (seconds into the take, src/core/marks.ts)
 * are drawn as lines across it, and `playhead` as a stronger one. With `clipColor`, a bar covering a
 * moment the recording was too loud (src/core/levels.ts `tooLoud`, judged on the recording, not the fades
 * or `gain`) is drawn in that color.
 */
export function Waveform({
  peaks,
  bucket,
  offset,
  length,
  width,
  height,
  color,
  fadeIn = 0,
  fadeOut = 0,
  gain = 1,
  marks,
  markColor,
  playhead,
  playheadColor,
  clipColor,
}: {
  peaks: number[] | null;
  bucket: number;
  offset: number;
  length: number;
  width: number;
  height: number;
  color: string;
  fadeIn?: number;
  fadeOut?: number;
  /** The clip's own volume as a gain (src/core/timeline.ts `clipGain`): the bars grow or shrink with it, up to the full height. */
  gain?: number;
  marks?: readonly number[];
  markColor?: string;
  playhead?: number | null;
  /** The playhead's own color, drawn solid. Without it the playhead is `markColor` (or `color`) at 60%, which on a quiet waveform reads as part of it. */
  playheadColor?: string;
  clipColor?: string;
}) {
  const { d, hot } = useMemo(() => {
    const mid = height / 2;
    if (!peaks || peaks.length === 0 || width <= 0 || length <= 0) return { d: `M0 ${mid} H${Math.max(0, width)}`, hot: '' };
    const bars = Math.max(1, Math.floor(width / BAR_GAP));
    let path = '';
    let hotPath = '';
    for (let i = 0; i < bars; i++) {
      const from = Math.floor((offset + (i * length) / bars) / bucket);
      const to = Math.max(from + 1, Math.floor((offset + ((i + 1) * length) / bars) / bucket));
      let v = 0;
      for (let j = from; j < to && j < peaks.length; j++) v = Math.max(v, peaks[j]);
      const loud = clipColor != null && tooLoud(v);
      if (fadeIn > 0 || fadeOut > 0) v *= fadeGain({ offset, length, fadeIn, fadeOut }, offset + ((i + 0.5) * length) / bars);
      v = Math.min(1, v * gain);
      // A gentle curve, so quiet singing still shows. The round ends add the bar's width, so silence is a dot.
      const h = Math.max(0.1, Math.sqrt(v) * (height - 2) - BAR_W);
      const x = ((i + 0.5) * width) / bars;
      const bar = `M${x.toFixed(1)} ${(mid - h / 2).toFixed(1)} v${h.toFixed(1)} `;
      if (loud) hotPath += bar;
      else path += bar;
    }
    return { d: path, hot: hotPath };
  }, [peaks, bucket, offset, length, width, height, fadeIn, fadeOut, gain, clipColor]);
  if (width <= 0) return <View style={{ height }} />;
  const x = (t: number) => ((t - offset) / length) * width;
  const inside = (t: number) => length > 0 && t >= offset && t <= offset + length;
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={color} strokeWidth={peaks ? BAR_W : 1} strokeLinecap="round" fill="none" />
      {hot ? <Path d={hot} stroke={clipColor} strokeWidth={BAR_W} strokeLinecap="round" fill="none" /> : null}
      {(marks ?? []).filter(inside).map((t, i) => (
        <Rect key={i} x={Math.min(width - 2, Math.max(0, x(t) - 1))} y={0} width={2} height={height} fill={markColor ?? color} />
      ))}
      {playhead != null && inside(playhead) ? <Rect x={Math.min(width - 2, Math.max(0, x(playhead) - 1))} y={0} width={2} height={height} fill={playheadColor ?? markColor ?? color} opacity={playheadColor ? 1 : 0.6} /> : null}
    </Svg>
  );
}
