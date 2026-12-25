import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ballLift, ballShown } from '../../core/wordsRow';
import type { Transport } from '../../state/useTransport';
import { radius, useColors } from '../theme';
import { BALL_LANE, type WordsLaneShape } from './WordsLane';

const LINE_W = 2;
const HEAD = 14;
const BALL = 14;
/** The ring around the ball, in the timeline's own color, so it stands clear of a section's bar as it rises over it. */
const RING = 2;
/** How far the ball rises at the top of a long bounce. */
const HOP = 15;

/** A recording's position comes in a few times a second. Between two of them the playhead goes on by the clock, this far at most. */
const LONGEST_GUESS = 0.3;

/**
 * Where the playhead is, moving smoothly: read from the engine on every frame while the song plays, and while
 * something records carried on by the clock from the last position it gave. `position` while nothing runs, or while a
 * finger holds the playhead.
 */
export function useSmoothPosition(transport: Transport, held: number | null): number {
  const { position, mode, playheadNow } = transport;
  const moving = held === null && mode !== 'stopped';
  const [now, setNow] = useState<number | null>(null);
  const latest = useRef({ playheadNow, position, at: 0 });
  latest.current.playheadNow = playheadNow;
  if (latest.current.position !== position) latest.current = { playheadNow, position, at: performance.now() };
  useEffect(() => {
    if (!moving) return;
    latest.current.at = performance.now();
    let frame = requestAnimationFrame(function step() {
      const l = latest.current;
      setNow(l.playheadNow() ?? (mode === 'recording' ? l.position + Math.min(LONGEST_GUESS, (performance.now() - l.at) / 1000) : l.position));
      frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      setNow(null);
    };
  }, [moving, mode]);
  return held ?? (moving ? now : null) ?? position;
}

/**
 * The playhead: a line down the timeline from a round head in the ruler, and the ball over the words, which lands on
 * each word as it's sung (`ballOf`, src/core/wordsRow.ts). The ball is only there over lines that were heard; elsewhere
 * the line goes on through the room kept for it. The line stops for the words, so it never crosses them. With Reduce
 * Motion on, the ball goes along without bouncing.
 *
 * In a component of its own, so a frame of it redraws this and not the timeline.
 */
export function Playhead({ transport, held, pps, rulerH, wordsTop, words }: { transport: Transport; /** Where a finger holds it, while it does. */ held: number | null; pps: number; rulerH: number; /** Where the words row starts. */ wordsTop: number; words: WordsLaneShape }) {
  const c = useColors();
  const still = useReducedMotion();
  const at = useSmoothPosition(transport, held);
  const x = at * pps;
  const line = { position: 'absolute', left: (HEAD - LINE_W) / 2, width: LINE_W, backgroundColor: c.playhead } as const;
  // Stopped, the ball rests wherever the playhead was put rather than hanging in the air between two words, and is there or not, never half faded.
  const stopped = held === null && transport.mode === 'stopped';
  const { parts, stops } = words.ball;
  const lift = still || stopped ? 0 : ballLift(stops, at);
  const shown = stopped ? Math.round(ballShown(parts, at)) : ballShown(parts, at);
  // At the very start the head and the ball sit just inside the timeline's edge, which would cut them in half.
  const inset = Math.max(0, HEAD / 2 - x);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: HEAD, zIndex: 2, transform: [{ translateX: x - HEAD / 2 }] }}>
      {words.height > 0 ? (
        <>
          <View style={{ ...line, top: rulerH - HEAD, height: wordsTop - rulerH + HEAD }} />
          {parts.length > 0 ? <View style={{ ...line, top: wordsTop, height: BALL_LANE, opacity: 1 - shown }} /> : null}
          <View style={{ ...line, top: wordsTop + words.height, bottom: 0 }} />
        </>
      ) : (
        <View style={{ ...line, top: rulerH - HEAD, bottom: 0 }} />
      )}
      <View style={{ position: 'absolute', left: inset, top: rulerH - HEAD - 2, width: HEAD, height: HEAD, borderRadius: radius.pill, backgroundColor: c.playhead }} />
      {shown === 0 ? null : (
        <View
          style={{
            position: 'absolute',
            left: inset + (HEAD - BALL) / 2 - RING,
            top: wordsTop + BALL_LANE - BALL - RING,
            width: BALL + 2 * RING,
            height: BALL + 2 * RING,
            borderRadius: radius.pill,
            borderWidth: RING,
            borderColor: c.surface,
            backgroundColor: c.accent,
            opacity: shown,
            transform: [{ translateY: -lift * HOP }],
          }}
        />
      )}
    </View>
  );
}
