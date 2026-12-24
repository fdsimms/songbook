import React, { useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import { formatTime } from '../core/timeline';
import { useScrollHold } from './song/ScrollHold';
import { Waveform } from './Waveform';

/** How far a finger moves, in points, before a touch counts as a drag and not a tap (the same as kit's `Slider`). */
const SLIDE_SLOP = 4;
/** The playhead's line, and the knob on top of it that shows there is something to grab. */
const LINE = 3;
const KNOB = 14;

/**
 * A waveform whose playhead can be dragged, or a tap on the waveform moves it there. The playhead is a
 * solid line in `color` with a knob above it. `at` is null while nothing is playing or paused: no playhead
 * is drawn, and a touch passes through to whatever is under the waveform (the card around it opens the song).
 *
 * The song is only moved when the finger is let go, so dragging doesn't restart playback at every point it
 * passes; the knob follows the finger meanwhile and stays at the spot until the move has landed (`onSeek`).
 */
export function WaveformScrub({
  peaks,
  bucket,
  length,
  width,
  height,
  waveColor,
  color,
  at,
  onSeek,
  label,
}: {
  peaks: readonly number[] | null;
  bucket: number;
  /** Seconds the recording or the mix runs. */
  length: number;
  width: number;
  height: number;
  waveColor: string;
  /** The playhead and its knob. */
  color: string;
  at: number | null;
  /** Moves playback to this many seconds in. The knob waits at the spot until the returned promise settles. */
  onSeek: (to: number) => Promise<void> | void;
  /** What VoiceOver calls this, e.g. "Position in Golden amber river". */
  label: string;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  // Where it was let go, until the seek has landed: without it the knob falls back to where the song still is, then jumps forward.
  const [landing, setLanding] = useState<number | null>(null);
  const drops = useRef(0);
  const startAt = useRef(0);
  const sliding = useRef(false);
  const latest = useRef({ width, length, at, onSeek });
  latest.current = { width, length, at, onSeek };
  const holdDown = useScrollHold('down');
  const clamp = (t: number) => Math.min(latest.current.length, Math.max(0, t));
  const timeAt = (x: number) => clamp((x / Math.max(1, latest.current.width)) * latest.current.length);
  const responder = useRef(
    PanResponder.create({
      // Only while there's a playhead: otherwise a touch here is the card's.
      onStartShouldSetPanResponder: () => latest.current.at !== null && latest.current.length > 0,
      onMoveShouldSetPanResponder: () => latest.current.at !== null && latest.current.length > 0,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startAt.current = timeAt(e.nativeEvent.locationX);
        sliding.current = false;
      },
      onPanResponderMove: (_e, g) => {
        if (!sliding.current) {
          if (Math.abs(g.dx) < SLIDE_SLOP || Math.abs(g.dx) < Math.abs(g.dy)) return;
          sliding.current = true;
          holdDown(true);
        }
        setDragging(clamp(startAt.current + (g.dx / Math.max(1, latest.current.width)) * latest.current.length));
      },
      onPanResponderRelease: (_e, g) => {
        const tapped = Math.abs(g.dx) < SLIDE_SLOP && Math.abs(g.dy) < SLIDE_SLOP;
        // A finger that went up or down the screen without sliding changes nothing.
        if (!sliding.current && !tapped) {
          setDragging(null);
          return;
        }
        const to = clamp(startAt.current + (sliding.current ? (g.dx / Math.max(1, latest.current.width)) * latest.current.length : 0));
        sliding.current = false;
        holdDown(false);
        const mine = ++drops.current;
        setDragging(null);
        setLanding(to);
        void Promise.resolve(latest.current.onSeek(to)).finally(() => {
          if (drops.current === mine) setLanding(null);
        });
      },
      onPanResponderTerminate: () => {
        // A scroll took the touch: the playhead goes back to where it was.
        sliding.current = false;
        holdDown(false);
        setDragging(null);
      },
    }),
  ).current;
  const shown = at === null ? null : dragging ?? landing ?? at;
  const x = shown === null || length <= 0 ? null : Math.min(width, Math.max(0, (shown / length) * width));
  return (
    <View
      accessible={at !== null}
      accessibilityRole={at === null ? undefined : 'adjustable'}
      accessibilityLabel={at === null ? undefined : `${label}, ${formatTime(shown ?? 0)} of ${formatTime(length)}`}
      accessibilityActions={at === null ? undefined : [{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (at === null) return;
        const step = Math.max(1, length / 10);
        void onSeek(clamp(at + (e.nativeEvent.actionName === 'increment' ? step : -step)));
      }}
      style={{ height, width: '100%' }}
      // A little above and below, so the knob is easy to land on.
      hitSlop={{ top: 8, bottom: 8 }}
      {...responder.panHandlers}
    >
      {/* The touch is the outer view's, so its x is along the waveform whichever bar is under the finger. */}
      <View pointerEvents="none">
        <Waveform peaks={peaks} bucket={bucket} offset={0} length={length} width={width} height={height} color={waveColor} markColor={color} />
        {x !== null ? (
          <>
            <View style={{ position: 'absolute', left: x - LINE / 2, top: -2, width: LINE, height: height + 4, borderRadius: LINE / 2, backgroundColor: color }} />
            <View style={{ position: 'absolute', left: x - KNOB / 2, top: -KNOB / 2 - 2, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: color }} />
          </>
        ) : null}
      </View>
    </View>
  );
}
