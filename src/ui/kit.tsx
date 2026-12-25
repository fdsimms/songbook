import { SymbolView, type SFSymbol } from 'expo-symbols';
import * as Haptics from 'expo-haptics';
import React, { forwardRef, useContext, useEffect, useRef, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  ActivityIndicator,
  PanResponder,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Switch as NativeSwitch,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type SwitchProps,
  type TextInputProps,
  type TextStyle,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { type Colors, dim, PaneContext, radius, shadow, size, space, stroke, tabular, tracking, useColors, useWideScale, weight } from './theme';
import { crossedDetent } from '../core/detents';
import { fixedInSettingsApp } from '../core/failure';
import { mayTick } from '../core/faderTouch';
import { useAnnounced } from './announce';
import { appear, disappear, duration, ease } from './motion';
import { useHover } from './useHover';
import { useNameInput } from './useNameInput';
import { usePressRepeat } from './usePressRepeat';
import { useScrollHold } from './song/ScrollHold';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTextEditing } from '../state/textEditing';

/** The shared pieces every screen is built from. */

/**
 * A light tick, for a control that changes a value in place (a switch, a segment, a stepper, a chip,
 * a drag's detent) and for starting or stopping a recording. Not for buttons, rows, menus or
 * navigation: when everything buzzes, nothing does.
 */
export function tap(): void {
  if (Platform.OS === 'ios') void Haptics.selectionAsync();
}

/** The phone's own "done" tap, two quick knocks: a right answer or a finished step in ear training. */
export function success(): void {
  if (Platform.OS === 'ios') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}

/** An SF Symbol; on the web preview, `fallback` (a plain character) stands in, or nothing. */
/**
 * Where in the pressed view a press landed. The web's click carries no locationX/Y, only the mouse
 * event's offset in the view, so that's the fallback. NaN when neither is there.
 */
export function pressPosition(e: GestureResponderEvent): { x: number; y: number } {
  const n = e.nativeEvent as GestureResponderEvent['nativeEvent'] & { offsetX?: number; offsetY?: number };
  return {
    x: Number.isFinite(n.locationX) ? n.locationX : n.offsetX ?? NaN,
    y: Number.isFinite(n.locationY) ? n.locationY : n.offsetY ?? NaN,
  };
}

/**
 * When the finger (or the mouse) made a press, in milliseconds, to tell a double tap by. Not when the press is
 * handled: what the first tap draws can hold the second one up until it reads as a tap of its own.
 */
export function pressTime(e: GestureResponderEvent): number {
  const n = e.nativeEvent as { timestamp?: number; timeStamp?: number };
  return n.timestamp ?? n.timeStamp ?? Date.now();
}

export function Icon({ name, color, size: s = 20, fallback }: { name: SFSymbol; color?: string; size?: number; fallback?: string }) {
  const c = useColors();
  return (
    <SymbolView
      name={name}
      size={s}
      tintColor={color ?? c.ink}
      fallback={fallback ? <Text style={{ color: color ?? c.ink, fontSize: s * 0.8, width: s, textAlign: 'center' }}>{fallback}</Text> : null}
    />
  );
}

/** How long what a control started may take, in milliseconds, before its spinner shows. Done sooner than this, the icon would only blink. */
const SPINNER_AFTER = 150;
/** How wide and tall iOS draws a small spinner. */
const SPINNER = 20;

/**
 * What a control draws while the work it started goes on: its own icon (or its words, when it has no icon) with a spinner in
 * exactly their place, so nothing changes size or moves. A small icon's spinner is drawn smaller, clear of the words beside it.
 * Drawn only while it's busy: the wait before the spinner starts then.
 */
export function BusyMark({ color, children }: { color?: string; children: React.ReactNode }) {
  const c = useColors();
  const [shown, setShown] = useState(false);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const t = setTimeout(() => setShown(true), SPINNER_AFTER);
    return () => clearTimeout(t);
  }, []);
  return (
    <View
      onLayout={(e) => setScale(Math.min(1, Math.max(0.7, Math.max(e.nativeEvent.layout.width, e.nativeEvent.layout.height) / SPINNER)))}
      style={{ alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ alignItems: 'center', justifyContent: 'center', opacity: shown ? 0 : 1 }}>{children}</View>
      {shown ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={color ?? c.ink} size="small" style={{ transform: [{ scale }] }} />
        </View>
      ) : null}
    </View>
  );
}

/** What's going on, said after a small spinner ("Listening to the beatbox"). The spinner takes no more height than the words, so what's said next sits where this did. */
export function Waiting({ text, small, color }: { text: string; small?: boolean; color?: string }) {
  const c = useColors();
  const ink = color ?? c.inkSoft;
  const words = small ? size.small : size.body;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ width: SPINNER, height: words, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={ink} size="small" />
      </View>
      <Text style={{ flexShrink: 1, color: ink, fontSize: words }}>{text}</Text>
    </View>
  );
}

/**
 * A small heading over a group of things (a panel's kind, "Plays on this track"), in sentence case. `caps` sets it in
 * spaced capitals, which only the Settings-style `Group` does, as iOS Settings heads its groups.
 */
export function Label({ children, style, caps }: { children: React.ReactNode; style?: StyleProp<TextStyle>; caps?: boolean }) {
  const c = useColors();
  return <Text style={[{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }, caps ? { textTransform: 'uppercase', letterSpacing: tracking.caps } : null, style]}>{children}</Text>;
}

