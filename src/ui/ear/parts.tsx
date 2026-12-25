import React, { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { recentRights, RECENT, stepsOf, TO_MOVE_ON, type EarMode, type EarProgress, type Finished } from '../../core/ear';
import { jumpAt, movesTime, RIPPLE_EACH } from '../../core/earCheer';
import { numberOfStep } from '../../core/earStairs';
import { Icon, IconButton, pressedRow } from '../kit';
import { NoTextScale } from '../AppFont';
import { appear, disappear, pop } from '../motion';
import { numberColors, radius, size, space, stroke, useColors, useWideScale, weight } from '../theme';
import { useCheerClock } from './Block';
import { useNumberLook } from './numberLook';

/** A step or chord number as it's read aloud: "b3" is "flat 3", "6m" is "6 minor". */
export function spoken(label: string): string {
  return label.replace(/^b/, 'flat ').replace(/dim$/, ' diminished').replace(/m$/, ' minor');
}

/** The big round button that plays the question, and the answer's tile that takes its place. */
const HEAD = 72;
/** How far the ring around Play reaches past it. */
const RING = 9;

/** The green round button that plays the question, with a soft ring around it while that's sounding. */
export function PlayButton({ onPress, label, sounding }: { onPress: () => void; label: string; sounding: boolean }) {
  const c = useColors();
  const side = Math.round(HEAD * useWideScale());
  return (
    <View>
      {sounding ? (
        <Animated.View entering={appear} exiting={disappear} pointerEvents="none" style={{ position: 'absolute', top: -RING, left: -RING, width: side + 2 * RING, height: side + 2 * RING }}>
          <View style={{ flex: 1, borderRadius: radius.pill, backgroundColor: c.play, opacity: 0.3 }} />
        </Animated.View>
      ) : null}
      <IconButton icon="play.fill" fallback="▶" label={label} diameter={HEAD} color={c.onPlay} background={c.play} onPress={onPress} />
    </View>
  );
}

/** What stands where Play was: the right answer in its number's color, which pops in when that's what was picked, or a finished step's check in the step's. */
export type HeadTile = { label: string; right: boolean } | { done: number };

function Tile({ tile }: { tile: HeadTile }) {
  const c = useColors();
  const done = 'done' in tile;
  const look = useNumberLook()(done ? numberOfStep(tile.done) : tile.label);
  const side = Math.round(HEAD * useWideScale());
  return (
    <NoTextScale>
      <Animated.View entering={done || tile.right ? pop : undefined} accessible={!done} accessibilityLabel={done ? undefined : spoken(tile.label)} style={{ width: side, height: side, borderRadius: radius.lg, backgroundColor: look.bright, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs }}>
        {done ? (
          <Icon name="checkmark" color={c.onTrack} size={size.title} fallback="✓" />
        ) : (
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ color: c.onTrack, fontSize: size.display, fontWeight: weight.bold }}>
            {tile.label}
          </Text>
        )}
      </Animated.View>
    </NoTextScale>
  );
}

/**
 * The top of a drill's card: Play beside the question, then once it's answered the right answer beside how it went.
 * The row is as tall for both, so what's under it stays where it is. The gap is measured from Play's ring, for both, so the words
 * don't shift when the answer takes its place.
 */
export function DrillHead({ play, tile, over, title, under }: { /** Play, while the question is open. */ play?: React.ReactNode; tile?: HeadTile; over?: string; title: string; under?: string }) {
  const c = useColors();
  return (
    <View style={{ minHeight: Math.round(HEAD * useWideScale()), flexDirection: 'row', alignItems: 'center', gap: RING + space.md }}>
      {play ?? (tile ? <Tile key={'done' in tile ? 'done' : 'answer'} tile={tile} /> : null)}
      <View style={{ flex: 1, gap: space.xxs }}>
        {over ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{over}</Text> : null}
        <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>{title}</Text>
        {under ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{under}</Text> : null}
      </View>
    </View>
  );
}

/** One place in a run of answers: empty, the next to fill, filled, or checked right or wrong (with the right one shown). */
export type Slot = { kind: 'empty' } | { kind: 'next' } | { kind: 'filled'; label: string } | { kind: 'right'; label: string } | { kind: 'wrong'; label: string; picked: string };

/** The places for `answer`, as far as `picked` has filled them, or marked once `checked`. */
export function slotsOf(answer: readonly string[], picked: readonly string[], checked: boolean): Slot[] {
  return answer.map((a, i) => {
    if (checked) return picked[i] === a ? { kind: 'right', label: a } : { kind: 'wrong', label: a, picked: picked[i] };
    return i < picked.length ? { kind: 'filled', label: picked[i] } : { kind: i === picked.length ? 'next' : 'empty' };
  });
}

/** The most answers side by side before they go on two rows. */
const SLOTS_ACROSS = 5;

/** How far a place hops when they're all right. */
const HOP = 9;

