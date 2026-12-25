import React, { useRef, useState } from 'react';
import { Modal, Pressable, Text, useWindowDimensions, View, type HostInstance } from 'react-native';
import { Icon, IconButton } from './kit';
import type { MenuItem, MoreMenuProps } from './menu';
import { dim, radius, shadow, size, space, useColors, weight } from './theme';

export type { MenuItem } from './menu';

/** The menu's width in the web preview. */
const WIDTH = 240;

/**
 * A button that opens a short list of actions. On iPhone and the Mac it is the system's own menu
 * (MoreMenu.ios.tsx); this is the web preview's: a list under the button (over one in the lower half of the window), with the same symbols, checks and
 * lines between groups.
 */
export function MoreMenu({ items, label, icon = 'ellipsis.circle', fallback = '⋯', color, background, diameter, busy, title, message, trigger }: MoreMenuProps) {
  const c = useColors();
  const window = useWindowDimensions();
  const anchor = useRef<HostInstance>(null);
  const [at, setAt] = useState<{ top?: number; bottom?: number; left: number } | null>(null);
  // A menu inside this one, opened in its place.
  const [inner, setInner] = useState<MenuItem[] | null>(null);
  const close = () => {
    setAt(null);
    setInner(null);
  };
  const list = inner ?? items;

  function show() {
    const node = anchor.current as unknown as { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
    if (!node?.measureInWindow) return setAt({ top: 52, left: window.width - WIDTH - space.md });
    node.measureInWindow((x, y, w, h) => setAt({ ...(y + h / 2 > window.height / 2 ? { bottom: window.height - y + space.xs } : { top: y + h + space.xs }), left: Math.max(space.md, Math.min(x + w - WIDTH, window.width - WIDTH - space.md)) }));
  }
  const checks = list.some((i) => i.checked !== undefined);

  return (
    <View ref={anchor} collapsable={false}>
      {trigger ? trigger(show) : <IconButton icon={icon} label={label} color={color ?? c.accent} background={background} diameter={diameter} busy={busy} onPress={show} fallback={fallback} />}
      <Modal visible={at !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="Close the menu">
          <View
            accessibilityRole="menu"
            style={{ position: 'absolute', top: at?.top, bottom: at?.bottom, left: at?.left ?? 0, maxHeight: '50%', overflow: 'auto' as never, width: WIDTH, paddingVertical: space.xs, borderRadius: radius.md, backgroundColor: c.raised, borderWidth: 1, borderColor: c.border, ...shadow.float }}
          >
            {title && !inner ? <Text style={{ paddingHorizontal: space.lg, paddingTop: space.sm, color: c.inkSoft, fontSize: size.caption, fontWeight: weight.semibold }}>{title}</Text> : null}
            {message && !inner ? <Text style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, color: c.inkSoft, fontSize: size.small }}>{message}</Text> : null}
            {list.map((item, n) => (
              <View key={`${n}-${item.title}`}>
                {(item.group || item.heading) && n > 0 ? <View style={{ height: 1, marginVertical: space.xs, backgroundColor: c.border }} /> : null}
                {item.heading ? <Text style={{ paddingHorizontal: space.md, paddingTop: space.xsm, color: c.inkSoft, fontSize: size.caption, fontWeight: weight.semibold }}>{item.heading}</Text> : null}
                <Pressable
                  accessibilityRole="menuitem"
                  accessibilityState={{ disabled: !!item.disabled, checked: item.checked }}
                  disabled={item.disabled}
                  onPress={() => {
                    if (item.items) return setInner(item.items);
                    close();
                    item.onPress();
                  }}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.smd, backgroundColor: pressed ? c.fill : 'transparent', cursor: 'pointer', opacity: item.disabled ? dim.disabled : 1 })}
                >
                  {checks ? <View style={{ width: 18, alignItems: 'center' }}>{item.checked ? <Icon name="checkmark" color={c.ink} size={14} fallback="✓" /> : null}</View> : null}
                  <Text style={{ flex: 1, color: item.destructive ? c.danger : c.ink, fontSize: size.body }}>{item.title}</Text>
                  {item.items ? <Icon name="chevron.right" color={c.inkFaint} size={13} fallback="›" /> : item.icon ? <Icon name={item.icon} color={item.destructive ? c.danger : c.inkSoft} size={16} /> : null}
                </Pressable>
              </View>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}