export function Body({ children, soft, style, numberOfLines }: { children: React.ReactNode; soft?: boolean; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const c = useColors();
  return (
    <Text numberOfLines={numberOfLines} style={[{ color: soft ? c.inkSoft : c.ink, fontSize: size.body }, style]}>
      {children}
    </Text>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'record';

/** How tall a `small` button is, and how wide one that's only an icon is: a phone's toolbar works out how many fit from it (src/core/clipButtons.ts). */
export const SMALL_BUTTON = 34;

export function Button({
  title,
  icon,
  onPress,
  kind = 'secondary',
  disabled,
  busy,
  waiting,
  small,
  style,
  accessibilityLabel,
  onLongPress,
  on,
}: {
  title?: string;
  icon?: SFSymbol;
  onPress: () => void;
  /**
   * A button that turns something on and off (Loop, Snap, AirPlay): washed in the accent while it's on. Its title stays
   * the same either way ("Loop", not "Stop loop"), the way a switch's label does.
   */
  on?: boolean;
  /** Press and hold, for a menu of more ways to use the button. */
  onLongPress?: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  /** What it started is still going on: a spinner in its icon's place, or over its title when it has no icon, and it can't be pressed again. */
  busy?: boolean;
  /** The same spinner on a button that can still be pressed: Record, while the last recording is saved. */
  waiting?: boolean;
  /** A shorter button with smaller text, for a toolbar. */
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const bg = on ? c.accentSoft : { primary: c.accent, secondary: c.fill, ghost: 'transparent', danger: c.fill, record: c.record }[kind];
  const fg = on ? c.accent : { primary: c.onAccent, secondary: c.ink, ghost: c.accent, danger: c.danger, record: c.onRecord }[kind];
  const hover = useHover();
  const lit = hover.hovered && !disabled && !busy;
  const solid = !on && (kind === 'primary' || kind === 'record');
  const spins = busy || waiting;
  // The web preview has no symbols to draw, so a button with an icon is only its title there.
  const mark = icon && Platform.OS !== 'web' ? <Icon name={icon} color={fg} size={small ? 14 : 18} /> : null;
  const words = title ? <Text style={{ color: fg, fontSize: small ? size.small : size.body, fontWeight: weight.semibold }}>{title}</Text> : null;
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ selected: on, disabled: !!(disabled || busy), busy: spins }}
      disabled={disabled || busy}
      onLongPress={onLongPress}
      // VoiceOver can't touch and hold, so the menu is one of the button's actions there.
      accessibilityActions={onLongPress ? [{ name: 'longpress' }] : undefined}
      onAccessibilityAction={onLongPress ? (e) => e.nativeEvent.actionName === 'longpress' && onLongPress() : undefined}
      // Only starting or stopping a recording taps back: a buzz on every button stops meaning anything.
      // Switches, segments, steppers and chips keep theirs, since they change a value in place.
      onPress={() => {
        if (kind === 'record') tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: small ? SMALL_BUTTON : 44,
          // The icon alone is a circle (AirPlay and the Tracks tab's toolbar on a phone), the same size as `MoreMenu`'s beside it.
          ...(title ? { paddingHorizontal: small ? space.md : space.lg } : { width: small ? SMALL_BUTTON : 44 }),
          borderRadius: radius.pill,
          backgroundColor: lit && !solid ? (kind === 'ghost' ? c.hoverWash : c.hover) : bg,
          cursor: 'pointer',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: small ? space.xsm : space.sm,
          opacity: disabled ? dim.disabled : pressed ? dim.pressed : lit && solid ? 0.88 : 1,
          transform: [{ scale: pressed && !disabled ? dim.squeeze : 1 }],
        },
        style,
      ]}
    >
      {spins && mark ? <BusyMark color={fg}>{mark}</BusyMark> : mark}
      {spins && !mark ? <BusyMark color={fg}>{words}</BusyMark> : words}
    </Pressable>
  );
}

/** A round icon button, for the transport and row actions. */
export function IconButton({
  icon,
  onPress,
  label,
  color,
  background,
  diameter: phoneDiameter = 44,
  disabled,
  busy,
  fallback,
  on,
  square,
  pill,
  hitSlop = 6,
  children,
}: {
  icon?: SFSymbol;
  onPress: () => void;
  label: string;
  color?: string;
  background?: string;
  diameter?: number;
  disabled?: boolean;
  /** What it started is still going on: a spinner in its icon's place, and it can't be pressed again. */
  busy?: boolean;
  fallback?: string;
  /** Something it turns on is on (the metronome): the icon in the accent, the same fill as off, so it never reads as another kind of button. */
  on?: boolean;
  /** A rounded square instead of a circle, for a toolbar of tools (the desk's). */
  square?: boolean;
  /** Wider than it's tall, with round ends: the one that matters most in its row (the desk's Play). */
  pill?: boolean;
  hitSlop?: number;
  /** Drawn in place of the icon, for a face no symbol has (the text size "A", "A/B"). */
  children?: React.ReactNode;
}) {
  const c = useColors();
  const diameter = Math.round(phoneDiameter * useWideScale());
  const hover = useHover();
  const ink = on ? c.accent : (color ?? c.ink);
  const face = children ?? (icon ? <Icon name={icon} color={ink} size={diameter * (square ? 0.53 : 0.45)} fallback={fallback} /> : null);
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled: !!(disabled || busy), busy }}
      disabled={disabled || busy}
      hitSlop={hitSlop}
      onPress={onPress}
      style={({ pressed }) => ({
        width: pill ? Math.round(diameter * 1.8) : diameter,
        height: diameter,
        borderRadius: square ? radius.xs : diameter / 2,
        backgroundColor: background ?? (hover.hovered && !disabled && !busy ? c.hoverWash : 'transparent'),
        cursor: 'pointer',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1,
      })}
    >
      {busy ? <BusyMark color={ink}>{face}</BusyMark> : face}
    </Pressable>
  );
}

/** One of a stepper's buttons. With `repeat` it goes on while it's held (`usePressRepeat`). */
export interface StepButton {
  title: string;
  onPress: () => void;
  label: string;
  repeat?: boolean;
}

/**
 * A value with a stepper under it that moves it in steps (a clip's position, the playback speed): the
 * buttons sit side by side in one rounded group, smaller than a full button, so several rows fit a panel.
 */
