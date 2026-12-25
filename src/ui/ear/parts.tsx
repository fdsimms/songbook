import React, { useEffect } from 'react';
import { Pressable, Text, View, type PressableProps, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { recentRights, RECENT, stepsOf, TO_MOVE_ON, type EarMode, type EarProgress, type Finished, type Part } from '../../core/ear';
import { jumpAt, movesTime, RIPPLE_EACH } from '../../core/earCheer';
import type { HeadWords } from '../../core/earNumbers';
import { bassOf, numberOfStep } from '../../core/earStairs';
import { Icon, IconButton, pressedRow } from '../kit';
import { NoTextScale } from '../AppFont';
import { appear, disappear, pop } from '../motion';
import { MARK_SIZE } from '../TermHelp';
import { dim, numberColors, radius, size, space, stroke, useColors, useWideScale, weight } from '../theme';
import { BlockLabel, Foot, FOOT, useCheerClock } from './Block';
import { fittingSize } from './fittingSize';
import { useNumberLook } from './numberLook';

/** A step or chord number as it's read aloud: "b3" is "flat 3", "6m" is "6 minor", "1/3" is "1 over 3", "5⁷" is "5 seven" (not "57"). */
export function spoken(label: string): string {
  return label
    .split('/')
    .map((n) => n.replace(/^b/, 'flat ').replace('⁷', ' seven').replace('maj7', ' major seven').replace('m7', ' minor seven').replace(/sus(\d)$/, ' sus $1').replace(/dim$/, ' diminished').replace(/m$/, ' minor'))
    .join(' over ');
}

/** The big round button that plays the question, and the answer's tile that takes its place. */
const HEAD = 72;
/** How far the ring around Play reaches past it. */
const RING = 9;
/** The strip on an inversion's tile there, in the color of its bass note. */
const HEAD_FOOT = space.lg;
/** The same around a step or an answer, inside the gap to the next one. */
const SMALL_RING = 4;

/** A soft ring in its own color around what's sounding. It goes first inside it, under its label. */
export function SoundingRing({ color, corner, reach = SMALL_RING }: { color: string; corner: number; reach?: number }) {
  return (
    <Animated.View entering={appear} exiting={disappear} pointerEvents="none" style={{ position: 'absolute', top: -reach, left: -reach, right: -reach, bottom: -reach }}>
      <View style={{ flex: 1, borderRadius: corner + reach, backgroundColor: color, opacity: 0.3 }} />
    </Animated.View>
  );
}

/** The green round button that plays the question, with a soft ring around it while that's sounding. `making`: it was asked for and can't be heard yet. */
export function PlayButton({ onPress, label, sounding, making }: { onPress: () => void; label: string; sounding: boolean; making: boolean }) {
  const c = useColors();
  return (
    <View>
      {sounding ? <SoundingRing color={c.play} corner={radius.pill} reach={RING} /> : null}
      <IconButton icon="play.fill" fallback="▶" label={label} diameter={HEAD} color={c.onPlay} background={c.play} busy={making} onPress={onPress} />
    </View>
  );
}

/** What stands where Play was: the right answer in its number's color, which pops in when that's what was picked, or a finished step's check in the step's. */
export type HeadTile = { label: string; right: boolean } | { done: number };

function Tile({ tile }: { tile: HeadTile }) {
  const c = useColors();
  const done = 'done' in tile;
  const lookOf = useNumberLook();
  const look = lookOf(done ? numberOfStep(tile.done) : tile.label);
  const bass = done ? null : bassOf(tile.label);
  const side = Math.round(HEAD * useWideScale());
  return (
    <NoTextScale>
      <Animated.View entering={done || tile.right ? pop : undefined} accessible={!done} accessibilityLabel={done ? undefined : spoken(tile.label)} style={{ width: side, height: side, borderRadius: radius.lg, backgroundColor: look.bright, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs, paddingBottom: bass ? HEAD_FOOT : 0, overflow: 'hidden' }}>
        {bass ? <Foot color={lookOf(bass).bright} height={HEAD_FOOT} faint={false} /> : null}
        {done ? (
          <Icon name="checkmark" color={c.onTrack} size={size.title} fallback="✓" />
        ) : (
          <BlockLabel text={tile.label} width={HEAD} color={c.onTrack} big />
        )}
      </Animated.View>
    </NoTextScale>
  );
}

/**
 * The top of a drill's card: Play beside the question, then once it's answered the right answer beside how it went.
 * The row is as tall for both, so what's under it stays where it is: `room` holds the longest words it could answer with,
 * drawn unseen in the same place, since on a narrow phone or in larger text they're taller than Play. The gap is measured from Play's ring, for both, so the words
 * don't shift when the answer takes its place.
 */
export function DrillHead({ play, tile, over, mark, title, under, room }: { /** Play, while the question is open. */ play?: React.ReactNode; tile?: HeadTile; /** Over and under the title: words, or what stands for them while they're read. */ over: React.ReactNode; /** Beside `over`: what the numbers mean (NumbersHelp.tsx). Its room is kept without it. */ mark: React.ReactNode; title: string; under?: React.ReactNode; room?: HeadWords }) {
  return (
    <View style={{ minHeight: Math.round(HEAD * useWideScale()), flexDirection: 'row', alignItems: 'center', gap: RING + space.md }}>
      {play ?? (tile ? <Tile key={'done' in tile ? 'done' : 'answer'} tile={tile} /> : null)}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
        <HeadLines over={over} mark={mark} title={title} under={under} />
        {room ? (
          <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: '100%', marginLeft: '-100%', opacity: 0 }}>
            <HeadLines {...room} mark={<View style={{ width: MARK_SIZE }} />} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function HeadLines({ over, mark, title, under }: { over: React.ReactNode; mark: React.ReactNode; title: string; under?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ width: '100%', gap: space.xxs }}>
      <View style={{ minHeight: MARK_SIZE, flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        {typeof over === 'string' ? <Text style={{ flexShrink: 1, color: c.inkSoft, fontSize: size.small }}>{over}</Text> : over}
        {mark}
      </View>
      <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>{title}</Text>
      {!under ? null : typeof under === 'string' ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{under}</Text> : under}
    </View>
  );
}

/** One place in a run of answers: empty, the next to fill, or what was picked (`label`), then whether it was right and what it `was`. */
export type Slot = { kind: 'empty' } | { kind: 'next' } | { kind: 'filled'; label: string } | { kind: 'right'; label: string } | { kind: 'wrong'; label: string; was: string };

/** The places for `answer`, as far as `picked` has filled them, or marked once `checked`. */
export function slotsOf(answer: readonly string[], picked: readonly string[], checked: boolean): Slot[] {
  return answer.map((a, i) => {
    if (checked) return picked[i] === a ? { kind: 'right', label: a } : { kind: 'wrong', label: picked[i], was: a };
    return i < picked.length ? { kind: 'filled', label: picked[i] } : { kind: i === picked.length ? 'next' : 'empty' };
  });
}

/** What counts in a song's chords, under the line to name. */
export const lineRule = (inversions: boolean) =>
  inversions ? "A 7 or a sus is left out, and so is a bass note that isn't in the chord." : 'Only the root and major or minor count. A 7, a sus or a bass note is left out.';

/** The most answers side by side before they go on two rows. */
const SLOTS_ACROSS = 5;

export const SLOT_H = 56;
/** A place's width on the narrowest phone, with that many side by side: what a long one ("4m/b6") has to fit. */
const SLOT_W = 44;
/** The right answer under a missed place, and the gap between them. */
const WAS_H = 32;
const WAS_GAP = space.xsm;
/** How far a place hops when they're all right. */
const HOP = 9;

/**
 * A run of answers being filled in, each in its number's color. A place always holds what was picked: once it's checked,
 * a missed one is crossed out where it is and the right answer comes in under it. `keepRoom` leaves room for that line all
 * along, so what's under the row doesn't move as it does. When every one is right (`cheer`) they hop one after another.
 *
 * Once they're checked, a tap on a place plays what's in it, and one on the right answer under it plays that (`onHear`).
 * Each lights as it sounds (`lit`).
 */
export function Slots({ slots, keepRoom, cheer, onHear, lit }: { slots: Slot[]; keepRoom: boolean; cheer: boolean; onHear?: (place: number, label: string) => void; lit: Part | null }) {
  const clock = useCheerClock(cheer, movesTime([{ delay: (slots.length - 1) * RIPPLE_EACH, rise: HOP }]));
  const across = Math.ceil(slots.length / Math.ceil(slots.length / SLOTS_ACROSS));
  const rows = Array.from({ length: Math.ceil(slots.length / across) }, (_, r) => slots.slice(r * across, (r + 1) * across));
  return (
    <View style={{ gap: space.md, alignSelf: 'stretch' }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: keepRoom ? SLOT_H + WAS_GAP + WAS_H : SLOT_H }}>
          {row.map((s, i) => (
            <SlotBox key={i} slot={s} place={r * across + i} clock={clock} onHear={onHear} lit={onHear && lit?.place === r * across + i ? lit.step.label : null} />
          ))}
          {Array.from({ length: across - row.length }, (_, i) => (
            <View key={`gap${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

function SlotBox({ slot: s, place, clock, onHear, lit }: { slot: Slot; place: number; clock: SharedValue<number>; onHear?: (place: number, label: string) => void; /** Which of the two is sounding, what was picked or what it was. */ lit: string | null }) {
  const c = useColors();
  const lookOf = useNumberLook();
  const look = 'label' in s ? lookOf(s.label) : null;
  const bass = 'label' in s ? bassOf(s.label) : null;
  const wrong = s.kind === 'wrong';
  const sounding = 'label' in s && lit === s.label;
  const pale = wrong && !sounding;
  const said = wrong ? `you picked ${spoken(s.label)}` : 'label' in s ? `${spoken(s.label)}${s.kind === 'right' ? ', right' : ''}` : s.kind === 'next' ? 'next to fill in' : 'empty';
  const hop = useAnimatedStyle(() => ({ transform: [{ translateY: -jumpAt(clock.value - place * RIPPLE_EACH) * HOP }] }), [place]);
  return (
    <Animated.View style={[{ flex: 1, gap: WAS_GAP }, hop]}>
      <NoTextScale>
        <Hearable
          label={`${place + 1}: ${said}`}
          onPress={onHear && 'label' in s ? () => onHear(place, s.label) : undefined}
          style={{ height: SLOT_H, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: !look ? c.fill : pale ? look.pale : look.bright }}
        >
          {sounding && look ? <SoundingRing color={look.bright} corner={radius.md} /> : null}
          {bass ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.md, overflow: 'hidden' }}>
              <Foot color={lookOf(bass).bright} height={FOOT} faint={pale} />
            </View>
          ) : null}
          {'label' in s ? <Text numberOfLines={1} style={{ color: pale ? c.ink : c.onTrack, fontSize: fittingSize(s.label, SLOT_W - space.xs, [size.heading, size.body, size.caption, size.micro]), fontWeight: weight.bold, textDecorationLine: wrong ? 'line-through' : 'none' }}>{s.label}</Text> : null}
          {/* Over the contents, so a place doesn't change size as it's filled. */}
          {wrong || s.kind === 'next' ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.md, borderWidth: stroke.ring, borderColor: c.ink }} /> : null}
        </Hearable>
        {wrong ? (
          <Hearable
            label={`${place + 1}: it was ${spoken(s.was)}`}
            onPress={onHear && (() => onHear(place, s.was))}
            hitSlop={{ bottom: space.sm, left: space.xs, right: space.xs }}
            style={{ height: WAS_H, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxs, backgroundColor: lookOf(s.was).bright }}
          >
            {lit === s.was ? <SoundingRing color={lookOf(s.was).bright} corner={radius.sm} /> : null}
            {/* Shrunk to fit five across on the narrowest phone. */}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ color: c.onTrack, fontSize: size.small, fontWeight: weight.bold }}>
              It was {s.was}
            </Text>
          </Hearable>
        ) : null}
      </NoTextScale>
    </Animated.View>
  );
}

/** An answer that plays when it's tapped, once there's something to play (`onPress`); until then only a box. */
function Hearable({ label, onPress, hitSlop, style, children }: { label: string; onPress?: () => void; hitSlop?: PressableProps['hitSlop']; style: ViewStyle; children: React.ReactNode }) {
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label} style={style}>
        {children}
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Plays it" onPress={onPress} hitSlop={hitSlop} style={({ pressed }) => [style, { cursor: 'pointer', opacity: pressed ? dim.pressed : 1, transform: [{ scale: pressed ? dim.squeeze : 1 }] }]}>
      {children}
    </Pressable>
  );
}

/** Says that the answers play when they're tapped, once they do (`shown`). It keeps its line until then, so what's under it doesn't move as it comes in. */
export function TapToHear({ what, shown }: { what: 'note' | 'chord'; shown: boolean }) {
  const c = useColors();
  return (
    <Text accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'} style={{ color: c.inkSoft, fontSize: size.small, textAlign: 'center', opacity: shown ? 1 : 0 }}>
      Tap a {what} to hear it.
    </Text>
  );
}

export const BAR_H = 24;
export const DOT = 8;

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
