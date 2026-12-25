import React, { createContext, useContext, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { CardChoice, CardKnob, EffectControls } from '../../core/effectControls';
import type { EffectPicture } from '../../core/effectPictures';
import { knobAfterDrag, knobAngle, knobArc } from '../../core/faderTouch';
import type { TermId } from '../../core/termHelp';
import { clampTyped } from '../../core/typedValue';
import { Icon, pressDim, Segmented, tap, type SegmentInks } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { useNoteHelp, useTermHelp } from '../TermHelp';
import { dim, radius, size, space, stroke, tabular, useColors, useWideScale, weight } from '../theme';
import { TypedReadout } from '../TypedValue';
import { typedDb, typedLoudness, typedMs, typedPercent, typedSeconds, type Typing } from './EffectParts';
import { useBlockColor } from './TrackAccent';
import { ReadoutBubble, useReadoutSize } from './TrackFader';
import { useFaderTouch } from './useFaderTouch';

/**
 * What an effect's card is made of (EffectCard.tsx, EqCard.tsx, and the whole mix's, song reverb's and song
 * echo's): its frame, its picture, its knobs and its choices, all in one ink on one color.
 */

/**
 * The colors on a card. On a track it's a block of the track's color with dark ink on it, as its clips are; outside
 * one (the whole mix, the song reverb) it's the panel's own gray with `tone` for its picture and arcs. An effect
 * that's off is gray either way.
 */
interface CardInk {
  back: string;
  ink: string;
  /** The picture, the arcs, the number's badge and the switch while it's on. */
  mark: string;
  onMark: string;
  /** Behind a segmented control, a pill or a knob's empty arc. */
  wash: string;
  /** A knob's cap and an EQ's dots, and what's drawn on them. */
  cap: string;
  capInk: string;
  segments: SegmentInks;
}

function useCardInkFor(on: boolean, tone?: string): CardInk {
  const c = useColors();
  const block = useBlockColor();
  if (on && block && !tone)
    return { back: block, ink: c.onTrack, mark: c.onTrack, onMark: block, wash: c.onTrackSoft, cap: c.cap, capInk: c.onTrack, segments: { track: c.onTrackSoft, piece: c.onTrack, on: c.onColor, off: c.onTrack } };
  const ink = on ? c.ink : c.inkSoft;
  return { back: c.fill, ink, mark: on ? tone ?? c.accent : c.inkFaint, onMark: c.fill, wash: c.well, cap: on ? c.cap : c.raised, capInk: on ? c.onTrack : c.ink, segments: { track: c.well, piece: c.raised, on: c.ink, off: ink } };
}

const CardInkContext = createContext<CardInk | null>(null);

/** The colors of the card this is on. */
export function useCardInk(): CardInk {
  const ink = useContext(CardInkContext);
  if (!ink) throw new Error('useCardInk outside a card');
  return ink;
}

/** A card's ink for a knob that isn't on one (a beat's Swing, a note's Loudness): the panel's own colors with `tone` in its arc. */
export function PlainInk({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <CardInkContext.Provider value={useCardInkFor(true, tone)}>{children}</CardInkContext.Provider>;
}

/** On a phone a card is a `tile`, two across, until it's opened, and then a `sheet` as wide as the panel. In the drawer of a wide window every card is a `strip`, open, side by side. */
type CardShape = 'tile' | 'sheet' | 'strip';

/** The space inside a card's edge. */
const CARD_PAD = space.md;
/** The least a card's header is tall. */
const CARD_HEAD = 30;

/** Where a card is and how it opens, given by the list it's in: everything on its frame but what the effect itself is. */
export type CardPlace = Pick<React.ComponentProps<typeof CardFrame>, 'number' | 'tone' | 'shape' | 'open' | 'onOpen' | 'summary' | 'handle' | 'style'>;

/** A card's frame: its number in the order, its name, its switch, and what's on it. */
export function CardFrame({
  title,
  detail,
  help,
  number,
  on,
  onToggle,
  tone,
  shape,
  open,
  onOpen,
  summary,
  handle,
  menu,
  style,
  children,
}: {
  title: string;
  /** Under the name: a plugin's maker. */
  detail?: string;
  /** Marks the name as having an explanation (src/core/termHelp.ts), once the card is open. */
  help?: TermId;
  /** Its place in the order the effects play in, while it's on. Left out where they have no order to change. */
  number?: number | null;
  on: boolean;
  onToggle: (on: boolean) => void;
  tone?: string;
  shape: CardShape;
  open?: boolean;
  /** Opens and shuts it, for a card that does. */
  onOpen?: () => void;
  /** What it's set to, read with its name while it's shut. */
  summary?: string;
  /** Wraps the name, for picking the card up (CardDrag.tsx). */
  handle?: (name: React.ReactNode, label: string) => React.ReactNode;
  /** Before the switch: a choice's pill, or a menu. */
  menu?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const card = useCardInkFor(on, tone);
  const note = useTermHelp(shape === 'tile' ? undefined : help, null, card.ink);
  // Half a phone fits "Compression" whole beside its number and switch only a little smaller.
  const nameSize = shape === 'tile' ? size.caption : size.small;
  const label = number ? `${title}, number ${number}` : title;
  const name = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: shape === 'tile' ? space.xs : space.xsm, minHeight: CARD_HEAD }}>
      {number !== undefined ? (
        // Kept while it's off, so its name doesn't move as it's switched.
        <View style={{ minWidth: 20, height: 20, borderRadius: radius.pill, backgroundColor: number ? card.mark : 'transparent', borderWidth: number ? 0 : 1, borderColor: card.mark, alignItems: 'center', justifyContent: 'center' }}>
          {number ? <Text style={{ color: card.onMark, fontSize: size.tiny, fontWeight: weight.bold, ...tabular }}>{number}</Text> : null}
        </View>
      ) : null}
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={shape === 'strip' ? 1 : 2} style={{ color: card.ink, fontSize: nameSize, lineHeight: nameSize * 1.2, fontWeight: weight.semibold }}>
          {title}
        </Text>
        {detail ? <Text numberOfLines={1} style={{ color: card.ink, fontSize: size.tiny }}>{detail}</Text> : null}
      </View>
      {shape === 'sheet' && onOpen ? <Icon name="chevron.up" size={12} color={card.ink} fallback="▴" /> : null}
    </View>
  );
  return (
    <CardInkContext.Provider value={card}>
      <View style={[{ borderRadius: radius.lg, backgroundColor: card.back, padding: CARD_PAD, gap: space.sm }, style]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: shape === 'tile' ? space.xs : space.xsm }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flexShrink: 1, flexGrow: shape === 'tile' ? 1 : 0 }}>
              {handle ? (
                handle(name, label)
              ) : onOpen ? (
                <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={open ? undefined : summary} accessibilityState={{ expanded: !!open }} onPress={onOpen} style={pressDim()}>
                  {name}
                </Pressable>
              ) : (
                name
              )}
            </View>
            {note.button ? <View style={{ marginLeft: space.xs }}>{note.button}</View> : null}
          </View>
          {menu}
          <CardSwitch label={title} on={on} onToggle={onToggle} />
        </View>
        {/* A strip can't grow for the explanation, so there it takes the place of what's on the card. */}
        {note.panel && shape === 'strip' ? <ScrollView style={{ flex: 1 }}>{note.panel}</ScrollView> : <>{note.panel}{children}</>}
      </View>
    </CardInkContext.Provider>
  );
}

