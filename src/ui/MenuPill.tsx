import React from 'react';
import { Pressable, Text } from 'react-native';
import { BusyMark, Icon, pressDim } from './kit';
import { MoreMenu } from './MoreMenu';
import type { MoreMenuProps } from './menu';
import { dim, radius, size, space, useColors, weight } from './theme';

/** A pill that says what's picked, with a chevron: a tap opens a menu, or a sheet with the choices. */
export function PickPill({ text, label, disabled, busy, background, onPress }: { text: string; label: string; disabled?: boolean; /** Its fill, where it sits on something already filled. */ background?: string; /** What was picked is still being opened. */ busy?: boolean; onPress: () => void }) {
  const c = useColors();
  const chevron = <Icon name="chevron.down" size={11} color={c.ink} fallback="▾" />;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy }} disabled={disabled} onPress={onPress} style={pressDim({ flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xsm, minHeight: 34, maxWidth: 220, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: background ?? c.fill, opacity: disabled ? dim.disabled : 1, cursor: 'pointer' })}>
      <Text numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{text}</Text>
      {busy ? <BusyMark color={c.ink}>{chevron}</BusyMark> : chevron}
    </Pressable>
  );
}

/** `PickPill` with its choices in a menu. */
export function MenuPill({ text, background, busy, ...menu }: { text: string } & Pick<MoreMenuProps, 'items' | 'label' | 'title' | 'message' | 'disabled' | 'background' | 'busy'>) {
  return <MoreMenu {...menu} trigger={(show) => <PickPill text={text} label={menu.label} disabled={menu.disabled} busy={busy} background={background} onPress={show} />} />;
}

/** What an editor is on, as its title with a chevron: a tap picks another from a menu. */
export function TitleMenu({ text, ...menu }: { text: string } & Pick<MoreMenuProps, 'items' | 'label' | 'title'>) {
  const c = useColors();
  return (
    <MoreMenu
      {...menu}
      trigger={(show) => (
        <Pressable accessibilityRole="button" accessibilityLabel={menu.label} onPress={show} style={pressDim({ flexDirection: 'row', alignItems: 'center', gap: space.xsm, minHeight: 28, cursor: 'pointer' })}>
          <Text numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: size.lead, fontWeight: weight.semibold }}>{text}</Text>
          <Icon name="chevron.down" size={13} color={c.ink} fallback="▾" />
        </Pressable>
      )}
    />
  );
}