export function NudgeRow({ label, value, buttons, disabled, inline }: { label: string; value: string; buttons: StepButton[]; disabled?: boolean; /** One row, as Settings' rows are: the name and its value at the left, a small stepper at the right (a form, such as Song details). */ inline?: boolean }) {
  const c = useColors();
  if (inline) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 }}>
        <View style={{ flex: 1, gap: space.xxs }}>
          <Text style={{ color: c.ink, fontSize: size.body }}>{label}</Text>
          <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>{value}</Text>
        </View>
        <Stepper compact buttons={buttons} disabled={disabled} />
      </View>
    );
  }
  return (
    <View style={{ gap: space.xsm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Label>{label}</Label>
        <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{value}</Text>
      </View>
      <Stepper buttons={buttons} disabled={disabled} />
    </View>
  );
}

/**
 * Buttons side by side in one rounded group, for moving a value in steps. `compact` sizes it for the
 * end of a row, and `tight` narrows a compact one's buttons for a row with little room to spare;
 * `disabled` greys it out (a change that couldn't be heard until the next Play).
 */
export function Stepper({ buttons, compact, tight, short, disabled }: { buttons: StepButton[]; compact?: boolean; tight?: boolean; /** Buttons 24 points tall instead of 34, for a row only 28 tall (the ruler's corner). */ short?: boolean; disabled?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.fill, borderRadius: radius.sm, overflow: 'hidden', opacity: disabled ? dim.disabled : 1 }}>
      {buttons.map((b, i) => (
        <StepperButton key={b.title} button={b} first={i === 0} compact={compact} tight={tight} short={short} disabled={disabled} />
      ))}
    </View>
  );
}

function StepperButton({ button: b, first, compact, tight, short, disabled }: { button: StepButton; first: boolean; compact?: boolean; tight?: boolean; short?: boolean; disabled?: boolean }) {
  const c = useColors();
  const hover = useHover();
  const repeat = usePressRepeat(b.repeat && !disabled ? b.onPress : null);
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={b.label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPressIn={repeat.start}
      onPressOut={repeat.stop}
      onPress={() => {
        if (repeat.held()) return;
        tap();
        b.onPress();
      }}
      style={({ pressed }) => ({
        flex: compact ? undefined : 1,
        minWidth: compact ? (tight ? 36 : 48) : undefined,
        minHeight: short ? 24 : compact ? 34 : 38,
        alignItems: 'center',
        justifyContent: 'center',
        borderLeftWidth: first ? 0 : 1,
        borderLeftColor: c.border,
        backgroundColor: pressed ? c.border : hover.hovered && !disabled ? c.hover : 'transparent',
        cursor: 'pointer',
      })}
    >
      <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{b.title}</Text>
    </Pressable>
  );
}

/** The top of a panel (a clip's, a track's): what kind of thing it is, its name, and a close button. */
export function PanelHeader({ kind, title, onRename, onClose, closeLabel = 'Close', mark, menu, tile }: { kind: string; title?: string; /** Makes the title a field, so tapping it renames what the panel is about; give the header a `key` of that. */ onRename?: (name: string) => void; onClose: () => void; closeLabel?: string; /** Beside the kind: `useTermHelp`'s button, for a kind that has an explanation. */ mark?: React.ReactNode; /** A button before Close, such as a `MoreMenu` of the panel's actions. */ menu?: React.ReactNode; /** Before the name: a track's tile. */ tile?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      {tile}
      <View style={{ flex: 1, gap: space.xxs, paddingLeft: tile ? space.xs : 0 }}>
        {mark ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Label>{kind}</Label>
            {mark}
          </View>
        ) : (
          <Label>{kind}</Label>
        )}
        {title !== undefined && onRename ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
            <TitleInput title={title} onRename={onRename} />
            <Icon name="pencil" size={14} color={c.inkFaint} fallback="✎" />
          </View>
        ) : title ? (
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
            {title}
          </Text>
        ) : null}
      </View>
      {menu}
      <IconButton icon="xmark.circle.fill" label={closeLabel} color={c.inkFaint} diameter={36} onPress={onClose} fallback="×" />
    </View>
  );
}

/** A panel's title as a field (`useNameInput`: a blank name is never saved). */
function TitleInput({ title, onRename }: { title: string; onRename: (name: string) => void }) {
  const c = useColors();
  return <TextInput accessibilityLabel="Name" {...useNameInput(title, onRename)} style={{ flex: 1, minWidth: 0, padding: 0, color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }} />;
}

/** An on/off switch, the same everywhere: in the song's color on a song's screens. */
// react-native-web draws the on thumb in its own teal unless given activeThumbColor, which SwitchProps doesn't type.
const webThumb = (color: string) => (Platform.OS === 'web' ? ({ activeThumbColor: color } as object) : {});

/**
 * The native switch grabs a touch that starts on it, so a swipe to scroll the page that happens to
 * start on one flips it. The switch is drawn but takes no touches; a Pressable around it toggles on a
 * tap, and a Pressable lets go of the touch when the page scrolls.
 */
export function Switch({ value, onValueChange, disabled, busy, accessibilityLabel, style, testID, onBlock, ...rest }: SwitchProps & { /** What turning it started is still going on: a spinner in its place. */ busy?: boolean; /** On a block in a track's color (EffectParts.tsx), where the accent wouldn't show: the block's ink while it's on. */ onBlock?: boolean }) {
  const c = useColors();
  const drawn = (
    <NativeSwitch
      trackColor={{ false: c.controlEdge, true: onBlock ? c.onTrack : c.switchOn }}
      ios_backgroundColor={c.controlEdge}
      thumbColor={Platform.OS === 'ios' ? undefined : c.surface}
      {...webThumb(onBlock ? c.onColor : c.surface)}
      {...rest}
      value={value}
      disabled={disabled}
      style={style}
    />
  );
  return (
    <Pressable
      onPress={() => onValueChange?.(!value)}
      disabled={disabled || busy}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: !!value, disabled: !!(disabled || busy), busy }}
      testID={testID}
    >
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {busy ? <BusyMark color={c.inkSoft}>{drawn}</BusyMark> : drawn}
      </View>
    </Pressable>
  );
}