/** A card's switch: drawn, since the system's is too wide to sit beside a name on half a phone. */
function CardSwitch({ label, on, onToggle }: { label: string; on: boolean; onToggle: (on: boolean) => void }) {
  const c = useColors();
  const card = useCardInk();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
      onPress={() => {
        tap();
        onToggle(!on);
      }}
      style={pressDim({ width: 40, height: 24, borderRadius: radius.pill, padding: space.xxs + stroke.line, backgroundColor: on ? card.mark : c.controlEdge, alignItems: on ? 'flex-end' : 'flex-start', cursor: 'pointer' })}
    >
      <View style={{ width: 18, height: 18, borderRadius: radius.pill, backgroundColor: on ? c.cap : c.surface }} />
    </Pressable>
  );
}

/** What an effect does to a sound (src/core/effectPictures.ts), `w` by `h`. */
export function CardPicture({ picture: p, w, h }: { picture: EffectPicture; w: number; h: number }) {
  const { mark } = useCardInk();
  if (w <= 0 || h <= 0) return <View style={{ height: h }} />;
  return (
    <Svg width={w} height={h} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {p.fill ? <Path d={p.fill} fill={mark} fillOpacity={0.14} /> : null}
      {p.faint ? <Path d={p.faint} fill="none" stroke={mark} strokeOpacity={p.faintness} strokeWidth={5} strokeLinecap="round" /> : null}
      {p.solid ? <Path d={p.solid} fill="none" stroke={mark} strokeWidth={5} strokeLinecap="round" /> : null}
      {p.dashed ? <Path d={p.dashed} fill="none" stroke={mark} strokeOpacity={0.75} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" /> : null}
      {p.line ? <Path d={p.line} fill="none" stroke={mark} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" /> : null}
    </Svg>
  );
}

/**
 * A card's settings while a knob on it turns: `shown` is what to draw, which follows the finger, and the change is
 * saved once it lets go. `controlsOf` says what `settings` has on its card (src/core/effectControls.ts).
 */
export function useCardControls<T>(saved: T, controlsOf: (settings: T) => EffectControls<T>, onChange: (next: T) => void) {
  const [draft, setDraft] = useState<T | null>(null);
  const latest = useRef({ saved, draft, controlsOf, onChange });
  latest.current = { saved, draft, controlsOf, onChange };
  const shown = draft ?? saved;
  const actions = useMemo(() => {
    const knob = (id: string) => {
      const { draft: d, saved: s, controlsOf: of } = latest.current;
      return of(d ?? s).knobs.find((k) => k.id === id);
    };
    const keep = (next: T | null) => {
      latest.current.draft = next;
      setDraft(next);
    };
    const save = (next: T | undefined) => {
      keep(null);
      if (next !== undefined) latest.current.onChange(next);
    };
    return {
      /** Shows `next` without saving it, for what's dragged and isn't a knob (an EQ's dot), and saves what's shown. */
      hold: (next: T) => keep(next),
      release: () => latest.current.draft !== null && save(latest.current.draft),
      move: (id: string, v: number) => keep(knob(id)?.set(v) ?? null),
      cancel: () => keep(null),
      turn: (id: string, v: number) => save(knob(id)?.set(v)),
      reset: (id: string) => save(knob(id)?.reset()),
      pick: (id: string, value: string) => save(latest.current.controlsOf(latest.current.saved).choices.find((ch) => ch.id === id)?.set(value)),
    };
  }, []);
  return { shown, controls: controlsOf(shown), ...actions };
}

export type CardTurns = Pick<ReturnType<typeof useCardControls>, 'move' | 'cancel' | 'turn' | 'reset' | 'pick'>;

const TYPING: Record<NonNullable<CardKnob<unknown>['typed']>, Typing> = { percent: typedPercent, db: typedDb, seconds: typedSeconds, ms: typedMs, loudness: typedLoudness };

/** How wide a knob is on a shut card, on an open one and in the drawer. */
export const DIAL = { tile: 56, sheet: 56, strip: 44 } as const;

/**
 * A knob on a card: a white cap in an arc of the card's ink, its name and what it's set to, which a tap types over
 * where it's a number. Turned as every knob is (`knobAfterDrag`): up or right for more, two quick taps back to where
 * the effect starts. `beside` puts the words at its right, on a shut card.
 */
export function Dial<T>({ knob: k, of, turns, diameter, beside, follows, onPress }: { knob: CardKnob<T>; /** The effect it's on, read before its name. */ of: string; turns: CardTurns; diameter: number; beside?: boolean; /** A line over the song sets it (src/core/lines.ts), so it doesn't turn. */ follows?: boolean; /** A tap on its words, where that opens the card. */ onPress?: () => void }) {
  const card = useCardInk();
  const bubble = useReadoutSize();
  const span = k.max - k.min || 1;
  const at = (v: number) => (v - k.min) / span;
  const valueAt = (p: number) => k.min + p * span;
  const still = !!follows || !!k.off;
  const touch = useFaderTouch({
    label: `${of}, ${k.label}`,
    value: at(k.value),
    rest: at(k.from),
    follows: still,
    shown: (p) => k.shown(valueAt(p)),
    moved: knobAfterDrag,
    onMove: (p) => turns.move(k.id, valueAt(p)),
    onCancel: turns.cancel,
    onReset: () => turns.reset(k.id),
    onDone: (p) => turns.turn(k.id, valueAt(p)),
  });
  // The mock's proportions: an arc 9 wide on a knob 80 across, around a cap 42 across.
  const s = diameter / 80;
  const center = diameter / 2;
  const r = 33 * s;
  const angle = (knobAngle(touch.value) * Math.PI) / 180;
  const along = (d: number) => `${(center + d * s * Math.sin(angle)).toFixed(2)} ${(center - d * s * Math.cos(angle)).toFixed(2)}`;
  const value = follows ? 'Follows a line' : (k.short ?? k.shown)(valueAt(touch.value));
  const text = { color: card.ink, fontSize: beside ? size.small : size.caption, fontWeight: weight.semibold, ...tabular } as const;
  const typing = k.typed && !onPress ? TYPING[k.typed] : null;
  const readout = typing ? (
    <TypedReadout
      shown={value}
      initial={typing.initial(valueAt(touch.value))}
      unit={typing.unit}
      label={`${of}, ${k.label}`}
      hint={typing.hint}
      example={typing.example}
      disabled={still}
      onCommit={(n) => turns.turn(k.id, clampTyped(typing.toValue(n), k.min, k.max))}
      textStyle={{ ...text, textDecorationColor: card.ink }}
    />
  ) : (
    <Text accessible={false} numberOfLines={beside ? 2 : 1} adjustsFontSizeToFit={!beside} minimumFontScale={0.75} style={text}>
      {value}
    </Text>
  );
  const name = (
    <Text accessible={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: card.ink, fontSize: size.tiny, fontWeight: weight.medium }}>
      {k.label}
    </Text>
  );
  const dial = (
    <View {...touch.props} hitSlop={4} style={{ width: diameter, height: Math.round(diameter * 0.95), opacity: still ? 0.5 : 1, cursor: 'grab' as never }}>
      <Svg width={diameter} height={diameter} pointerEvents="none">
        <Path d={knobArc(0, 1, r, center)} stroke={card.mark} strokeOpacity={0.2} strokeWidth={9 * s} strokeLinecap="round" fill="none" />
        <Path d={knobArc(at(k.from), touch.value, r, center) || `M${along(33)} h0.01`} stroke={card.mark} strokeWidth={9 * s} strokeLinecap="round" fill="none" />
        <Circle cx={center} cy={center} r={21 * s} fill={card.cap} />
        <Path d={`M${along(9)} L${along(17)}`} stroke={card.capInk} strokeWidth={5.5 * s} strokeLinecap="round" fill="none" />
      </Svg>
      {touch.dragging ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: diameter + 4, left: center - bubble.half * 1.5, width: 3 * bubble.half, alignItems: 'center', zIndex: 2 }}>
          <ReadoutBubble text={k.shown(valueAt(touch.value))} />
        </View>
      ) : null}
    </View>
  );
  if (beside)
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {dial}
        <Pressable accessible={false} importantForAccessibility="no" onPress={onPress} style={{ flex: 1, alignSelf: 'stretch', justifyContent: 'center', gap: space.xxs }}>
          {readout}
          {name}
        </Pressable>
      </View>
    );
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: 'center', zIndex: touch.dragging ? 2 : 0 }}>
      {dial}
      {name}
      {readout}
    </View>
  );
}

