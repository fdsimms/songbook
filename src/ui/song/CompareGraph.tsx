import React, { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { EQ_HIGHEST, pitchToSlider } from '../../core/eq';
import { SPECTRUM_FREQS, type Spectrum } from '../../core/spectrum';
import { radius, size, space, useColors } from '../theme';

/**
 * Two spectra on one graph for the Compare panel (ComparePanel.tsx): the mix filled in the song's
 * color, the reference as a dashed blue line, lined up beforehand (src/core/reference.ts `linedUp`)
 * so what shows is the balance between pitches. The same pitch scale and grid as the EQ's graph.
 */

const H = 150;
/** How much shows below the loudest point, in dB. */
const SPAN = 60;
const GRID = [50, 100, 200, 500, 1000, 2000, 5000, 10000];

export function CompareGraph({ mix, reference, referenceName }: { mix: Spectrum | null; reference: Spectrum | null; referenceName: string }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const x = (hz: number) => pitchToSlider(hz) * w;
  const values = [...(mix ?? []), ...(reference ?? [])].filter((v): v is number => v !== null);
  const top = values.length ? Math.max(...values) : 0;
  const yOf = (v: number) => 8 + Math.min(1, Math.max(0, (top - v) / SPAN)) * (H - 8);
  const pointsOf = (s: Spectrum) =>
    SPECTRUM_FREQS.map((f, i) => (s[i] === null || s[i] === undefined || f > EQ_HIGHEST ? null : `${x(f).toFixed(1)} ${yOf(s[i]!).toFixed(1)}`)).filter((p): p is string => !!p);
  const mixPoints = mix && w > 0 ? pointsOf(mix) : [];
  const refPoints = reference && w > 0 ? pointsOf(reference) : [];

  return (
    <View style={{ gap: space.xs }}>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessibilityLabel={`How loud each pitch is, in your mix and in ${referenceName}`}
        style={{ height: H, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, overflow: 'hidden' }}
      >
        {w > 0 ? (
          <>
            <Svg width={w} height={H} pointerEvents="none">
              {GRID.map((g) => (
                <Line key={g} x1={x(g)} x2={x(g)} y1={0} y2={H} stroke={c.border} strokeWidth={1} />
              ))}
              {mixPoints.length > 1 ? (
                <>
                  <Path d={`M${mixPoints[0].split(' ')[0]} ${H} L${mixPoints.join(' L')} L${mixPoints[mixPoints.length - 1].split(' ')[0]} ${H} Z`} fill={c.accent} opacity={0.18} />
                  <Path d={`M${mixPoints.join(' L')}`} fill="none" stroke={c.accent} strokeWidth={2} />
                </>
              ) : null}
              {refPoints.length > 1 ? <Path d={`M${refPoints.join(' L')}`} fill="none" stroke={c.reference} strokeWidth={2} strokeDasharray="5 3" /> : null}
            </Svg>
            {GRID.map((g) => (
              <Text key={g} pointerEvents="none" style={{ position: 'absolute', left: x(g) + 3, bottom: 3, color: c.inkFaint, fontSize: size.micro }}>
                {g >= 1000 ? `${g / 1000}k` : g}
              </Text>
            ))}
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Key color={c.accent} label="Your mix" />
        <Key color={c.reference} label={referenceName} />
      </View>
    </View>
  );
}

function Key({ color, label }: { color: string; label: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm, flexShrink: 1 }}>
      <View style={{ width: 14, height: 4, borderRadius: radius.pill, backgroundColor: color }} />
      <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny, flexShrink: 1 }}>
        {label}
      </Text>
    </View>
  );
}