/**
 * A panel's contents (a track's, an effect's, a section's): a card where it stands on its own, and plain inside
 * the dock under the timeline, which is already the panel's frame, so the controls aren't boxed twice.
 */
export function PanelBody({ children }: { children: React.ReactNode }) {
  const docked = useContext(PaneContext);
  if (docked) return <View style={{ gap: space.lg }}>{children}</View>;
  return <Card style={{ padding: space.lg, gap: space.lg }}>{children}</Card>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{ backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const c = useColors();
  return <View style={{ height: 1, backgroundColor: c.border, marginLeft: inset }} />;
}

/**
 * A multiline box inside a scrolling page. The box takes the tap itself, so iOS puts the cursor where the
 * finger landed: focusing it from code puts the cursor at the end and scrolls the page down to it.
 * `rejectResponderTermination={false}` lets a swipe that starts on the box scroll the page without
 * focusing it (React Native's default on iOS counts the lifted finger as a press), and it grows with its
 * text instead of scrolling by itself, so it never holds on to that swipe.
 */
export const TapToFocusInput = forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { textShortcuts?: boolean }>(function TapToFocusInput(
  { onFocus, onBlur, textShortcuts = true, ...input },
  ref,
) {
  // Atom's text shortcuts with one selection (src/state/textEditing.ts), unless the box brings its own, as the lyrics do.
  const shortcuts = textShortcuts && input.value !== undefined;
  const editing = useTextEditing({ value: input.value ?? '', onChangeText: input.onChangeText, onSelectionChange: input.onSelectionChange, selection: input.selection, multi: false });
  return (
    <TextInput
      {...input}
      {...(shortcuts ? { onChangeText: editing.input.onChangeText, onSelectionChange: editing.input.onSelectionChange, selection: editing.input.selection } : null)}
      ref={ref}
      scrollEnabled={false}
      rejectResponderTermination={false}
      onFocus={(e) => {
        if (shortcuts) editing.input.onFocus();
        onFocus?.(e);
      }}
      onBlur={(e) => {
        if (shortcuts) editing.input.onBlur();
        onBlur?.(e);
      }}
    />
  );
});

/** A labeled text field. `optional` adds "(optional)" to the label. */
export function Field({
  label,
  optional,
  style,
  inputRef,
  ...input
}: TextInputProps & { label: string; optional?: boolean; style?: StyleProp<ViewStyle>; /** The box itself, to put the cursor in it from elsewhere. */ inputRef?: React.Ref<React.ComponentRef<typeof TextInput>> }) {
  const c = useColors();
  const Input = input.multiline ? TapToFocusInput : TextInput;
  return (
    <View style={[{ gap: space.xs }, style]}>
      <Label>
        {label}
        {optional ? ' (optional)' : ''}
      </Label>
      <Input
        placeholderTextColor={c.inkFaint}
        accessibilityLabel={label}
        {...input}
        ref={inputRef}
        style={{
          color: c.ink,
          fontSize: size.body,
          backgroundColor: c.surface,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: radius.sm,
          paddingHorizontal: space.md,
          paddingVertical: space.smd,
          minHeight: 44,
        }}
      />
    </View>
  );
}

/**
 * A row of choices where one is picked: iOS's segmented control. The picked choice is a raised piece that slides to the
 * one tapped. `tabs` is for a song's own tabs, with larger labels; `disabled` keeps the picked one and greys the rest out.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  fit,
  snug,
  compact,
  disabled,
  busy,
  tabs,
  inks,
  height,
}: {
  options: { value: T; label: string }[];
  /** The one picked; null while that's still being read, which draws none of them as picked. */
  value: T | null;
  onChange: (v: T) => void;
  /** The one picked and not in place yet (a song Apple Music is still starting): a spinner over its label. */
  busy?: T | null;
  /** Each label on one line, shrinking a little to fit, for many short choices in a narrow row (Distortion's six kinds). */
  fit?: boolean;
  /** Each choice as wide as its label and an equal share of what's left, for a short word beside longer ones where thirds would cut them. */
  snug?: boolean;
  /** As wide as its labels and a little shorter, to sit in a row beside other controls (the desk toolbar's Takes and Tracks). */
  compact?: boolean;
  disabled?: boolean;
  tabs?: boolean;
  /** Its colors where the page's wouldn't do, on an effect's card (src/ui/song/EffectCardParts.tsx) and for a song's tabs: behind the choices, the picked one, and the text on each. */
  inks?: SegmentInks;
  /** Each choice's height, where the row it sits in sets it (the song's header, the desk's toolbar). */
  height?: number;
}) {
  const c = useColors();
  const [boxes, setBoxes] = useState<Partial<Record<T, { x: number; width: number }>>>({});
  const picked = value === null ? undefined : boxes[value];
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const shown = useRef<T | null>(null);
  React.useEffect(() => {
    if (!picked) return;
    // Slides only when the choice changed; a new width for the same choice (the window resized) puts it in place.
    if (shown.current === value) {
      x.value = picked.x;
      w.value = picked.width;
    } else {
      const first = shown.current === null;
      x.value = first ? picked.x : withTiming(picked.x, { duration: duration.quick, easing: ease });
      w.value = first ? picked.width : withTiming(picked.width, { duration: duration.quick, easing: ease });
      shown.current = value;
    }
  }, [picked?.x, picked?.width, value]);
  const piece = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], width: w.value }));
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', alignSelf: compact ? 'center' : undefined, backgroundColor: inks?.track ?? c.fill, borderRadius: radius.sm, padding: space.xxs }}
    >
      {picked ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', top: space.xxs, bottom: space.xxs, left: 0, borderRadius: radius.xs, backgroundColor: inks?.piece ?? c.raised, ...shadow.knob }, piece]}
        />
      ) : null}
      {options.map((o) => (
        <Segment
          key={o.value}
          label={o.label}
          on={o.value === value}
          tabs={tabs}
          inks={inks}
          fit={fit}
          snug={snug}
          compact={compact}
          height={height}
          disabled={disabled && o.value !== value}
          busy={busy === o.value}
          onLayout={(e) => {
            const { x: left, width } = e.nativeEvent.layout;
            setBoxes((b) => (b[o.value]?.x === left && b[o.value]?.width === width ? b : { ...b, [o.value]: { x: left, width } }));
          }}
          onPress={() => {
            if (o.value !== value) tap();
            onChange(o.value);
          }}
        />
      ))}
    </View>
  );
}

