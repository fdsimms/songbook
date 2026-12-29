import { usePathname, useRouter, type Href } from 'expo-router';
import { COLUMN } from '../core/layout';
import React, { useEffect, useMemo, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { heardOn, nowPlayingStatus, playingOnPlace, seekTarget } from '../core/nowPlaying';
import { toastJobs } from '../core/jobs';
import { useJobs } from '../state/jobs';
import { useGuitarLineShown } from '../state/guitar';
import { nowPlayingControls, useNowPlaying } from '../state/nowPlaying';
import { useOriginalPlayback } from '../state/appleMusic';
import { ActivityToast } from './ActivityBar';
import { OriginalPlayerBar } from './OriginalPlayerBar';
import { OtherPlayingContext, useOtherPlayingLift, type OtherPlaying } from './OtherPlayingLine';
import { SIDEBAR_W, useSidebarShown } from './Sidebar';
import { isTabSection, type TabSection } from '../core/sidebar';
import { IconButton } from './kit';
import { initialOf, SongTile, songTileColor } from './SongTile';
import { dim, radius, size, space, tabular, useColors, useContentMax, useSongLayout, weight } from './theme';
import { openRoute } from '../state/openRoute';
import { songToastLift } from './Toast';
import { useGuitarDockHeight } from './guitar/GuitarDock';
import { RECORDING_BAR_H } from './RecordingBar';
import Animated from 'react-native-reanimated';
import { rise, sink } from './motion';

/**
 * A song still playing after its screen was closed (src/state/carried.ts): its tile, its title and how
 * far in it is, with Back 15 (not while a section loops, which has no length to jump in), Pause or Play, and
 * Stop. Tapping it opens the song, which takes the playing back. Nothing shows while the song's own screen is the one playing,
 * or once it has played to its end. With another song open it's a line over that song's player instead (OtherPlayingLine.tsx).
 */
export function NowPlayingBar() {
  const c = useColors();
  const router = useRouter();
  const now = useNowPlaying();
  if (!now?.bar) return null;
  const { info } = now;
  const done = info.length > 0 ? Math.min(1, info.at / info.length) : 0;
  const controls = () => nowPlayingControls();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, paddingLeft: space.sm, paddingRight: space.smd, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${info.title}`}
        onPress={() => {
          openRoute(router, now.open);
        }}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? dim.pressed : 1 })}
      >
        <SongTile color={now.color} text={initialOf(info.title)} side={40} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>
            {info.title}
          </Text>
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>
            {nowPlayingStatus(info.playing, info.at)}
          </Text>
        </View>
      </Pressable>
      {info.skip > 0 ? (
        <IconButton icon="gobackward.15" label="Back 15 seconds" background={c.fill} onPress={() => void controls()?.seek(seekTarget((controls()?.at() ?? 0) - info.skip, info.length))} fallback="↺" />
      ) : null}
      <IconButton
        icon={info.playing ? 'pause.fill' : 'play.fill'}
        label={info.playing ? 'Pause' : 'Play'}
        color={c.onAccent}
        background={c.accent}
        onPress={() => void (info.playing ? controls()?.pause() : controls()?.play())}
        fallback={info.playing ? '❚❚' : '▶'}
      />
      <IconButton icon="stop.fill" label="Stop" color={c.onRecord} background={c.record} onPress={() => void controls()?.stop()} fallback="■" />
      {info.length > 0 ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: c.fill }}>
          <View style={{ width: `${done * 100}%`, height: 3, backgroundColor: songTileColor(now.color) }} />
        </View>
      ) : null}
    </View>
  );
}

/** The path a link opens, as `usePathname` reports it (`/song/abc` for `/song/[id]` with an id). */
function pathOf(href: Href): string {
  if (typeof href === 'string') return href.split('?')[0];
  const params = (href.params ?? {}) as Record<string, string | undefined>;
  return href.pathname.replace(/\[(\w+)\]/g, (_, key: string) => params[key] ?? '');
}

/** How far over the bottom of the screen a toast goes to clear the screen's own bar there: a song's transport, Record a scrap, and the Guitar tab's (`guitarBar` tall). */
function toastLift(path: string, split: boolean, guitarBar: number): number {
  if (path.startsWith('/song/')) return songToastLift(split);
  if (path === '/guitar') return guitarBar;
  return path === '/scraps' ? RECORDING_BAR_H : 0;
}

/** Where something playing on shows on the screen at `path` (`playingOnPlace`), null when there's nothing (`playing` null). */
function usePlace(playing: boolean | null, path: string, overSong: boolean): 'bar' | 'line' | null {
  const heard = useRef<string | null>(null);
  useEffect(() => {
    heard.current = heardOn(heard.current, playing === true, path);
  });
  return playing === null ? null : playingOnPlace(playing, overSong, heard.current === path);
}

/**
 * Every screen, with the bars under them while a song plays on from a closed screen, and the toast over
 * them while background work runs (src/ui/ActivityBar.tsx). The song list puts both above its own buttons
 * instead, and a song's screen has a line over its own player for what plays on from another (OtherPlayingLine.tsx),
 * with no bar under it. The screens are told the bottom edge is taken care of, so none leaves room for the home
 * indicator twice.
 */
export function NowPlayingDock({ children, tab }: { children: React.ReactNode; /** Inside one tab's screen (`TabScreen`): docks only while that tab shows, above the tab bar. Left out at the root, which docks under every other screen. */ tab?: TabSection }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const now = useNowPlaying();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { split } = useSongLayout();
  const [barHeight, setBarHeight] = React.useState(0);
  const working = toastJobs(useJobs()).length > 0 && path !== '/activity';
  const playback = useOriginalPlayback();
  // The screen the bar opens takes the playing back only once it has mounted. Hiding the bar for that
  // path now means the screen is laid out at its full height from the start, and not first short with the
  // bar's slot under it and then grown, which left a blank band under its own bottom bar.
  const onCarried = !!now?.bar && path === pathOf(now.open);
  const overSong = path.startsWith('/song/');
  const carriedAt = usePlace(now?.bar && !onCarried ? now.info.playing : null, path, overSong);
  // On its own cover's screen the original keeps the whole bar: its slider finds a part to practice.
  const originalAt = usePlace(playback ? playback.playing : null, path, overSong && path !== `/song/${playback?.songId}`);
  const carriedLine = carriedAt === 'line';
  const originalLine = originalAt === 'line';
  const guitarLine = useGuitarLineShown(path) && overSong;
  const lines = useMemo<OtherPlaying>(() => ({ carried: carriedLine, original: originalLine, guitar: guitarLine }), [carriedLine, originalLine, guitarLine]);
  const linesLift = useOtherPlayingLift(lines);
  const guitarBar = useGuitarDockHeight();
  // A tab's own dock is inside the stack's padding for the sidebar; the root's is outside it.
  const sidebar = useSidebarShown() && !tab;
  // Each tab docks its own bar, above the tab bar (the root's would sit under it), and the root none for a tab.
  const here = tab ? path === tab : !isTabSection(path);
  const shown = here && (carriedAt === 'bar' || originalAt === 'bar') && path !== '/';
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SafeAreaInsetsContext.Provider value={shown ? { ...insets, bottom: 0 } : insets}>
        <OtherPlayingContext.Provider value={lines}>
          <View style={{ flex: 1 }}>{children}</View>
        </OtherPlayingContext.Provider>
      </SafeAreaInsetsContext.Provider>
      {/* Clear of the notch when the phone is sideways, as the screens above are (src/app/_layout.tsx). In a tab the
          bottom inset is the floating tab bar's top edge, so the gap goes above it rather than only filling it. */}
      {shown ? (
        <Animated.View entering={rise} exiting={sink} onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)} style={{ paddingLeft: (tab ? 0 : sidebar ? SIDEBAR_W : insets.left) + space.lg, paddingRight: (tab ? 0 : insets.right) + space.lg, paddingTop: space.sm, paddingBottom: tab ? insets.bottom + space.sm : Math.max(insets.bottom, space.sm), borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg }}>
          <View style={{ maxWidth: contentWidth, width: '100%', alignSelf: 'center', gap: space.sm }}>
            {carriedAt === 'bar' ? <NowPlayingBar /> : null}
            {originalAt === 'bar' ? <OriginalPlayerBar /> : null}
          </View>
        </Animated.View>
      ) : null}
      {here && working && path !== '/' ? <ActivityToast left={sidebar ? SIDEBAR_W : 0} bottom={(shown ? barHeight : insets.bottom) + space.md + toastLift(path, split, guitarBar) + linesLift} /> : null}
    </View>
  );
}
