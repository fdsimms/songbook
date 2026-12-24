import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { crossedDetent } from '../../core/detents';
import { eqCurve, spectrumBars } from '../../core/effectPictures';
import { mayTick } from '../../core/faderTouch';
import { EQ_HIGHEST, EQ_LOWEST, EQ_RANGE, sliderToPitch, pitchToSlider, startingPitch } from '../../core/eq';
import type { Ringing, Spectrum } from '../../core/spectrum';
import type { Eq, EqBand } from '../../core/types';
import { tap } from '../kit';
import { radius, size, stroke, tabular, weight } from '../theme';
import { useCardInk } from './EffectCardParts';
import { useScrollHold } from './ScrollHold';

/**
 * The EQ's graph on its card (EqCard.tsx): how loud each pitch is as bars behind, the EQ's curve over them, a
 * numbered dot for each band to drag (left and right for its pitch, up and down for its boost or cut), and a dashed
 * line at a pitch that rings out. Pitch runs on a log scale from 20 Hz to 20 kHz. Without `dots` it's only a
 * picture, on a shut card.
 */

const GRID = [100, 1000, 10000];
/** How close to a dot a touch has to start to pick it up. */
const REACH = 28;

/** Where the curve leaves off above and below (`eqCurve`). */
const PAD = 8;
/** Where a band's dot sits: a bell at its boost or cut, a shelf halfway, where its curve crosses its pitch. */
const dotDb = (b: EqBand) => (b.kind === 'bell' ? b.db : b.db / 2);

export interface EqDots {
  ringing: Ringing | null;
  selected: number;
  onSelect: (index: number) => void;
  /** While a dot moves: the band's new pitch and boost or cut. */
  onDrag: (index: number, changes: Pick<EqBand, 'at' | 'db'>) => void;
  onDragEnd: () => void;
}

