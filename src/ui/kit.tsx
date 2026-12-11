import { SymbolView, type SFSymbol } from 'expo-symbols';
import * as Haptics from 'expo-haptics';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Switch as NativeSwitch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type SwitchProps,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { radius, size, space, tabular, useColors, weight } from './theme';

/** The shared pieces every screen is built from. */

export function tap(): void {
  if (Platform.OS === 'ios') void Haptics.selectionAsync();
}

/** An SF Symbol; on the web preview, `fallback` (a plain character) stands in, or nothing. */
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

export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  return <Text style={[{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.semibold, textTransform: 'uppercase', letterSpacing: 0.6 }, style]}>{children}</Text>;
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

export function Button({
  title,
  icon,
  onPress,
  kind = 'secondary',
  disabled,
  busy,
  style,
  accessibilityLabel,
}: {
  title?: string;
  icon?: SFSymbol;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const bg = { primary: c.accent, secondary: c.fill, ghost: 'transparent', danger: c.fill, record: c.record }[kind];
  const fg = { primary: c.onAccent, secondary: c.ink, ghost: c.accent, danger: c.danger, record: c.onRecord }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      disabled={disabled || busy}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: 44,
          paddingHorizontal: title ? space.lg : space.md,
          borderRadius: radius.pill,
          backgroundColor: bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
          transform: [{ scale: pressed && !disabled ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} color={fg} size={18} /> : null}
      {title ? <Text style={{ color: fg, fontSize: size.body, fontWeight: weight.semibold }}>{title}</Text> : null}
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
  diameter = 44,
  disabled,
  fallback,
}: {
  icon: SFSymbol;
  onPress: () => void;
  label: string;
  color?: string;
  background?: string;
  diameter?: number;
  disabled?: boolean;
  fallback?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width: diameter,
        height: diameter,
        borderRadius: diameter / 2,
        backgroundColor: background ?? 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Icon name={icon} color={color ?? c.ink} size={diameter * 0.45} fallback={fallback} />
    </Pressable>
  );
}

/**
 * A value with a stepper under it that moves it in steps (a clip's position, the playback speed): the
 * buttons sit side by side in one rounded group, smaller than a full button, so several rows fit a panel.
 */
export function NudgeRow({ label, value, buttons }: { label: string; value: string; buttons: { title: string; onPress: () => void; label: string }[] }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs + 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{label}</Text>
        <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{value}</Text>
      </View>
      <View style={{ flexDirection: 'row', backgroundColor: c.fill, borderRadius: radius.sm, overflow: 'hidden' }}>
        {buttons.map((b, i) => (
          <Pressable
            key={b.title}
            accessibilityRole="button"
            accessibilityLabel={b.label}
            onPress={() => {
              tap();
              b.onPress();
            }}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 38,
              alignItems: 'center',
              justifyContent: 'center',
              borderLeftWidth: i > 0 ? 1 : 0,
              borderLeftColor: c.border,
              backgroundColor: pressed ? c.border : 'transparent',
            })}
          >
            <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{b.title}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** The top of a panel (a clip's, a track's): what kind of thing it is, its name, and a close button. */
export function PanelHeader({ kind, title, onClose, closeLabel = 'Close' }: { kind: string; title?: string; onClose: () => void; closeLabel?: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Label>{kind}</Label>
        {title ? (
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
            {title}
          </Text>
        ) : null}
      </View>
      <IconButton icon="xmark.circle.fill" label={closeLabel} color={c.inkFaint} diameter={36} onPress={onClose} fallback="×" />
    </View>
  );
}

/** An on/off switch in the app's accent color, the same everywhere. */
export function Switch(props: SwitchProps) {
  const c = useColors();
  return <NativeSwitch trackColor={{ false: c.fill, true: c.accent }} ios_backgroundColor={c.fill} thumbColor={Platform.OS === 'ios' ? undefined : c.surface} {...props} />;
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

/** A labeled text field. `optional` adds "(optional)" to the label. */
export function Field({
  label,
  optional,
  style,
  ...input
}: TextInputProps & { label: string; optional?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{ gap: space.xs }, style]}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>
        {label}
        {optional ? ' (optional)' : ''}
      </Text>
      <TextInput
        placeholderTextColor={c.inkFaint}
        accessibilityLabel={label}
        {...input}
        style={{
          color: c.ink,
          fontSize: size.body,
          backgroundColor: c.surface,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: radius.sm,
          paddingHorizontal: space.md,
          paddingVertical: space.sm + 2,
          minHeight: 44,
        }}
      />
    </View>
  );
}

