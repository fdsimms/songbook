import type { SFSymbol } from 'expo-symbols';
import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { unreadCount } from '../core/jobs';
import { isSidebarSection, sidebarMove, type SidebarSection } from '../core/sidebar';
import { useApp } from '../state/AppState';
import { useJobs } from '../state/jobs';
import { Icon } from './kit';
import { radius, size, space, useColors, useRoomy, weight } from './theme';

/** The sidebar's width. */
export const SIDEBAR_W = 240;

/** Whether this window shows the sidebar beside the screen at `pathname`: a roomy window, on one of its sections. */
export function useSidebarShown(): boolean {
  const roomy = useRoomy();
  const pathname = usePathname();
  return roomy && isSidebarSection(pathname);
}

/**
 * `useSidebarShown`, a couple of frames after the route changes, so the sidebar goes away (or comes back) as the
 * screen that takes its place is drawn, not before it. It is drawn over the stack, so this moves nothing.
 */
export function useSidebarVisible(): boolean {
  const shown = useSidebarShown();
  const [visible, setVisible] = React.useState(shown);
  React.useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setVisible(shown));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [shown]);
  return visible;
}

/** Moves to one of the app's sections the way the sidebar does (`sidebarMove`): its rows, and ⌘1 to ⌘5 and ⌘, (AppKeys.tsx). */
export function useGoToSection(): (to: SidebarSection) => void {
  const router = useRouter();
  const pathname = usePathname();
  return (to) => {
    const move = sidebarMove(pathname, to);
    if (move === 'none') return;
    if (move === 'switchTab') router.navigate(to);
    else if (move === 'closeToTab') {
      // Back down to the tabs, then the tab picked.
      router.dismissAll();
      router.navigate(to);
    } else if (move === 'push') router.push(to);
    else router.replace(to);
  };
}

/**
 * The app's sections down the left of a roomy window (src/core/sidebar.ts), in place of the song list's
 * row of buttons: Songs, Scraps, Albums and setlists, Guitar, Ear training, Activity while there's something in
 * it, and Settings at the bottom.
 */
export function Sidebar() {
  const c = useColors();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { songs, reading } = useApp();
  const jobs = useJobs();
  const unread = unreadCount(jobs);
  const go = useGoToSection();

  const item = (to: SidebarSection, title: string, icon: SFSymbol, fallback: string, trailing?: React.ReactNode) => {
    const on = pathname === to;
    return (
      <Pressable
        key={to}
        accessibilityRole="tab"
        accessibilityLabel={title}
        accessibilityState={{ selected: on }}
        onPress={() => go(to)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.smd,
          minHeight: 36,
          paddingHorizontal: space.smd,
          borderRadius: radius.sm,
          backgroundColor: on ? c.fill : pressed ? c.fill : 'transparent',
        })}
      >
        <Icon name={icon} size={17} color={on ? c.ink : c.inkSoft} fallback={fallback} />
        <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.callout, fontWeight: on ? weight.semibold : weight.medium }}>
          {title}
        </Text>
        {trailing}
      </Pressable>
    );
  };

  const heading = (title: string) => (
    <Text accessibilityRole="header" style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold, paddingHorizontal: space.smd, paddingTop: space.md, paddingBottom: space.xs }}>
      {title}
    </Text>
  );

  return (
    <View accessibilityRole="tablist" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: SIDEBAR_W, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md, paddingLeft: insets.left + space.sm, paddingRight: space.sm, backgroundColor: c.surface, borderRightWidth: 1, borderRightColor: c.border, gap: space.xxs }}>
      {heading('Library')}
      {item('/', 'Songs', 'music.note', '♪', reading ? null : <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{songs.length}</Text>)}
      {item('/scraps', 'Scraps', 'tray.full', '▤')}
      {item('/setlists', 'Albums and setlists', 'music.note.list', '☰')}
      {heading('Practice')}
      {item('/guitar', 'Guitar', 'guitars', '♬')}
      {item('/ear', 'Ear training', 'ear', '♫')}
      {jobs.length > 0 || pathname === '/activity'
        ? item(
            '/activity',
            'Activity',
            'bell',
            '🔔',
            unread > 0 ? (
              <View style={{ minWidth: 18, height: 18, paddingHorizontal: space.xs, borderRadius: radius.pill, backgroundColor: c.record, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: c.onRecord, fontSize: size.micro, fontWeight: weight.bold }}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            ) : null,
          )
        : null}
      <View style={{ flex: 1 }} />
      {item('/settings', 'Settings', 'gearshape', '⚙')}
    </View>
  );
}