export function EqGraph({ eq, spectrum, height, dots }: { eq: Eq; spectrum: Spectrum | null; /** Left out in the drawer, where it's as tall as the card leaves. */ height?: number; dots?: EqDots }) {
  const card = useCardInk();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const { w } = box;
  const h = height ?? box.h;
  const x = (hz: number) => pitchToSlider(hz) * w;
  const latest = useRef({ eq, w, h, dots });
  latest.current = { eq, w, h, dots };
  const grabbed = useRef<{ index: number; x: number; y: number } | null>(null);
  const lastTick = useRef(0);

  const holdPage = useScrollHold('down');
  const holdRow = useScrollHold('across');
  const responder = useMemo(() => {
    const yOf = (db: number) => latest.current.h / 2 - (db / EQ_RANGE) * (latest.current.h / 2 - PAD);
    const dbOf = (y: number) => ((latest.current.h / 2 - y) / (latest.current.h / 2 - PAD)) * EQ_RANGE;
    const end = () => {
      holdPage(false);
      holdRow(false);
      grabbed.current = null;
      latest.current.dots?.onDragEnd();
    };
    return PanResponder.create({
      // Only a touch that starts on a dot is the graph's; anything else scrolls the page.
      onStartShouldSetPanResponder: (e) => {
        const { eq: q, w: width, dots: on } = latest.current;
        if (!on) return false;
        const { locationX: tx, locationY: ty } = e.nativeEvent;
        let best: { index: number; x: number; y: number; d: number } | null = null;
        q.bands.forEach((b, index) => {
          const bx = pitchToSlider(b.at) * width;
          const by = yOf(dotDb(b));
          const d = Math.hypot(bx - tx, by - ty);
          if (d <= REACH && (!best || d < best.d)) best = { index, x: bx, y: by, d };
        });
        grabbed.current = best;
        return !!best;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        // A dot goes both ways the page and the row of cards scroll: they wait while one is held.
        holdPage(true);
        holdRow(true);
        if (grabbed.current) latest.current.dots?.onSelect(grabbed.current.index);
      },
      onPanResponderMove: (_e, g) => {
        const held = grabbed.current;
        const { eq: q, w: width, dots: on } = latest.current;
        if (!held || width <= 0) return;
        const band = q.bands[held.index];
        if (!band) return;
        const at = Math.min(EQ_HIGHEST, Math.max(EQ_LOWEST, sliderToPitch((held.x + g.dx) / width)));
        const raw = dbOf(held.y + g.dy) * (band.kind === 'bell' ? 1 : 2);
        const db = Math.min(EQ_RANGE, Math.max(-EQ_RANGE, Math.round(raw)));
        // As its boost passes 0 dB, and as its pitch passes where a band of its kind starts out.
        const home = startingPitch(band.kind);
        const now = Date.now();
        if ((crossedDetent(band.db, db, [0]) || crossedDetent(band.at, at, [home])) && mayTick(lastTick.current, now)) {
          lastTick.current = now;
          tap();
        }
        on?.onDrag(held.index, { at, db });
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);

  const curve = eqCurve(eq, w, h, 140);
  const bars = spectrumBars(spectrum, w, h);
  // Room around a small graph's dots is short, so they're a little smaller there.
  const side = h < 120 ? 24 : 28;
  return (
    <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: Math.floor(e.nativeEvent.layout.height) })} style={height === undefined ? { flex: 1, minHeight: 40, overflow: 'hidden' } : { height }} accessibilityLabel={dots ? 'EQ graph' : undefined} {...responder.panHandlers}>
      {w > 0 ? (
        <>
          <Svg width={w} height={h} pointerEvents="none">
            {dots ? GRID.map((g) => <Line key={g} x1={x(g)} x2={x(g)} y1={0} y2={h} stroke={card.mark} strokeOpacity={0.15} strokeWidth={1} />) : null}
            <Line x1={0} x2={w} y1={h / 2} y2={h / 2} stroke={card.mark} strokeOpacity={0.3} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />
            {bars ? <Path d={bars} fill="none" stroke={card.mark} strokeOpacity={0.3} strokeWidth={5} strokeLinecap="round" /> : null}
            {curve ? <Path d={`${curve}L${w - 2} ${h}L2 ${h}Z`} fill={card.mark} fillOpacity={0.14} /> : null}
            {dots?.ringing ? <Line x1={x(dots.ringing.at)} x2={x(dots.ringing.at)} y1={4} y2={h - 4} stroke={card.mark} strokeWidth={2} strokeDasharray="3 4" /> : null}
            <Path d={curve} fill="none" stroke={card.mark} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          {dots
            ? eq.bands.map((b, i) => {
                const picked = i === dots.selected;
                return (
                  <View
                    key={i}
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: Math.min(w - side, Math.max(0, x(b.at) - side / 2)),
                      top: Math.min(h - side, Math.max(0, h / 2 - (dotDb(b) / EQ_RANGE) * (h / 2 - PAD) - side / 2)),
                      width: side,
                      height: side,
                      borderRadius: radius.pill,
                      backgroundColor: picked ? card.mark : card.cap,
                      borderWidth: stroke.ring,
                      borderColor: card.mark,
                      // An off band stays where it is, to drag or to turn back on: it isn't in the curve.
                      borderStyle: b.on ? 'solid' : 'dashed',
                      opacity: b.on ? 1 : 0.55,
                      alignItems: 'center',
                      justifyContent: 'center',
                      zIndex: picked ? 1 : 0,
                    }}
                  >
                    <Text style={{ color: picked ? card.onMark : card.capInk, fontSize: size.micro, fontWeight: weight.bold, ...tabular }}>{i + 1}</Text>
                  </View>
                );
              })
            : null}
          {dots && h >= 120
            ? GRID.map((g) => (
                <Text key={g} pointerEvents="none" style={{ position: 'absolute', left: x(g) + 4, bottom: 0, color: card.ink, fontSize: size.micro }}>
                  {g >= 1000 ? `${g / 1000} kHz` : `${g} Hz`}
                </Text>
              ))
            : null}
        </>
      ) : null}
    </View>
  );
}