/** A row of choices where one is picked. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.fill, borderRadius: radius.sm, padding: 2 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) tap();
              onChange(o.value);
            }}
            style={{
              flex: 1,
              minHeight: 34,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.sm - 2,
              backgroundColor: on ? c.raised : 'transparent',
              shadowColor: '#000',
              shadowOpacity: on ? 0.08 : 0,
              shadowRadius: 2,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Text style={{ color: on ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: on ? weight.semibold : weight.medium }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A horizontal slider from `min` to `max`. Reports while dragging and once when let go. */
export function Slider({
  value,
  min = 0,
  max = 1,
  onChange,
  onDone,
  label,
  color,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  onDone?: (v: number) => void;
  label: string;
  color?: string;
}) {
  const c = useColors();
  const [width, setWidth] = useState(1);
  const startValue = useRef(value);
  const latest = useRef({ value, width, onChange, onDone, min, max });
  latest.current = { value, width, onChange, onDone, min, max };
  const clampFor = (x: number) => Math.min(latest.current.max, Math.max(latest.current.min, x));
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { width: w, min: lo, max: hi } = latest.current;
        const v = clampFor(lo + (e.nativeEvent.locationX / w) * (hi - lo));
        startValue.current = v;
        latest.current.onChange(v);
      },
      onPanResponderMove: (_e, g) => {
        const { width: w, min: lo, max: hi } = latest.current;
        latest.current.onChange(clampFor(startValue.current + (g.dx / w) * (hi - lo)));
      },
      onPanResponderRelease: (_e, g) => {
        const { width: w, min: lo, max: hi } = latest.current;
        latest.current.onDone?.(clampFor(startValue.current + (g.dx / w) * (hi - lo)));
      },
    }),
  ).current;
  const fraction = (value - min) / (max - min);
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const step = (max - min) / 10;
        const v = clampFor(value + (e.nativeEvent.actionName === 'increment' ? step : -step));
        onChange(v);
        onDone?.(v);
      }}
      onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
      style={{ height: 32, justifyContent: 'center' }}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: c.fill }}>
        <View style={{ width: `${fraction * 100}%`, height: 4, borderRadius: 2, backgroundColor: color ?? c.accent }} />
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: fraction * width - 10,
          width: 20,
          height: 20,
          borderRadius: 10,
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.border,
          shadowColor: '#000',
          shadowOpacity: 0.15,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 1 },
        }}
      />
    </View>
  );
}

/** A message in place of content: what's (not) here and what to do. */
export function Empty({ title, body, children }: { title: string; body?: string; children?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.xl, gap: space.sm }}>
      <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold, textAlign: 'center' }}>{title}</Text>
      {body ? <Text style={{ color: c.inkSoft, fontSize: size.body, textAlign: 'center' }}>{body}</Text> : null}
      {children}
    </View>
  );
}

/** A search box: a magnifying glass, then the field. */
export function SearchField({ value, onChangeText, placeholder, label }: { value: string; onChangeText: (t: string) => void; placeholder: string; label: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: c.fill, borderRadius: radius.sm, paddingLeft: space.md }}>
      <Icon name="magnifyingglass" color={c.inkFaint} size={15} fallback="⌕" />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.inkFaint}
        clearButtonMode="while-editing"
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={label}
        style={{ flex: 1, color: c.ink, paddingRight: space.md, minHeight: 40, fontSize: size.body }}
      />
    </View>
  );
}

/** A row of tags to narrow a list by, with All first; it scrolls sideways when there are many. */
export function TagFilter({ tags, value, onChange }: { tags: string[]; value: string | null; onChange: (tag: string | null) => void }) {
  const c = useColors();
  if (tags.length === 0) return null;
  const chip = (label: string, tag: string | null) => {
    const on = value === tag;
    return (
      <Pressable
        key={label}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={tag ? `Show only ${tag}` : 'Show all'}
        onPress={() => {
          tap();
          onChange(tag);
        }}
        style={({ pressed }) => ({
          backgroundColor: on ? c.accent : c.fill,
          borderRadius: radius.pill,
          paddingHorizontal: space.md,
          paddingVertical: space.xs + 2,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Text style={{ color: on ? c.onAccent : c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
      {chip('All', null)}
      {tags.map((t) => chip(`#${t}`, t))}
    </ScrollView>
  );
}
