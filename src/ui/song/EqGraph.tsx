import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { crossedDetent } from '../../core/detents';
import { EQ_HIGHEST, EQ_LOWEST, EQ_RANGE, eqResponse, sliderToPitch, pitchToSlider } from '../../core/eq';
import { SPECTRUM_FREQS, type Ringing, type Spectrum } from '../../core/spectrum';
import type { Eq, EqBand } from '../../core/types';
import { tap } from '../kit';
import { radius, size, useColors } from '../theme';
import { useScrollHold } from './ScrollHold';

/**
 * The EQ's graph (EqPanel.tsx): the spectrum filled in behind, the EQ's curve over it, a dot for each
 * band to drag (left and right for its pitch, up and down for its boost or cut), and a dashed line at a
 * pitch that rings out. Pitch runs on a log scale from 20 Hz to 20 kHz.
 */

const H = 190;
/** How much of the spectrum shows below its loudest point, in dB. */
const SPECTRUM_SPAN = 60;
const GRID = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
/** How close to a dot a touch has to start to pick it up. */
const REACH = 28;

const pad = 14;
const yOfDb = (db: number) => H / 2 - (db / EQ_RANGE) * (H / 2 - pad);
const dbOfY = (y: number) => ((H / 2 - y) / (H / 2 - pad)) * EQ_RANGE;
/** Where a band's dot sits: a bell at its boost or cut, a shelf halfway, where its curve crosses its pitch. */
const dotDb = (b: EqBand) => (b.kind === 'bell' ? b.db : b.db / 2);

export function EqGraph({
  eq,
  spectrum,
  ringing,
  selected,
  onSelect,
  onDrag,
  onDragEnd,
}: {
  eq: Eq;
  spectrum: Spectrum | null;
  ringing: Ringing | null;
  selected: number;
  onSelect: (index: number) => void;
  /** While a dot moves: the band's new pitch and boost or cut. */
  onDrag: (index: number, changes: Pick<EqBand, 'at' | 'db'>) => void;
  onDragEnd: () => void;
}) {
  const c = useColors();
  const [w, setW] = useState(0);
  const x = (hz: number) => pitchToSlider(hz) * w;
  const latest = useRef({ eq, w, onSelect, onDrag, onDragEnd });
  latest.current = { eq, w, onSelect, onDrag, onDragEnd };
  const grabbed = useRef<{ index: number; x: number; y: number } | null>(null);

  const holdPage = useScrollHold('down');
  const responder = useMemo(
    () =>
      PanResponder.create({
        // Only a touch that starts on a dot is the graph's; anything else scrolls the page.
        onStartShouldSetPanResponder: (e) => {
          const { eq: q, w: width } = latest.current;
          const { locationX: tx, locationY: ty } = e.nativeEvent;
          let best: { index: number; x: number; y: number; d: number } | null = null;
          q.bands.forEach((b, index) => {
            const bx = pitchToSlider(b.at) * width;
            const by = yOfDb(dotDb(b));
            const d = Math.hypot(bx - tx, by - ty);
            if (d <= REACH && (!best || d < best.d)) best = { index, x: bx, y: by, d };
          });
          grabbed.current = best;
          return !!best;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          // A dot goes up and down, which is the way the panel scrolls: the page waits while one is held.
          holdPage(true);
          if (grabbed.current) latest.current.onSelect(grabbed.current.index);
        },
        onPanResponderMove: (_e, g) => {
          const held = grabbed.current;
          const { eq: q, w: width } = latest.current;
          if (!held || width <= 0) return;
          const band = q.bands[held.index];
          if (!band) return;
          const at = Math.min(EQ_HIGHEST, Math.max(EQ_LOWEST, sliderToPitch((held.x + g.dx) / width)));
          const raw = dbOfY(held.y + g.dy) * (band.kind === 'bell' ? 1 : 2);
          const db = Math.min(EQ_RANGE, Math.max(-EQ_RANGE, Math.round(raw)));
          if (crossedDetent(band.db, db, [0])) tap();
          latest.current.onDrag(held.index, { at, db });
        },
        onPanResponderRelease: () => {
          holdPage(false);
          grabbed.current = null;
          latest.current.onDragEnd();
        },
        onPanResponderTerminate: () => {
          holdPage(false);
          grabbed.current = null;
          latest.current.onDragEnd();
        },
      }),
    [],
  );

  let fill = '';
  if (spectrum && w > 0) {
    const shown = spectrum.filter((v): v is number => v !== null);
    const top = shown.length ? Math.max(...shown) : 0;
    const yOf = (v: number) => 8 + Math.min(1, Math.max(0, (top - v) / SPECTRUM_SPAN)) * (H - 8);
    const points = SPECTRUM_FREQS.map((f, i) => (spectrum[i] === null || f > EQ_HIGHEST ? null : `${x(f).toFixed(1)} ${yOf(spectrum[i]!).toFixed(1)}`)).filter(Boolean);
    if (points.length > 1) fill = `M0 ${H} L${points.join(' L')} L${points[points.length - 1]!.split(' ')[0]} ${H} Z`;
  }
  let curve = '';
  if (w > 0) {
    const steps = 140;
    for (let i = 0; i <= steps; i++) {
      const hz = EQ_LOWEST * Math.pow(EQ_HIGHEST / EQ_LOWEST, i / steps);
      const y = Math.min(H, Math.max(0, yOfDb(eqResponse(eq, hz))));
      curve += `${i ? 'L' : 'M'}${((i / steps) * w).toFixed(1)} ${y.toFixed(1)}`;
    }
  }

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ height: H, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, overflow: 'hidden' }}
      accessibilityLabel="EQ graph"
      {...responder.panHandlers}
    >
      {w > 0 ? (
        <>
          <Svg width={w} height={H} pointerEvents="none">
            {GRID.map((g) => (
              <Line key={g} x1={x(g)} x2={x(g)} y1={0} y2={H} stroke={c.border} strokeWidth={1} />
            ))}
            <Line x1={0} x2={w} y1={H / 2} y2={H / 2} stroke={c.border} strokeWidth={1} />
            {fill ? <Path d={fill} fill={c.inkFaint} opacity={0.25} /> : null}
            {ringing ? <Line x1={x(ringing.at)} x2={x(ringing.at)} y1={8} y2={H - 18} stroke={c.accent} strokeWidth={1} strokeDasharray="3 3" /> : null}
            <Path d={curve} fill="none" stroke={c.accent} strokeWidth={2.2} />
            {eq.bands.map((b, i) => (
              <Circle
                key={i}
                cx={x(b.at)}
                cy={yOfDb(dotDb(b))}
                r={i === selected ? 9 : 7}
                fill={i === selected && b.on ? c.accent : c.bg}
                stroke={c.accent}
                strokeWidth={2}
                // An off band stays where it is, to drag or to turn back on, but is dimmed and dashed: it isn't in the curve.
                strokeDasharray={b.on ? undefined : '3 3'}
                opacity={b.on ? 1 : 0.45}
              />
            ))}
          </Svg>
          {GRID.map((g) => (
            <Text key={g} pointerEvents="none" style={{ position: 'absolute', left: x(g) + 3, bottom: 3, color: c.inkFaint, fontSize: size.tiny - 2 }}>
              {g >= 1000 ? `${g / 1000}k` : g}
            </Text>
          ))}
        </>
      ) : null}
    </View>
  );
}
