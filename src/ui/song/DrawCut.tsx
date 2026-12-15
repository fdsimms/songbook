import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View, type HostInstance } from 'react-native';
import Svg, { Line, Polyline } from 'react-native-svg';
import { drawnCut, type StrokePoint } from '../../core/drawCut';
import { barBeatLabel } from '../../core/timeline';
import type { Clip } from '../../core/types';
import { tap } from '../kit';
import { radius, size, space, tabular, useColors, weight } from '../theme';
import { useScrollHold } from './ScrollHold';

/**
 * An open clip cut by drawing a line down (or up) through it (src/core/drawCut.ts decides what a stroke
 * means). Wraps the clip's body: the clip's own responder above it takes a sideways drag to move the clip,
 * so only a stroke that goes more up or down than across gets here. While it's drawn, a faint trail
 * follows the finger and the cut line shows where letting go will cut, with its bar and beat: dashed
 * until the stroke has gone far enough through, gray where there's no room to cut.
 */
export function CutSurface({
  clip,
  pps,
  snapBpm,
  bpm,
  beatsPerBar,
  enabled,
  onCut,
  onLetGo,
  children,
}: {
  clip: Clip;
  pps: number;
  /** The song's tempo while snapping is on, so the cut lands on the grid; null otherwise. */
  snapBpm: number | null;
  /** The song's tempo, for the bar and beat in the label. */
  bpm: number | null;
  beatsPerBar: number;
  /** Only an open clip that isn't locked (playing or recording) can be cut. */
  enabled: boolean;
  onCut: (at: number) => void;
  /** Every stroke let go of, cut or not, so the tap under it isn't read as a tap on the timeline. */
  onLetGo: () => void;
  children: React.ReactNode;
}) {
  const box = useRef<HostInstance>(null);
  // Where the clip is on the screen and how tall, measured as a stroke starts. The points arrive in screen
  // terms and are kept that way, so they're right whenever the measurement comes back.
  const frame = useRef({ x: 0, y: 0, height: 0 });
  const measure = () => box.current?.measure((_x, _y, _w, height, pageX, pageY) => (frame.current = { x: pageX, y: pageY, height }));
  // The stroke so far, in a ref so the release reads every point; `redraw` shows each one as it comes.
  const stroke = useRef<StrokePoint[] | null>(null);
  const [, redraw] = useState(0);
  // The page scrolls up and down, and iOS hands it a vertical drag before this responder can ask for one.
  const holdPage = useScrollHold('down');
  const latest = useRef({ enabled, clip, pps, snapBpm, beatsPerBar, onCut, onLetGo });
  latest.current = { enabled, clip, pps, snapBpm, beatsPerBar, onCut, onLetGo };
  const onClip = (points: readonly StrokePoint[]): StrokePoint[] => points.map((p) => ({ x: p.x - frame.current.x, y: p.y - frame.current.y }));
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_e, g) => latest.current.enabled && Math.abs(g.dy) > 3 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_e, g) => {
          measure();
          stroke.current = [{ x: g.x0, y: g.y0 }, { x: g.moveX, y: g.moveY }];
          redraw((n) => n + 1);
        },
        onPanResponderMove: (_e, g) => {
          stroke.current?.push({ x: g.moveX, y: g.moveY });
          redraw((n) => n + 1);
        },
        onPanResponderRelease: (_e, g) => {
          const l = latest.current;
          const all = stroke.current ? onClip([...stroke.current, { x: g.moveX, y: g.moveY }]) : null;
          stroke.current = null;
          redraw((n) => n + 1);
          l.onLetGo();
          const cut = all && drawnCut(all, l.clip, frame.current.height, l.pps, l.snapBpm, l.beatsPerBar);
          if (cut?.through && cut.fits) l.onCut(cut.at);
        },
        onPanResponderTerminate: () => {
          stroke.current = null;
          redraw((n) => n + 1);
        },
      }),
    [],
  );
  const points = stroke.current && onClip(stroke.current);
  const cut = points ? drawnCut(points, clip, frame.current.height, pps, snapBpm, beatsPerBar) : null;
  return (
    <View
      ref={box}
      {...responder.panHandlers}
      onTouchStart={() => {
        if (!enabled) return;
        holdPage(true);
        measure();
      }}
      onTouchEnd={(e) => e.nativeEvent.touches.length === 0 && holdPage(false)}
      onTouchCancel={() => holdPage(false)}
      style={{ flex: 1 }}
    >
      {children}
      {points && cut ? <CutLine points={points} at={cut.at} snapping={!!snapBpm} ready={cut.through && cut.fits} fits={cut.fits} clip={clip} pps={pps} height={frame.current.height} bpm={bpm} beatsPerBar={beatsPerBar} /> : null}
    </View>
  );
}

/** The finger's trail, the line the clip will be cut at and its bar and beat, drawn over the clip. */
function CutLine({ points, at, snapping, ready, fits, clip, pps, height, bpm, beatsPerBar }: { points: StrokePoint[]; at: number; snapping: boolean; ready: boolean; fits: boolean; clip: Clip; pps: number; height: number; bpm: number | null; beatsPerBar: number }) {
  const c = useColors();
  const x = (at - clip.start) * pps;
  const width = clip.length * pps;
  // A tick as the line appears and each time it moves on to another grid line (not while it follows the finger freely).
  useEffect(() => {
    if (fits && snapping) tap();
  }, [at, fits, snapping]);
  const ys = points.map((p) => p.y);
  const top = Math.min(0, ...ys) - 6;
  const left = Math.min(0, ...points.map((p) => p.x)) - 6;
  const svgW = Math.max(width, ...points.map((p) => p.x)) - left + 12;
  const svgH = Math.max(height, ...ys) - top + 12;
  const line = fits ? c.ink : c.inkFaint;
  // Half the pill's likely width, so it stays over the clip near either end.
  const pillAt = Math.min(Math.max(x, Math.min(56, width / 2)), Math.max(width - 56, width / 2));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
      <Svg width={svgW} height={svgH} style={{ position: 'absolute', left, top }}>
        <Polyline points={points.map((p) => `${p.x - left},${p.y - top}`).join(' ')} stroke={c.inkFaint} strokeOpacity={0.45} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Line x1={x - left} y1={-top} x2={x - left} y2={height - top} stroke={line} strokeWidth={2} strokeDasharray={ready || !fits ? undefined : '5 4'} />
      </Svg>
      {/* Centered on the line by a wide box around it, since the pill's own width isn't known until it's drawn. */}
      <View style={{ position: 'absolute', top: 2, left: pillAt - 100, width: 200, alignItems: 'center' }}>
        <View style={{ paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: fits ? c.accent : c.fill }}>
          <Text numberOfLines={1} style={{ color: fits ? c.onAccent : c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold, ...tabular }}>
            {fits ? barBeatLabel(at, bpm, beatsPerBar) : 'Too close to the edge'}
          </Text>
        </View>
      </View>
    </View>
  );
}
