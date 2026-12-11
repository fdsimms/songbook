import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/**
 * A recording's waveform: one bar every 3 points, the loudest moment in its slice, drawn centered.
 * Draws the part of the take from `offset` for `length` seconds. A flat line until the peaks are read.
 */
export function Waveform({
  peaks,
  bucket,
  offset,
  length,
  width,
  height,
  color,
}: {
  peaks: number[] | null;
  bucket: number;
  offset: number;
  length: number;
  width: number;
  height: number;
  color: string;
}) {
  const d = useMemo(() => {
    const mid = height / 2;
    if (!peaks || peaks.length === 0 || width <= 0 || length <= 0) return `M0 ${mid} H${Math.max(0, width)}`;
    const bars = Math.max(1, Math.floor(width / 3));
    let path = '';
    for (let i = 0; i < bars; i++) {
      const from = Math.floor((offset + (i * length) / bars) / bucket);
      const to = Math.max(from + 1, Math.floor((offset + ((i + 1) * length) / bars) / bucket));
      let v = 0;
      for (let j = from; j < to && j < peaks.length; j++) v = Math.max(v, peaks[j]);
      // A gentle curve, so quiet singing still shows.
      const h = Math.max(1, Math.sqrt(v) * (height - 2));
      const x = (i * width) / bars;
      path += `M${x.toFixed(1)} ${(mid - h / 2).toFixed(1)} v${h.toFixed(1)} h2 v${(-h).toFixed(1)} Z `;
    }
    return path;
  }, [peaks, bucket, offset, length, width, height]);
  if (width <= 0) return <View style={{ height }} />;
  return (
    <Svg width={width} height={height}>
      <Path d={d} fill={color} stroke={peaks ? undefined : color} strokeWidth={peaks ? 0 : 1} />
    </Svg>
  );
}
