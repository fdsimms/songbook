import React, { useRef, useState } from 'react';
import { ActionSheetIOS, findNodeHandle, Modal, Platform, Pressable, Text, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'expo-symbols';
import { IconButton } from './kit';
import { radius, size, space, useColors } from './theme';

export interface MenuItem {
  title: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

/**
 * A button that opens a short list of actions: the system's action sheet on iPhone and the Mac (a
 * popover from the button on the Mac and iPad), and a small list under the button elsewhere (the web preview).
 * The button is an icon, or whatever `trigger` draws given the function that opens the menu; `title`
 * heads the action sheet.
 */
export function MoreMenu({
  items,
  label,
  icon = 'ellipsis.circle',
  fallback = '⋯',
  color,
  background,
  diameter,
  title,
  trigger,
}: {
  items: MenuItem[];
  label: string;
  icon?: SFSymbol;
  fallback?: string;
  color?: string;
  /** A round button's fill (the buttons at the top of a screen); none by default. */
  background?: string;
  diameter?: number;
  title?: string;
  trigger?: (open: () => void) => React.ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const anchor = useRef<HostInstance>(null);
  const [open, setOpen] = useState(false);

  function show() {
    if (Platform.OS !== 'ios') {
      setOpen(true);
      return;
    }
    const titles = items.map((i) => i.title);
    const destructive = items.flatMap((i, n) => (i.destructive ? [n] : []));
    const disabled = items.flatMap((i, n) => (i.disabled ? [n] : []));
    const handle = anchor.current ? findNodeHandle(anchor.current) : null;
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...titles, 'Cancel'],
        cancelButtonIndex: titles.length,
        destructiveButtonIndex: destructive,
        disabledButtonIndices: disabled,
        anchor: handle ?? undefined,
      },
      (n) => {
        if (n < items.length) items[n].onPress();
      },
    );
  }

  return (
    <View ref={anchor} collapsable={false}>
      {trigger ? (
        trigger(show)
      ) : (
        <IconButton icon={icon} label={label} color={color ?? c.accent} background={background} diameter={diameter} onPress={show} fallback={fallback} />
      )}
      {Platform.OS !== 'ios' ? (
        <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityLabel="Close the menu">
            <View
              style={{
                position: 'absolute',
                top: insets.top + 52,
                right: space.md,
                minWidth: 220,
                paddingVertical: space.xs,
                borderRadius: radius.md,
                backgroundColor: c.surface,
                borderWidth: 1,
                borderColor: c.border,
                shadowColor: '#000',
                shadowOpacity: 0.15,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 4 },
              }}
            >
              {items.map((item) => (
                <Pressable
                  key={item.title}
                  accessibilityRole="menuitem"
                  disabled={item.disabled}
                  onPress={() => {
                    setOpen(false);
                    item.onPress();
                  }}
                  style={({ pressed }) => ({ paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: pressed ? c.fill : 'transparent', opacity: item.disabled ? 0.4 : 1 })}
                >
                  <Text style={{ color: item.destructive ? c.danger : c.ink, fontSize: size.body }}>{item.title}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}
