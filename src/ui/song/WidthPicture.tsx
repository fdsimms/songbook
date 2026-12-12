import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { spreadOf } from '../../core/width';
import { size, useColors } from '../theme';

/**
 * The picture over a Width slider (src/core/width.ts), on a track's Stereo width and the whole mix's
 * (`StereoWidthEffect` in Effects.tsx).
 */

const W = 350;
const H = 54;
const EDGE = 16;

/** Left and right seen from above: a dot for each, as far apart as the width puts them, around the pan. */
export function WidthPicture({ width, pan }: { width: number; pan: number }) {
  const c = useColors();
  const s = spreadOf(width, pan);
  const x = (v: number) => EDGE + v * (W - 2 * EDGE);
  const left = x(s.left);
  const right = x(s.right);
  return (
    <View style={{ height: H }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Path d={`M10 50 Q${W / 2} -10 ${W - 10} 50`} fill="none" stroke={c.border} strokeWidth={2} />
        <Rect x={left} y={22} width={Math.max(4, right - left)} height={12} rx={6} fill={c.accent} opacity={0.25} />
        <Circle cx={left} cy={28} r={6} fill={c.accent} />
        <Circle cx={right} cy={28} r={6} fill={c.accent} />
      </Svg>
      <Text style={{ position: 'absolute', left: 2, bottom: 4, color: c.inkFaint, fontSize: size.tiny }}>L</Text>
      <Text style={{ position: 'absolute', right: 2, bottom: 4, color: c.inkFaint, fontSize: size.tiny }}>R</Text>
    </View>
  );
}