/** A card's knobs in a row. `slots` keeps room for ones that come and go (an EQ band's Width), so the rest stay put. */
export function Dials<T>({ knobs, slots, of, turns, diameter, follows }: { knobs: CardKnob<T>[]; slots?: number; of: string; turns: CardTurns; diameter: number; follows?: (k: CardKnob<T>) => boolean }) {
  const wide = useWideScale();
  return (
    <View style={{ flexDirection: 'row', gap: space.xs }}>
      {knobs.map((k) => (
        <Dial key={k.id} knob={k} of={of} turns={turns} diameter={Math.round(diameter * wide)} follows={follows?.(k)} />
      ))}
      {Array.from({ length: Math.max(0, (slots ?? 0) - knobs.length) }, (_, i) => (
        <View key={`slot${i}`} style={{ flex: 1 }} />
      ))}
    </View>
  );
}

/** A choice on an open card: its name, and the options as segments, or where they have headings, the headings as segments and the options under the shown one as pills. */
export function CardChoiceRow<T>({ choice: ch, turns }: { choice: CardChoice<T>; turns: CardTurns }) {
  const card = useCardInk();
  const note = useNoteHelp(ch.about ? ch.label : undefined, ch.about, null, card.ink);
  const headings = [...new Set(ch.options.flatMap((o) => o.under ?? []))];
  const pickedUnder = ch.options.find((o) => o.value === ch.value)?.under;
  const [under, setUnder] = useState<{ of: string; shown: string } | null>(null);
  // The heading looked at stays until another sound is picked, here or elsewhere (Undo, a starting sound).
  const shownUnder = under && under.of === ch.value ? under.shown : pickedUnder;
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: ch.about ? 22 : undefined }}>
        <Text style={{ color: card.ink, fontSize: size.caption, fontWeight: weight.medium }}>{ch.label}</Text>
        {note.button}
      </View>
      {note.panel}
      {headings.length > 0 ? (
        <>
          <Segmented fit inks={card.segments} options={headings.map((h) => ({ value: h, label: h }))} value={shownUnder ?? headings[0]} onChange={(h) => setUnder({ of: ch.value, shown: h })} />
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm, paddingTop: space.xs }}>
            {ch.options.filter((o) => o.under === shownUnder).map((o) => (
              <CardPill key={o.value} title={o.label} on={o.value === ch.value} onPress={() => turns.pick(ch.id, o.value)} />
            ))}
          </View>
        </>
      ) : (
        <Segmented fit inks={card.segments} options={ch.options} value={ch.value} onChange={(v) => turns.pick(ch.id, v)} />
      )}
    </View>
  );
}