/** A segmented control's colors on something that isn't the page. */
export interface SegmentInks {
  track: string;
  piece: string;
  on: string;
  off: string;
}

function Segment({ label, on, tabs, inks, fit, snug, compact, height, disabled, busy, onLayout, onPress }: { label: string; on: boolean; busy?: boolean; tabs?: boolean; inks?: SegmentInks; fit?: boolean; snug?: boolean; compact?: boolean; height?: number; disabled?: boolean; onLayout: ViewProps['onLayout']; onPress: () => void }) {
  const c = useColors();
  const hover = useHover();
  const ink = on ? inks?.on ?? c.ink : inks?.off ?? c.inkSoft;
  const words = (
    <Text numberOfLines={fit ? 1 : undefined} adjustsFontSizeToFit={fit} minimumFontScale={0.7} style={{ color: ink, fontSize: tabs ? size.callout : size.small, fontWeight: on ? weight.semibold : weight.medium }}>
      {label}
    </Text>
  );
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="tab"
      accessibilityState={{ selected: on, disabled: !!disabled, busy }}
      disabled={disabled}
      onLayout={onLayout}
      onPress={onPress}
      style={({ pressed }) => ({
        // On a card, as wide as its label needs and then a share of what's left, so "By what it took off" isn't cut beside "By hand".
        ...(snug || (inks && !tabs) ? { flexGrow: 1, flexShrink: 1 } : { flex: compact ? undefined : 1 }),
        minHeight: height ?? (compact ? 30 : 34),
        paddingHorizontal: compact || height ? space.md : undefined,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius.xs,
        backgroundColor: !on && hover.hovered && !disabled ? c.hoverWash : 'transparent',
        cursor: 'pointer',
        opacity: disabled ? dim.disabled : pressed && !on ? dim.pressed : 1,
      })}
    >
      {busy ? <BusyMark color={ink}>{words}</BusyMark> : words}
    </Pressable>
  );
}

/**
 * A row of small choices that scrolls sideways when there are many, or with `wrap` goes onto more lines
 * instead, for a few choices that should all be seen at once. A `marked` one gets a dot after its title,
 * for a choice that's in use (a line that's on).
 */