/** A run of answers being filled in, each in its number's color. They hop one after another when every one is right (`cheer`). */
export function Slots({ slots, cheer }: { slots: Slot[]; cheer: boolean }) {
  const clock = useCheerClock(cheer, movesTime([{ delay: (slots.length - 1) * RIPPLE_EACH, rise: HOP }]));
  const across = Math.ceil(slots.length / Math.ceil(slots.length / SLOTS_ACROSS));
  const rows = Array.from({ length: Math.ceil(slots.length / across) }, (_, r) => slots.slice(r * across, (r + 1) * across));
  return (
    <View style={{ gap: space.sm, alignSelf: 'stretch' }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: space.sm }}>
          {row.map((s, i) => (
            <SlotBox key={i} slot={s} place={r * across + i + 1} clock={clock} />
          ))}
          {Array.from({ length: across - row.length }, (_, i) => (
            <View key={`gap${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

function SlotBox({ slot: s, place, clock }: { slot: Slot; place: number; clock: SharedValue<number> }) {
  const c = useColors();
  const lookOf = useNumberLook();
  const look = 'label' in s ? lookOf(s.label) : null;
  const wrong = s.kind === 'wrong';
  const said = wrong ? `it was ${spoken(s.label)}. You picked ${spoken(s.picked)}.` : 'label' in s ? `${spoken(s.label)}${s.kind === 'right' ? ', right' : ''}` : s.kind === 'next' ? 'next to fill in' : 'empty';
  const hop = useAnimatedStyle(() => ({ transform: [{ translateY: -jumpAt(clock.value - (place - 1) * RIPPLE_EACH) * HOP }] }), [place]);
  return (
    <Animated.View accessible accessibilityLabel={`${place}: ${said}`} style={[{ flex: 1, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: !look ? c.fill : wrong ? look.pale : look.bright }, hop]}>
      <NoTextScale>
        {'label' in s ? <Text style={{ color: wrong ? c.ink : c.onTrack, fontSize: size.heading, fontWeight: weight.bold }}>{s.label}</Text> : null}
        {wrong ? <Text style={{ color: c.ink, fontSize: size.caption, textDecorationLine: 'line-through' }}>{s.picked}</Text> : null}
      </NoTextScale>
      {/* Over the contents, so a place doesn't change size as it's filled. */}
      {wrong || s.kind === 'next' ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.md, borderWidth: stroke.ring, borderColor: c.ink }} /> : null}
    </Animated.View>
  );
}

const BAR_H = 24;
const DOT = 8;

/** Milliseconds a new mark takes to grow, and a finished step's to turn to its color, each starting a little after the one before. */
const MARK_TIME = 320;
const MARK_EACH = 35;
/** How much taller a mark stretches as it turns to its color. */
const STRETCH = 0.35;

/** One answer's mark. A new right one (`fresh`) grows from a dot, a little past its size and back; `colored` turns it to one of the seven colors. */
function Mark({ index, right, fresh, colored }: { index: number; right: boolean | undefined; fresh: boolean; colored: boolean }) {
  const c = useColors();
  const grown = useSharedValue(right ? 1 : 0);
  const color = useSharedValue(0);
  useEffect(() => {
    if (fresh) grown.value = 0;
    grown.value = !right ? 0 : fresh ? withTiming(1, { duration: MARK_TIME, easing: Easing.out(Easing.back(2)) }) : 1;
  }, [right, fresh]);
  useEffect(() => {
    color.value = colored && right ? withDelay(index * MARK_EACH, withTiming(1, { duration: MARK_TIME, easing: Easing.linear })) : 0;
  }, [colored, right]);
  const plain = right === undefined ? c.border : c.ink;
  const style = useAnimatedStyle(
    () => ({
      height: DOT + (BAR_H - DOT) * grown.value,
      backgroundColor: interpolateColor(color.value * 3, [0, 1], [plain, numberColors.block[index % 7]]),
      transform: [{ scaleY: 1 + Math.sin(Math.PI * color.value) * STRETCH }],
    }),
    [plain, index],
  );
  return <Animated.View style={[{ width: DOT, borderRadius: radius.pill }, style]} />;
}

/** The latest answers, oldest first: a bar for each one right, a dot for each one wrong, and a faint dot for each still to come. */
function LastAnswers({ rights, fresh, colored }: { rights: readonly boolean[]; fresh: boolean; colored: boolean }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: BAR_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {Array.from({ length: RECENT }, (_, i) => (
        <Mark key={i} index={i} right={rights[i]} fresh={fresh && i === rights.length - 1} colored={colored} />
      ))}
    </View>
  );
}

/**
 * Which step this is and how the latest answers went; opens the list of steps. A step just `finished` stays up with all
 * its answers until the next one starts, though its count has already started over.
 */
export function StepCard({ mode, progress, finished, fresh, colored, onPress }: { mode: EarMode; progress: EarProgress; finished: Finished | null; /** The latest answer was just given, and right: its mark grows. */ fresh: boolean; /** The finished step is being celebrated: its marks turn to the seven colors. */ colored: boolean; onPress: () => void }) {
  const c = useColors();
  const steps = stepsOf(mode);
  const step = finished?.step ?? progress.steps[mode].step;
  const rights = finished?.rights ?? recentRights(progress, mode, step);
  const right = rights.filter(Boolean).length;
  const last = step === steps.length - 1;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Shows the steps"
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => ({ backgroundColor: pressedRow(c, pressed, c.surface), borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.sm })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small }}>
          Step {step + 1} of {steps.length}
        </Text>
        <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.semibold }}>Steps</Text>
      </View>
      <Text style={{ color: c.ink, fontSize: size.lead, fontWeight: weight.semibold }}>{steps[step].title}</Text>
      <LastAnswers rights={rights} fresh={fresh} colored={colored} />
      {rights.length > 0 ? (
        <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
          {rights.length < RECENT ? `${right} of ${rights.length} right so far` : `${right} of your last ${rights.length} right`}
        </Text>
      ) : null}
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{last ? 'This is the last step.' : `${TO_MOVE_ON} of ${RECENT} right moves you to the next step.`}</Text>
    </Pressable>
  );
}