/** A small button on a card: washed in its ink, or filled with it while it's `on`. */
export function CardPill({ title, icon, on, disabled, label, onPress }: { title: string; icon?: React.ComponentProps<typeof Icon>['name']; on?: boolean; disabled?: boolean; label?: string; onPress: () => void }) {
  const card = useCardInk();
  const ink = on ? card.segments.on : card.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ selected: on, disabled: !!disabled }}
      disabled={disabled}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 32, paddingHorizontal: space.md, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, backgroundColor: on ? card.segments.piece : card.wash, cursor: 'pointer', opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
    >
      {icon ? <Icon name={icon} size={13} color={ink} /> : null}
      <Text style={{ color: ink, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
  );
}

/** The same choice as a small menu, for a card in the drawer: beside its switch (`bare`), or with its name in the column at its side. */
export function CardChoiceMenu<T>({ choice: ch, of, turns, bare }: { choice: CardChoice<T>; of: string; turns: CardTurns; bare?: boolean }) {
  const card = useCardInk();
  const picked = ch.options.find((o) => o.value === ch.value)?.label ?? '';
  const headings = [...new Set(ch.options.flatMap((o) => o.under ?? []))];
  const item = (o: (typeof ch.options)[number]) => ({ title: o.label, checked: o.value === ch.value, onPress: () => turns.pick(ch.id, o.value) });
  const items = headings.length > 0 ? headings.map((h) => ({ title: h, onPress: () => {}, items: ch.options.filter((o) => o.under === h).map(item) })) : ch.options.map(item);
  return (
    <MoreMenu
      label={`${of}, ${ch.label}: ${picked}`}
      title={ch.label}
      message={ch.about}
      items={items}
      trigger={(open) => (
        <Pressable accessibilityRole="button" accessibilityLabel={`${of}, ${ch.label}: ${picked}`} hitSlop={4} onPress={open} style={pressDim({ gap: space.xxs, cursor: 'pointer' })}>
          {bare ? null : <Text numberOfLines={1} style={{ color: card.ink, fontSize: size.tiny, fontWeight: weight.medium }}>{ch.label}</Text>}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, height: 26, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: card.wash, alignSelf: 'flex-start' }}>
            <Text numberOfLines={1} style={{ color: card.ink, fontSize: size.caption, fontWeight: weight.semibold }}>{picked}</Text>
            <Icon name="chevron.down" size={10} color={card.ink} fallback="▾" />
          </View>
        </Pressable>
      )}
    />
  );
}