export function Chips<T extends string | number>({
  options,
  value,
  onPick,
  label,
  disabled,
  busy,
  wrap,
}: {
  options: { value: T; title: string; marked?: boolean }[];
  value: T | null;
  onPick: (v: T) => void;
  label: (title: string) => string;
  disabled?: boolean;
  /** The one picked and still being put on: a spinner over its title. */
  busy?: T | null;
  wrap?: boolean;
}) {
  const c = useColors();
  const chips = options.map((o) => {
    const on = o.value === value;
    const words = <Text style={{ color: on ? c.onAccent : c.ink, fontSize: size.small, fontWeight: weight.medium }}>{o.title}</Text>;
    return (
      <Capsule
        key={String(o.value)}
        on={on}
        busy={busy === o.value}
        small
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={o.marked ? `${label(o.title)}, in use` : label(o.title)}
        onPress={() => {
          tap();
          onPick(o.value);
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          {busy === o.value ? <BusyMark color={on ? c.onAccent : c.ink}>{words}</BusyMark> : words}
          {o.marked ? <View style={{ width: 6, height: 6, borderRadius: radius.pill, backgroundColor: on ? c.onAccent : c.accent }} /> : null}
        </View>
      </Capsule>
    );
  });
  return wrap ? (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>{chips}</View>
  ) : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
      {chips}
    </ScrollView>
  );
}

/** How far a finger moves, in points, before a touch on a slider counts as a slide and not a tap. */
const SLIDE_SLOP = 4;

/** A horizontal slider from `min` to `max`. Reports while dragging and once when let go. */
export function Slider({
  value,
  min = 0,
  max = 1,
  onChange,
  onDone,
  label,
  color,
  disabled,
  resetTo,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  onDone?: (v: number) => void;
  label: string;
  color?: string;
  /** Shown faded and not moved, for a value something else sets for now (a pan line, src/core/lines.ts). */
  disabled?: boolean;
  /** Where two quick taps put it back to (a volume's 0 dB, a send's none). Without it a double tap is two taps. */
  resetTo?: number;
}) {
  const c = useColors();
  const [width, setWidth] = useState(1);
  const lastTap = useRef(0);
  const startValue = useRef(value);
  // What it was set to before this touch, and whether the touch has moved it yet.
  const before = useRef(value);
  const sliding = useRef(false);
  // Where the slide last had it, and when it last ticked, for a tick as it passes `resetTo`.
  const at = useRef(value);
  const lastTick = useRef(0);
  const latest = useRef({ value, width, onChange, onDone, min, max, resetTo });
  latest.current = { value, width, onChange, onDone, min, max, resetTo };
  // Once a touch has become a slide, the page (and a timeline or mixer around it) is held still, so a
  // finger drifting up or down mid-slide doesn't scroll it (ScrollHold.tsx). Not held before then, so a
  // scroll that starts on a slider still scrolls.
  const holdDown = useScrollHold('down');
  const holdAcross = useScrollHold('across');
  const holdScroll = (held: boolean) => {
    holdDown(held);
    holdAcross(held);
  };
  const clampFor = (x: number) => Math.min(latest.current.max, Math.max(latest.current.min, x));
  // Sliders sit in panels that scroll, and a finger that comes down on one is as often starting a
  // scroll as a slide. So nothing moves when the finger lands: it moves once the finger goes sideways,
  // or jumps to the spot on a tap. A scroll takes the touch away a moment after it starts
  // (`onPanResponderTerminate`; the scroll view doesn't ask), and the value goes back to what it was.
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { width: w, min: lo, max: hi, value: now } = latest.current;
        startValue.current = clampFor(lo + (e.nativeEvent.locationX / w) * (hi - lo));
        before.current = now;
        at.current = now;
        sliding.current = false;
      },
      onPanResponderMove: (_e, g) => {
        const { width: w, min: lo, max: hi } = latest.current;
        if (!sliding.current) {
          if (Math.abs(g.dx) < SLIDE_SLOP || Math.abs(g.dx) < Math.abs(g.dy)) return;
          sliding.current = true;
          holdScroll(true);
        }
        const v = clampFor(startValue.current + (g.dx / w) * (hi - lo));
        const { resetTo: home } = latest.current;
        const now = Date.now();
        if (home !== undefined && crossedDetent(at.current, v, [home]) && mayTick(lastTick.current, now)) {
          lastTick.current = now;
          tap();
        }
        at.current = v;
        latest.current.onChange(v);
      },
      onPanResponderRelease: (_e, g) => {
        const { width: w, min: lo, max: hi } = latest.current;
        // Lifted without sliding: a tap sets it to where it was tapped, and a finger that only went up
        // or down the screen (in a panel too short to scroll) changes nothing.
        const tapped = Math.abs(g.dx) < SLIDE_SLOP && Math.abs(g.dy) < SLIDE_SLOP;
        if (!sliding.current && !tapped) return;
        let v = clampFor(startValue.current + (sliding.current ? (g.dx / w) * (hi - lo) : 0));
        const slid = sliding.current;
        sliding.current = false;
        holdScroll(false);
        // A second tap right after the first puts it back to its default.
        const { resetTo: home } = latest.current;
        if (!slid && home !== undefined) {
          const now = Date.now();
          if (now - lastTap.current < 300) {
            lastTap.current = 0;
            tap();
            v = clampFor(home);
          } else lastTap.current = now;
        }
        latest.current.onChange(v);
        latest.current.onDone?.(v);
      },
      onPanResponderTerminate: () => {
        if (sliding.current) latest.current.onChange(before.current);
        sliding.current = false;
        holdScroll(false);
      },
    }),
  ).current;
  const fraction = (value - min) / (max - min);
  return (
    <View
      // Marked accessible, which a View isn't by itself: without it iOS leaves the slider out of VoiceOver.
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityActions={disabled ? [] : [{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (disabled) return;
        const step = (max - min) / 10;
        const v = clampFor(value + (e.nativeEvent.actionName === 'increment' ? step : -step));
        onChange(v);
        onDone?.(v);
      }}
      onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
      style={{ height: 32, justifyContent: 'center', opacity: disabled ? dim.disabled : 1 }}
      {...(disabled ? {} : responder.panHandlers)}
    >
      <View pointerEvents="none" style={{ height: 4, borderRadius: radius.pill, backgroundColor: c.fill }}>
        <View style={{ width: `${fraction * 100}%`, height: 4, borderRadius: radius.pill, backgroundColor: color ?? c.accent }} />
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: fraction * width - 10,
          width: 20,
          height: 20,
          borderRadius: radius.pill,
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.controlEdge,
          ...shadow.knob,
        }}
      />
    </View>
  );
}

/**
 * Something that went wrong, said above the content until it's put right: a save that keeps failing, a
 * recording that couldn't start. `done` is instead something that just worked, said once (a song merged
 * in). With `onDismiss`, a tap takes it away.
 */
export function Notice({ text, done, onDismiss, style }: { text: string; done?: boolean; onDismiss?: () => void; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  useAnnounced(text);
  return (
    <Animated.View entering={appear} exiting={disappear} style={[{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.fill }, style]}>
      {done ? <Icon name="checkmark.circle" color={c.inkSoft} size={18} fallback="✓" /> : <Icon name="exclamationmark.circle" color={c.danger} size={18} fallback="!" />}
      <View style={{ flex: 1, gap: space.sm, alignItems: 'flex-start' }}>
        <Text style={{ color: c.ink, fontSize: size.small }}>{text}</Text>
        <OpenSettingsApp text={text} />
      </View>
      {onDismiss ? <IconButton icon="xmark" label="Dismiss" color={c.inkSoft} diameter={32} onPress={onDismiss} fallback="×" /> : null}
    </Animated.View>
  );
}

/** Under a message about something iOS was told not to allow: opens Tinpan's page in the Settings app, the one place it can be turned on. Nothing under any other message. */
export function OpenSettingsApp({ text }: { text: string }) {
  if (Platform.OS === 'web' || !fixedInSettingsApp(text)) return null;
  return <Button title="Open the Settings app" icon="gear" small onPress={() => void Linking.openSettings()} />;
}

/** A message in place of content: what's (not) here and what to do, under an icon for what kind of place this is. */
export function Empty({ title, body, icon, fallback, children }: { title: string; body?: string; icon?: SFSymbol; fallback?: string; children?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.xl, gap: space.sm }}>
      {icon ? (
        <View style={{ width: 64, height: 64, borderRadius: radius.pill, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm }}>
          <Icon name={icon} color={c.inkSoft} size={28} fallback={fallback} />
        </View>
      ) : null}
      <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold, textAlign: 'center' }}>{title}</Text>
      {body ? <Text style={{ color: c.inkSoft, fontSize: size.body, lineHeight: size.body * 1.4, textAlign: 'center', maxWidth: 340 }}>{body}</Text> : null}
      {children}
    </View>
  );
}

