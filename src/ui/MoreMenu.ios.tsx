import { Button, Divider, Host, Menu, RNHostView, Section, Text as MenuText, Toggle } from '@expo/ui/swift-ui';
import { accessibilityLabel, buttonStyle, disabled, menuIndicator, menuStyle } from '@expo/ui/swift-ui/modifiers';
import React from 'react';
import { View } from 'react-native';
import { IconButton } from './kit';
import type { MenuItem, MoreMenuProps } from './menu';
import { useColors } from './theme';

export type { MenuItem } from './menu';

/**
 * A button that opens a short list of actions: the system's own menu, which opens on one tap, beside the
 * button on the iPhone and the Mac. Each item can carry a symbol, a check (`checked`) and a line above it
 * (`group`) or a heading. MoreMenu.tsx is the same for the web preview.
 */
export function MoreMenu({ items, label, icon = 'ellipsis.circle', fallback = '⋯', color, background, diameter, busy, title, message, trigger, onPress, disabled: off, stretch }: MoreMenuProps) {
  const c = useColors();
  const face = trigger ? trigger(() => {}) : <IconButton icon={icon} label={label} color={color ?? c.accent} background={background} diameter={diameter} busy={busy} onPress={() => {}} fallback={fallback} />;
  const rows = menuRows(items);
  const heading = title ?? message;
  return (
    <Host matchContents={stretch ? { vertical: true } : true} style={stretch ? { alignSelf: 'stretch' } : undefined} ignoreSafeArea="all">
      {/*
        The button is drawn by React Native inside the menu's label, and the menu takes its tap: the button
        lets touches through and is hidden from VoiceOver, which finds the menu by `label` instead. The
        button and menu styles keep the label as the whole trigger, with no chevron, on the Mac too.
        Open risk: checked against @expo/ui's own MenuView, which wraps its trigger the same way, not yet on a device.
      */}
      <Menu
        modifiers={[accessibilityLabel(label), menuStyle('button'), buttonStyle('plain'), menuIndicator('hidden'), ...(off ? [disabled(true)] : [])]}
        onPrimaryAction={onPress}
        label={
          <RNHostView matchContents={stretch ? { vertical: true } : true}>
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {face}
            </View>
          </RNHostView>
        }
      >
        {heading ? (
          <Section title={heading}>
            {title && message ? <MenuText>{message}</MenuText> : null}
            {rows}
          </Section>
        ) : (
          rows
        )}
      </Menu>
    </Host>
  );
}

/** The menu's rows: an action is a button, a choice a toggle (its check), `items` a menu inside, `group` a line above, and `heading` a section with its title. */
function menuRows(items: MenuItem[]): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let under: { title: string; rows: React.ReactNode[] } | null = null;
  const close = () => {
    if (under) out.push(<Section key={`section-${under.title}`} title={under.title}>{under.rows}</Section>);
    under = null;
  };
  for (const [n, item] of items.entries()) {
    const key = `${n}-${item.title}`;
    const off = item.disabled ? [disabled(true)] : undefined;
    const row = item.items ? (
      <Menu key={key} label={item.title} systemImage={item.icon} modifiers={off}>
        {menuRows(item.items)}
      </Menu>
    ) : item.checked === undefined ? (
      <Button key={key} label={item.title} systemImage={item.icon} role={item.destructive ? 'destructive' : undefined} modifiers={off} onPress={item.onPress} />
    ) : (
      <Toggle key={key} label={item.title} systemImage={item.icon} isOn={item.checked} modifiers={off} onIsOnChange={() => item.onPress()} />
    );
    // A section draws its own line above and below, so what follows one needs no other.
    const lined: boolean = under !== null;
    if (item.group || item.heading) close();
    if (item.heading) under = { title: item.heading, rows: [row] };
    else if (under) (under as { rows: React.ReactNode[] }).rows.push(row);
    else out.push(...(item.group && n > 0 && !lined ? [<Divider key={`${n}-line`} />] : []), row);
  }
  close();
  return out;
}
