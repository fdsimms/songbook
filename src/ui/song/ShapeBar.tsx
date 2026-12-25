import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { caretPlace, partName } from '../../core/caretPlace';
import { LINE_LOOP, TAPPED_AFTER_MS, ballOver, fillShape, lineLoop, shapeFor, shapeSound, tappedShape, withTap, type LineShape } from '../../core/lineShape';
import type { Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { useEarSound } from '../ear/useEarSound';
import { Button, Notice, tap } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';
import { useSmoothPosition } from './Playhead';
import { CloseTool, ToolBar, ToolHeader, ToolNote, ToolPanel } from './ToolParts';
import { TOOL_LOOK } from './toolLooks';

/** How tall a block is by its stress, so a line's rhythm shows before it's played. */
const TALL = { strong: 34, weak: 20, unknown: 26 } as const;
const BALL = 12;
const HOP = 14;

/**
 * Shape (src/core/lineShape.ts): the line to match as a block for each syllable, tall where it's stressed, which fill as
 * the caret's line is typed. Play goes round the bars it was sung in, with a ball on the syllable being sung, and on
 * to the next line's as the caret moves to it. A rhythm tapped in (`TapPanel`) takes the line's place until it's let go.
 */
export function ShapeBar({ song, cursor, tapped, transport, onTap, onUntap, onClose }: { song: Song; cursor: number; tapped: LineShape | null; transport: Transport; onTap: () => void; onUntap: () => void; onClose: () => void }) {
  // Kept between renders: the song's position comes in while it plays, and finding the words sung reads the whole song.
  const found = useMemo(() => shapeFor(song, cursor), [song, cursor]);
  const { raw } = caretPlace(song.lyrics, cursor);
  const shape = tapped ?? (found.kind === 'shape' ? found.shape : null);
  const loop = !tapped && found.kind === 'shape' ? lineLoop(song, found.shape, found.name) : null;
  const looping = transport.mode === 'playing' && transport.looping?.id === LINE_LOOP;
  const sound = useEarSound<'tapped'>();
  // The song takes the engine from the rhythm when it starts, so nothing of it is left to follow.
  const sounding = transport.mode === 'stopped' ? sound.sounding : null;
  const now = useRef({ transport, looping });
  now.current = { transport, looping };
  // On another line, its own bars go round; on one with none to play, nothing does.
  useEffect(() => {
    if (!now.current.looping) return;
    void (loop ? now.current.transport.playSong(loop.start, loop) : now.current.transport.stop());
  }, [loop?.start, loop?.end]);
  useEffect(() => () => void (now.current.looping && now.current.transport.stop()), []);

  const title = tapped ? 'Your tapped rhythm' : found.kind === 'shape' ? 'Shape of' : 'Shape';
  const fill = shape ? fillShape(shape, raw) : null;
  const note =
    fill?.text ??
    (found.kind === 'past'
      ? `${found.name} has ${found.lines} ${found.lines === 1 ? 'line' : 'lines'}, so there's nothing here to match.`
      : found.kind === 'only'
        ? `There's no other ${partName(found.name)} to match yet.`
        : 'Put the cursor on a line in a section to see the shape to match.');
  const canPlay = tapped !== null || loop !== null;
  return (
    <ToolBar>
      <ToolHeader title={title} strong={!tapped && found.kind === 'shape' ? `${found.name}, line ${found.line}` : undefined}>
        {canPlay ? (
          <Button
            title={looping ? 'Stop' : 'Play'}
            accessibilityLabel={looping ? 'Stop' : tapped ? 'Play the rhythm' : 'Play the line round and round'}
            small
            style={{ minHeight: 40 }}
            busy={!looping && (sound.making !== null || (!tapped && transport.starting === 'song'))}
            disabled={!looping && transport.busy && transport.mode !== 'playing'}
            onPress={() => {
              if (looping) void transport.stop();
              else if (tapped) sound.play('tapped', shapeSound(tapped));
              else if (loop) void transport.playSong(loop.start, loop);
            }}
          />
        ) : null}
        <CloseTool onPress={onClose} />
      </ToolHeader>
      <View accessible accessibilityLabel={shape ? `${shape.blocks.length} ${shape.blocks.length === 1 ? 'syllable' : 'syllables'} to match` : undefined} style={{ height: HOP + BALL + space.xxs + TALL.strong }}>
        {shape && fill ? <Blocks shape={shape} filled={fill.filled} off={fill.off} /> : null}
        {shape && looping && shape.from !== null ? <SongBall shape={shape} from={shape.from} transport={transport} /> : null}
        {tapped && sounding ? <RhythmBall key={sounding.n} shape={tapped} /> : null}
      </View>
      {sound.error ? <Notice text={sound.error} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <ToolNote>{note}</ToolNote>
        </View>
        {tapped ? <Button title={found.kind === 'shape' ? `Back to ${found.name}` : 'Clear the rhythm'} small style={{ minHeight: 40 }} onPress={onUntap} /> : null}
        <Button title={tapped ? 'Tap again' : 'Tap a rhythm'} small style={{ minHeight: 40 }} onPress={onTap} />
      </View>
    </ToolBar>
  );
}

const percent = (n: number) => `${n * 100}%` as const;

function Blocks({ shape, filled, off }: { shape: LineShape; filled: number; off: readonly number[] }) {
  const c = useColors();
  const { color } = TOOL_LOOK.shape;
  return (
    <>
      {shape.blocks.map((b, i) => (
        <View key={i} style={{ position: 'absolute', bottom: 0, left: percent(b.at / shape.span), width: percent(b.length / shape.span), paddingRight: space.xxs }}>
          <View style={{ height: TALL[b.stress], borderRadius: radius.xs, backgroundColor: i < filled ? color : c.fill, borderWidth: stroke.ring, borderColor: off.includes(i) ? c.ink : i < filled ? color : c.border }} />
        </View>
      ))}
    </>
  );
}

/** The ball, resting on top of the tallest blocks. With Reduce Motion on it goes from one to the next without the hop. */
function Ball({ shape, at }: { shape: LineShape; at: number }) {
  const c = useColors();
  const still = useReducedMotion();
  const ball = ballOver(shape, at);
  if (!ball) return null;
  const here = shape.blocks[ball.block];
  const top = HOP + TALL.strong - Math.max(...shape.blocks.map((b) => TALL[b.stress]));
  const x = still ? (here.at + here.length / 2) / shape.span : ball.x;
  return <View pointerEvents="none" style={{ position: 'absolute', top, left: percent(x), width: BALL, height: BALL, marginLeft: -BALL / 2, borderRadius: radius.pill, backgroundColor: c.accent, transform: [{ translateY: still ? 0 : -ball.lift * HOP }] }} />;
}

function SongBall({ shape, from, transport }: { shape: LineShape; from: number; transport: Transport }) {
  return <Ball shape={shape} at={useSmoothPosition(transport, null) - from} />;
}

/** Over a tapped rhythm, by the clock from when it started to sound. */
function RhythmBall({ shape }: { shape: LineShape }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let frame = requestAnimationFrame(function step() {
      setAt((performance.now() - start) / 1000);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <Ball shape={shape} at={at} />;
}

/** Where a rhythm is tapped, in the keyboard's place: a tap a syllable, done once the taps stop. */
export function TapPanel({ onDone, onClose }: { onDone: (shape: LineShape) => void; onClose: () => void }) {
  const c = useColors();
  const [taps, setTaps] = useState<number[]>([]);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (taps.length === 0) return;
    const over = setTimeout(() => {
      const shape = tappedShape(taps);
      if (shape) done.current(shape);
      else setTaps([]);
    }, TAPPED_AFTER_MS);
    return () => clearTimeout(over);
  }, [taps]);
  const hit = () => {
    // Read before the render the tap asks for, so a busy screen doesn't bend the rhythm.
    const now = performance.now();
    tap();
    setTaps((t) => withTap(t, now));
  };
  const pad = { minHeight: 200, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: space.xs, padding: space.lg, backgroundColor: TOOL_LOOK.shape.color, cursor: 'pointer' } as const;
  const words = (
    <>
      <Text style={{ color: c.onTrack, fontSize: size.title, fontWeight: weight.semibold }}>{taps.length === 0 ? 'Tap here' : `${taps.length} ${taps.length === 1 ? 'tap' : 'taps'}`}</Text>
      <Text style={{ color: c.onTrack, fontSize: size.small, textAlign: 'center' }}>Tap once for each syllable. Stop when the line is done.</Text>
    </>
  );
  return (
    <ToolPanel
      header={
        <ToolHeader title="Tap a rhythm">
          <CloseTool title="Cancel" onPress={onClose} />
        </ToolHeader>
      }
    >
      {/* As a finger lands, not as it lifts. The web preview's mouse makes no touches, so it presses instead. */}
      {Platform.OS === 'web' ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Tap the rhythm here" onPressIn={hit} style={pad}>
          {words}
        </Pressable>
      ) : (
        <View accessible accessibilityRole="button" accessibilityLabel="Tap the rhythm here" onAccessibilityTap={hit} pointerEvents="box-only" onTouchStart={hit} style={pad}>
          {words}
        </View>
      )}
    </ToolPanel>
  );
}