/** The space under a pushed page's last row, so it can scroll clear of the home indicator (there's no tab bar under it). */
export function usePageEnd(): number {
  return space.xxl + useSafeAreaInsets().bottom;
}

/** In place of a song, album or setlist that was opened but isn't there: the one way the app says it. */
export function Gone({ what, children }: { what: 'song' | 'album' | 'setlist'; children?: React.ReactNode }) {
  const body = what === 'song' ? 'It may have been deleted on another device. Check Recently Deleted in Settings.' : 'It may have been deleted on another device.';
  return (
    <Empty icon="questionmark.folder" fallback="?" title={`This ${what} isn't here anymore`} body={body}>
      {children}
    </Empty>
  );
}

/** In place of a song whose file is there and couldn't be read (`useSong`'s `unread`), with a button to read it again. */
export function UnreadSong({ why, onRetry }: { why: string; onRetry: () => void }) {
  return (
    <Empty icon="exclamationmark.triangle" fallback="!" title="Couldn't read this song" body={why}>
      <Button title="Try again" kind="primary" onPress={onRetry} />
    </Empty>
  );
}

/**
 * In place of a list or a page still being read (iCloud can take a moment at launch). Nothing for the first moment, so
 * a quick read doesn't flash a spinner, and the space is kept so the content doesn't land under a jump.
 */
export function Loading({ label = 'Loading' }: { label?: string }) {
  const c = useColors();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShown(true), 400);
    return () => clearTimeout(t);
  }, []);
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: space.xxl, minHeight: 64 }}>
      {shown ? (
        <Animated.View entering={appear}>
          <ActivityIndicator color={c.inkSoft} accessibilityLabel={label} />
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * A small pill that turns something on and off in place (only the starred takes, a lane on Tracks): outlined
 * when off and washed in the accent when on, so it never reads as a button. Lighter than a Segmented for a single choice.
 */
export function Chip({ title, icon, fallback, on, onPress, disabled }: { title: string; icon?: SFSymbol; fallback?: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  const fg = on ? c.accent : c.inkSoft;
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xsm,
        minHeight: 32,
        paddingHorizontal: space.smd,
        borderRadius: radius.pill,
        // Outlined when off, so a switch never looks like a button (filled); the border stays when on, so nothing moves.
        borderWidth: 1,
        borderColor: on ? c.accent : c.border,
        backgroundColor: hover.hovered && !disabled ? c.hoverWash : on ? c.accentSoft : 'transparent',
        cursor: 'pointer',
        opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1,
        transform: [{ scale: pressed && !disabled ? dim.squeeze : 1 }],
      })}
    >
      {icon ? <Icon name={icon} color={fg} size={14} fallback={fallback} /> : null}
      <Text style={{ color: fg, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
  );
}

/**
 * A group of rows in a card, the way iOS Settings lays them out: a small heading above, and what the
 * rows mean in a footer under the card rather than inside it.
 */
export function Group({ title, footer, children, onLayout, mark, note }: { title?: string; footer?: React.ReactNode; children: React.ReactNode; /** Where it landed, for scrolling to it (Settings opened at a group by a search result). */ onLayout?: ViewProps['onLayout']; /** Beside the title: `useNoteHelp`'s button. `HelpGroup` (TermHelp.tsx) passes both, so a screen doesn't. */ mark?: React.ReactNode; /** Under the title: what the mark opens. */ note?: React.ReactNode }) {
  const c = useColors();
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: space.sm }} onLayout={onLayout}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg }}>
          <Label caps style={{ fontSize: size.tiny }}>{title}</Label>
          {mark}
        </View>
      ) : null}
      {note ? <View style={{ paddingHorizontal: space.lg }}>{note}</View> : null}
      <Card>
        {rows.map((row, i) => (
          <View key={i}>
            {i > 0 ? <Divider inset={space.lg} /> : null}
            {row}
          </View>
        ))}
      </Card>
      {footer ? (
        <View style={{ paddingHorizontal: space.lg, gap: space.xs }}>
          {typeof footer === 'string' ? <Text style={{ color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4 }}>{footer}</Text> : footer}
        </View>
      ) : null}
    </View>
  );
}

/**
 * A tappable row's background while a finger is on it: a wash of `fill` over the row, never a fade, so
 * every list answers a press the same way (Settings' rows, the song list, takes, Activity). `rest` is
 * the row's background otherwise. Buttons, pills and icons keep their own press look.
 */
export function pressedRow(c: Colors, pressed: boolean, rest?: string): string | undefined {
  return pressed ? c.fill : rest;
}

/**
 * A small tappable's style: `style`, dimmed while a finger is on it, with a pointer on the Mac. For the
 * buttons, chips and keys drawn by hand; a list row washes instead (`pressedRow`).
 */
export function pressDim(style?: StyleProp<ViewStyle>): (state: { pressed: boolean }) => StyleProp<ViewStyle> {
  return ({ pressed }) => [style, { cursor: 'pointer' } as ViewStyle, pressed ? { opacity: dim.pressed } : null];
}

/**
 * What's picked in a list, drawn the same everywhere. `radio`: a ring with a dot, leading a row that is
 * one of a few (a line's versions, a track's takes). `check`: a filled circle with a check, for picking
 * several. `tick`: a check at the row's end for the one picked from a long list, its space kept when off
 * so nothing moves. Only a picture: the row it's in is the control and carries the role and state.
 */
