import React from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { recentRights, RECENT, stepsOf, TO_MOVE_ON, type EarMode, type EarProgress } from '../../core/ear';
import { IconButton, pressedRow } from '../kit';
import { NoTextScale } from '../AppFont';
import { appear, disappear } from '../motion';
import { dim, radius, size, space, stroke, useColors, useWideScale, weight } from '../theme';
import { useNumberLook } from './numberLook';

/** A step or chord number as it's read aloud: "b3" is "flat 3", "6m" is "6 minor". */
export function spoken(label: string): string {
  return label.replace(/^b/, 'flat ').replace(/dim$/, ' diminished').replace(/m$/, ' minor');
}

/** The big round button that plays the question, and the answer's tile that takes its place. */
const HEAD = 72;
/** How far the ring around Play reaches past it. */
const RING = 9;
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

/** The green round button that plays the question, with a soft ring around it while that's sounding. */
export function PlayButton({ onPress, label, sounding }: { onPress: () => void; label: string; sounding: boolean }) {
  const c = useColors();
  return (
    <View>
      {sounding ? <SoundingRing color={c.play} corner={radius.pill} reach={RING} /> : null}
      <IconButton icon="play.fill" fallback="▶" label={label} diameter={HEAD} color={c.onPlay} background={c.play} onPress={onPress} />
    </View>
  );
}

/** The right answer, in its number's color, where Play was. */
function AnswerTile({ label }: { label: string }) {
  const c = useColors();
  const look = useNumberLook()(label);
  const side = Math.round(HEAD * useWideScale());
  return (
    <NoTextScale>
      <View accessible accessibilityLabel={spoken(label)} style={{ width: side, height: side, borderRadius: radius.lg, backgroundColor: look.bright, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ color: c.onTrack, fontSize: size.display, fontWeight: weight.bold }}>
          {label}
        </Text>
      </View>
    </NoTextScale>
  );
}

/**
 * The top of a drill's card: Play beside the question, then once it's answered the right answer beside how it went.
 * The row is as tall for both, so what's under it stays where it is. The gap is measured from Play's ring, for both, so the words
 * don't shift when the answer takes its place.
 */
export function DrillHead({ play, answer, over, title, under }: { /** Play, while the question is open. */ play?: React.ReactNode; answer?: string; over?: string; title: string; under?: string }) {
  const c = useColors();
  return (
    <View style={{ minHeight: Math.round(HEAD * useWideScale()), flexDirection: 'row', alignItems: 'center', gap: RING + space.md }}>
      {play ?? (answer ? <AnswerTile label={answer} /> : null)}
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

/** A run of answers being filled in, each in its number's color. Once they're checked, a tap on one plays it (`onHear`) and it lights as it sounds (`lit`). */
export function Slots({ slots, onHear, lit = null }: { slots: Slot[]; onHear?: (place: number) => void; lit?: number | null }) {
  const across = Math.ceil(slots.length / Math.ceil(slots.length / SLOTS_ACROSS));
  const rows = Array.from({ length: Math.ceil(slots.length / across) }, (_, r) => slots.slice(r * across, (r + 1) * across));
  return (
    <View style={{ gap: space.sm, alignSelf: 'stretch' }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: space.sm }}>
          {row.map((s, i) => (
            <SlotBox key={i} slot={s} place={r * across + i + 1} lit={lit === r * across + i} onHear={onHear && (() => onHear(r * across + i))} />
          ))}
          {Array.from({ length: across - row.length }, (_, i) => (
            <View key={`gap${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

function SlotBox({ slot: s, place, lit, onHear }: { slot: Slot; place: number; lit: boolean; onHear?: () => void }) {
  const c = useColors();
  const lookOf = useNumberLook();
  const look = 'label' in s ? lookOf(s.label) : null;
  const wrong = s.kind === 'wrong';
  const said = wrong ? `it was ${spoken(s.label)}. You picked ${spoken(s.picked)}.` : 'label' in s ? `${spoken(s.label)}${s.kind === 'right' ? ', right' : ''}` : s.kind === 'next' ? 'next to fill in' : 'empty';
  const pale = wrong && !lit;
  const ink = pale ? c.ink : c.onTrack;
  const box: ViewStyle = { flex: 1, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: !look ? c.fill : pale ? look.pale : look.bright };
  const contents = (
    <>
      {lit && look ? <SoundingRing color={look.bright} corner={radius.md} /> : null}
      <NoTextScale>
        {'label' in s ? <Text style={{ color: ink, fontSize: size.heading, fontWeight: weight.bold }}>{s.label}</Text> : null}
        {wrong ? <Text style={{ color: ink, fontSize: size.caption, textDecorationLine: 'line-through' }}>{s.picked}</Text> : null}
      </NoTextScale>
      {/* Over the contents, so a place doesn't change size as it's filled. */}
      {wrong || s.kind === 'next' ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.md, borderWidth: stroke.ring, borderColor: c.ink }} /> : null}
    </>
  );
  if (!onHear) {
    return (
      <View accessible accessibilityLabel={`${place}: ${said}`} style={box}>
        {contents}
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${place}: ${said}`} accessibilityHint="Plays it" onPress={onHear} style={({ pressed }) => [box, { cursor: 'pointer', opacity: pressed ? dim.pressed : 1, transform: [{ scale: pressed ? dim.squeeze : 1 }] }]}>
      {contents}
    </Pressable>
  );
}

/** Says that the answers play when they're tapped, once they do. */
export function TapToHear({ what }: { what: 'note' | 'chord' }) {
  const c = useColors();
  return <Text style={{ color: c.inkSoft, fontSize: size.small, textAlign: 'center' }}>Tap a {what} to hear it.</Text>;
}

const BAR_H = 24;
const DOT = 8;

/** The latest answers, oldest first: a bar for each one right, a dot for each one wrong, and a faint dot for each still to come. */
function LastAnswers({ rights }: { rights: readonly boolean[] }) {
  const c = useColors();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: BAR_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {Array.from({ length: RECENT }, (_, i) => (
        <View key={i} style={{ width: DOT, height: rights[i] ? BAR_H : DOT, borderRadius: radius.pill, backgroundColor: i < rights.length ? c.ink : c.border }} />
      ))}
    </View>
  );
}

/** Which step this is and how the latest answers went; opens the list of steps. */
export function StepCard({ mode, progress, step, onPress }: { mode: EarMode; progress: EarProgress; step: number; onPress: () => void }) {
  const c = useColors();
  const steps = stepsOf(mode);
  const rights = recentRights(progress, mode, step);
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
      <LastAnswers rights={rights} />
      {rights.length > 0 ? (
        <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
          {rights.length < RECENT ? `${right} of ${rights.length} right so far` : `${right} of your last ${rights.length} right`}
        </Text>
      ) : null}
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{last ? 'This is the last step.' : `${TO_MOVE_ON} of ${RECENT} right moves you to the next step.`}</Text>
    </Pressable>
  );
}
