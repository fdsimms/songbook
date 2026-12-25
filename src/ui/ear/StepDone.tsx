import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { stepsOf, type EarMode } from '../../core/ear';
import { burstPieces, doneMoves, doneTime, hopAt, LAND, pieceAt, type Piece } from '../../core/earCheer';
import { numberOfStep, STEP_BARS_HEIGHT, stepBars, stepsShown } from '../../core/earStairs';
import { NoTextScale } from '../AppFont';
import { Icon } from '../kit';
import { appear } from '../motion';
import { numberColors, radius, size, space, useColors, weight } from '../theme';
import { Block, BlockLabel, useCheerClock } from './Block';
import { useNumberLook } from './numberLook';
import { BALL } from './Stairs';

/** Blocks thrown as the ball lands. */
const PIECES = 26;

/**
 * A step just finished, in the staircase's place: the steps around it (`stepsShown`) as a staircase of their own, the ones done
 * in their colors with a check, and a ball that drops onto the one just finished and hops up to the next, which lights
 * as it lands (src/core/earCheer.ts). After the last there's no next, so the ball bounces and the whole staircase ripples.
 */
export function StepDoneStairs({ mode, done }: { mode: EarMode; done: number }) {
  const c = useColors();
  const lookOf = useNumberLook();
  const [width, setWidth] = useState(0);
  const shown = useMemo(() => stepsShown(stepsOf(mode).length, done), [mode, done]);
  const count = shown.length;
  /** Where it is among those shown. The last shown is only ever it when it's the last step there is. */
  const at = shown.indexOf(done);
  const bars = useMemo(() => stepBars(count, width), [count, width]);
  const moves = useMemo(() => doneMoves(count, at), [count, at]);
  const clock = useCheerClock(width > 0, doneTime(count));
  const top = (i: number) => ({ x: bars[i].x + bars[i].width / 2, y: bars[i].y });
  const to = Math.min(count - 1, at + 1);
  return (
    <NoTextScale>
      {/* Over what's under it in the card, for the blocks that fall past its floor. */}
      <Animated.View entering={appear} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden pointerEvents="none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: STEP_BARS_HEIGHT, alignSelf: 'stretch', zIndex: 1 }}>
        {width > 0 ? (
          <>
            {bars.map((b, i) => {
              const bright = lookOf(numberOfStep(shown[i])).bright;
              const label = (color: string) => <BlockLabel text={String(shown[i] + 1)} width={b.width} color={color} />;
              const finished = i <= at;
              return (
                <View key={i} style={{ position: 'absolute', left: b.x, top: b.y, width: b.width, height: b.height }}>
                  <Block
                    clock={clock}
                    height={b.height}
                    corner={Math.min(radius.md, b.width / 2)}
                    floating={false}
                    move={moves[i]}
                    faint={!finished}
                    face={{
                      back: finished ? bright : c.fill,
                      children: finished ? (
                        <>
                          {label(c.onTrack)}
                          <Icon name="checkmark" color={c.onTrack} size={14} fallback="✓" />
                        </>
                      ) : (
                        label(c.inkFaint)
                      ),
                    }}
                    lit={i === at + 1 ? { back: bright, children: label(c.onTrack) } : null}
                    stays
                  />
                </View>
              );
            })}
            <Ball clock={clock} from={top(at)} to={top(to)} />
            <Burst clock={clock} at={top(to)} />
          </>
        ) : null}
      </Animated.View>
    </NoTextScale>
  );
}

function Ball({ clock, from, to }: { clock: SharedValue<number>; from: { x: number; y: number }; to: { x: number; y: number } }) {
  const c = useColors();
  const style = useAnimatedStyle(() => {
    const p = hopAt(from, to, clock.value);
    return { opacity: p.opacity, transform: [{ translateX: p.x - BALL / 2 }, { translateY: p.y - BALL - space.xxs }] };
  }, [from.x, from.y, to.x, to.y]);
  return <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: BALL, height: BALL, borderRadius: BALL / 2, backgroundColor: c.ink }, style]} />;
}

function Burst({ clock, at }: { clock: SharedValue<number>; at: { x: number; y: number } }) {
  const pieces = useMemo(() => burstPieces(PIECES, Math.random), []);
  return (
    <View style={{ position: 'absolute', left: at.x, top: at.y }}>
      {pieces.map((p, i) => (
        <PieceView key={i} piece={p} clock={clock} />
      ))}
    </View>
  );
}

function PieceView({ piece: p, clock }: { piece: Piece; clock: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const now = pieceAt(p, clock.value - LAND);
    return { opacity: now.opacity, transform: [{ translateX: now.x }, { translateY: now.y }, { rotate: `${now.turn}deg` }] };
  }, [p]);
  return <Animated.View style={[{ position: 'absolute', left: -p.size / 2, top: -p.size / 2, width: p.size, height: p.size, borderRadius: p.round ? p.size / 2 : radius.xxs, backgroundColor: numberColors.block[p.color] }, style]} />;
}

/** The step that comes after the one finished, under the staircase; after the last, that any can be practiced again. */
export function NextStep({ mode, done }: { mode: EarMode; done: number }) {
  const c = useColors();
  const next = stepsOf(mode)[done + 1];
  return (
    <Animated.View entering={appear} style={{ alignItems: 'center', gap: space.xxs }}>
      {next ? (
        <Text style={{ color: c.ink, fontSize: size.lead, fontWeight: weight.semibold, textAlign: 'center' }}>
          Step {done + 2}: {next.title}
        </Text>
      ) : null}
      <Text style={{ color: c.inkSoft, fontSize: size.small, textAlign: 'center' }}>{next ? next.detail : 'You can pick any step to practice it again.'}</Text>
    </Animated.View>
  );
}