export function Mark({ kind, on, size: s = 22 }: { kind: 'radio' | 'check' | 'tick'; on: boolean; size?: number }) {
  const c = useColors();
  if (kind === 'radio') {
    return (
      <View style={{ width: s, height: s, borderRadius: radius.pill, borderWidth: stroke.ring, borderColor: on ? c.accent : c.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
        {on ? <View style={{ width: s / 2, height: s / 2, borderRadius: radius.pill, backgroundColor: c.accent }} /> : null}
      </View>
    );
  }
  if (kind === 'check') return <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkFaint} size={s} fallback={on ? '\u2611' : '\u2610'} />;
  return <View style={{ width: s, alignItems: 'center' }}>{on ? <Icon name="checkmark" color={c.accent} size={s * 0.78} fallback="✓" /> : null}</View>;
}

/** One row of a Group: what it is (and a line under it), with a control or a value at its right. Tappable with `onPress`. */
export function Row({ title, subtitle, children, onPress, icon, fallback, expanded }: { title: string; subtitle?: string; children?: React.ReactNode; onPress?: () => void; /** For a row that opens more rows under it: whether they show. */ expanded?: boolean; icon?: SFSymbol; fallback?: string }) {
  const c = useColors();
  const hover = useHover();
  const body = (pressed: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 52, backgroundColor: pressedRow(c, pressed, onPress && hover.hovered ? c.hoverWash : undefined) }}>
      {icon ? <Icon name={icon} color={c.inkSoft} size={18} fallback={fallback} /> : null}
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.body }}>
          {title}
        </Text>
        {subtitle ? <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>{subtitle}</Text> : null}
      </View>
      {children}
      {onPress ? <Icon name={expanded === undefined ? 'chevron.right' : expanded ? 'chevron.up' : 'chevron.down'} color={c.inkFaint} size={13} fallback={expanded === undefined ? '›' : expanded ? '⌃' : '⌄'} /> : null}
    </View>
  );
  if (!onPress) return body(false);
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={{ cursor: 'pointer' }}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

/** A search box: a magnifying glass, then the field. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  label,
  inputRef,
  autoFocus,
  onSubmitEditing,
  chip,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  label: string;
  /** For putting the cursor in it from elsewhere (Command-K on the song list). */
  inputRef?: React.Ref<React.ComponentRef<typeof TextInput>>;
  autoFocus?: boolean;
  onSubmitEditing?: () => void;
  /** What the search is limited to (Spotlight's picked track), before the text; tapping it or Backspace in an empty field removes it. */
  chip?: { title: string; onRemove: () => void };
}) {
  const c = useColors();
  const wide = useWideScale();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: c.fill, borderRadius: radius.sm, paddingLeft: space.md, paddingVertical: Math.round(10 * wide) }}>
      <Icon name="magnifyingglass" color={c.inkFaint} size={15} fallback="⌕" />
      {chip ? (
        <Pressable
          onPress={chip.onRemove}
          accessibilityRole="button"
          accessibilityLabel={`Search all of the song, not only ${chip.title}`}
          style={pressDim({ flexDirection: 'row', alignItems: 'center', gap: space.xs, backgroundColor: c.surface, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xs, maxWidth: 140 })}
        >
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.small, fontWeight: '600', flexShrink: 1 }}>{chip.title}</Text>
          <Icon name="xmark" color={c.inkFaint} size={10} fallback="×" />
        </Pressable>
      ) : null}
      <TextInput
        ref={inputRef}
        autoFocus={autoFocus}
        onSubmitEditing={onSubmitEditing}
        onKeyPress={chip ? (e) => { if (e.nativeEvent.key === 'Backspace' && value === '') chip.onRemove(); } : undefined}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.inkFaint}
        clearButtonMode="while-editing"
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={label}
        // The bar gives the height, not the input, and the input takes no padding of its own: iOS draws the
        // placeholder low in a tall input, and dundundun's search field fixed the same thing this way.
        style={{ flex: 1, color: c.ink, paddingVertical: 0, paddingRight: space.md, minHeight: Math.round(20 * wide), fontSize: size.body, textAlignVertical: 'center' }}
      />
    </View>
  );
}

/**
 * Choices as a wrapping row of pills, the picked one filled with the accent: the song list's filters.
 * A few choices that switch what the whole screen shows are `Segmented` instead.
 */
export function Pills<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label?: (option: string) => string }) {
  const c = useColors();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Capsule
            key={o.value}
            on={on}
            accessibilityRole="tab"
            accessibilityLabel={label?.(o.label)}
            onPress={() => {
              if (!on) tap();
              onChange(o.value);
            }}
          >
            <Text style={{ color: on ? c.onAccent : c.ink, fontSize: size.callout, fontWeight: weight.semibold }}>{o.label}</Text>
          </Capsule>
        );
      })}
    </View>
  );
}

/**
 * One choice of `Pills`, `Chips` or the scraps' filters (ScrapFilters.tsx): filled with the accent while it's picked, the fill color otherwise, with the same press,
 * hover and disabled look as every other control. `small` is a chip's size.
 */
export function Capsule({ on, small, disabled, busy, accessibilityRole, accessibilityLabel, onPress, children }: { on: boolean; small?: boolean; disabled?: boolean; /** Its own spinner is showing, so it isn't faded with the rest. */ busy?: boolean; accessibilityRole: 'tab' | 'button'; accessibilityLabel?: string; onPress: () => void; children: React.ReactNode }) {
  const c = useColors();
  const wide = useWideScale();
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ selected: on, disabled: !!(disabled || busy), busy }}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: small ? 34 : Math.round(36 * wide),
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? c.accent : hover.hovered && !disabled && !busy ? c.hover : c.fill,
        cursor: 'pointer',
        opacity: disabled && !busy ? dim.disabled : pressed ? dim.pressed : 1,
      })}
    >
      {children}
    </Pressable>
  );
}
