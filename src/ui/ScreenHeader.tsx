import type { SFSymbol } from 'expo-symbols';
import { usePathname, useRouter } from 'expo-router';
import { useNavigationState } from 'expo-router/react-navigation';
import React from 'react';
import { Modal, Pressable, Text, View, type TextStyle } from 'react-native';
import type { Song, SongSummary } from '../core/types';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BusyMark, Icon, IconButton, Segmented } from './kit';
import { useHover } from './useHover';
import { OriginalArt } from './OriginalArt';
import { useSidebarShown } from './Sidebar';
import { GhostText, Skeleton } from './Skeleton';
import { MoreMenu, type MenuItem } from './MoreMenu';
import { COLUMN } from '../core/layout';
import { OpenSongTile } from './SongTile';
import { dim, radius, shadow, size, SongColorContext, space, tracking, useColors, useContentMax, useWideScale, weight } from './theme';
import { openSpotlight } from './Spotlight';

/**
 * The top of every screen, drawn by the app rather than the navigation bar: a round back button, the
 * screen's buttons at the right, and its title large underneath. The song screens and the performance
 * view use `SongHeader` instead, with the song's tile. Swiping back from the edge still works.
 */

/**
 * The header is slim (a phone turned sideways, `SongHeader`'s `slim`): its round buttons and tabs are smaller, so it's
 * 44 points tall and the Tracks timeline keeps the height.
 */
const SlimHeader = React.createContext(false);
/** A round button's width at the top of a screen: smaller on the slim header. */
function useHeaderDiameter(): number {
  return React.useContext(SlimHeader) ? 36 : 40;
}

/** A round button at the top of a screen. */
export function HeaderButton({ icon, label, text, onPress, disabled, busy, fallback, badge, badgeWord = 'new' }: { icon: SFSymbol; label: string; /** A count in a red dot on the button's corner; nothing when 0. */ badge?: number; /** What the count is of, for VoiceOver: "2 new", "2 left". */ badgeWord?: string; /** Words beside the icon, for a window with the room (the song list on an iPad). */ text?: string; onPress: () => void; disabled?: boolean; /** What it started is still going on: a spinner in its icon's place. */ busy?: boolean; fallback?: string }) {
  const c = useColors();
  const diameter = useHeaderDiameter();
  const dot = badge ? (
    <View pointerEvents="none" style={{ position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, paddingHorizontal: space.xs, borderRadius: radius.pill, backgroundColor: c.record, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.onRecord, fontSize: size.micro, fontWeight: weight.bold }}>{badge > 9 ? '9+' : badge}</Text>
    </View>
  ) : null;
  if (text) {
    return (
      <View>
        <LabeledButton icon={icon} label={badge ? `${label}, ${badge} ${badgeWord}` : label} text={text} fallback={fallback} onPress={onPress} disabled={disabled} busy={busy} />
        {dot}
      </View>
    );
  }
  const button = (
    <View>
      <IconButton
        icon={icon}
        label={badge ? `${label}, ${badge} ${badgeWord}` : label}
        onPress={onPress}
        disabled={disabled}
        busy={busy}
        fallback={fallback}
        diameter={diameter}
        color={c.ink}
        background={c.fill}
      />
      {dot}
    </View>
  );
  return button;
}

/** The icon and a word in a pill, the shape of a `HeaderButton` that has `text`. */
function LabeledButton({ icon, label, text, fallback, onPress, disabled, busy }: { icon: SFSymbol; label: string; text: string; fallback?: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  const c = useColors();
  const wide = useWideScale();
  const hover = useHover();
  const mark = <Icon name={icon} color={c.ink} size={Math.round(18 * wide)} fallback={fallback} />;
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || busy), busy }}
      disabled={disabled || busy}
      hitSlop={6}
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => ({ height: Math.round(40 * wide), borderRadius: radius.pill, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: hover.hovered && !disabled && !busy ? c.hover : c.fill, cursor: 'pointer', opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
    >
      {busy ? <BusyMark color={c.ink}>{mark}</BusyMark> : mark}
      <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{text}</Text>
    </Pressable>
  );
}

/** A round button at the top of a screen that opens a short list of actions; with `text`, an icon and a word. */
export function HeaderMenu({ items, label, text, icon = 'ellipsis', fallback = '⋯', busy }: { items: MenuItem[]; label: string; text?: string; icon?: SFSymbol; fallback?: string; /** What an item started is still going on: a spinner in the button's place. */ busy?: boolean }) {
  const c = useColors();
  const diameter = useHeaderDiameter();
  if (text) return <MoreMenu items={items} label={label} trigger={(open) => <LabeledButton icon={icon} label={label} text={text} fallback={fallback} onPress={open} busy={busy} />} />;
  return <MoreMenu items={items} label={label} icon={icon} fallback={fallback} diameter={diameter} color={c.ink} background={c.fill} busy={busy} />;
}

/** Whether this screen has a back button: not on a tab, nor beside the sidebar that is the way back. */
function useBackShown(): boolean {
  const router = useRouter();
  const pathname = usePathname();
  const canGoBack = router.canGoBack();
  const sidebar = useSidebarShown();
  // Not `navigation.getState()`: read while drawing it can be out of date, so a tab opened straight to its address kept a back button.
  const state = useNavigationState((s) => s);
  // A tab (src/app/(tabs)): the tab bar, or the sidebar, is the way to the others.
  if (state.type === 'tab') return false;
  // Nothing under this screen (it was opened from outside the app): Back goes to the song list, so
  // no screen but the list itself is ever one there's no way out of.
  if (!canGoBack && pathname === '/') return false;
  // A section beside the sidebar, with only the tabs under it: the sidebar is the way back. Opened over a
  // song (Activity from a job's bar), Back still returns to the song.
  const below = state.index > 0 ? state.routes[state.index - 1] : null;
  return !(sidebar && (!below || below.name === '(tabs)'));
}

function BackButton({ hidden }: { hidden?: boolean }) {
  const router = useRouter();
  const canGoBack = router.canGoBack();
  if (!useBackShown()) return null;
  // Kept in place while hidden, so the title doesn't jump when it comes back.
  return (
    <View style={{ opacity: hidden ? 0 : 1 }} pointerEvents={hidden ? 'none' : 'auto'}>
      <HeaderButton icon="chevron.left" label="Back" fallback="‹" onPress={() => (canGoBack ? router.back() : router.replace('/'))} />
    </View>
  );
}

const BIG_TITLE = { fontSize: size.display, lineHeight: size.display * 1.2, fontWeight: weight.bold, letterSpacing: tracking.display } as const;

/** A screen's title, large. Text is cut to its line's height, so the line has room for the tail of a g. */
export function BigTitle({ children, fit }: { children: string; /** One line, shrunk to fit: a title beside buttons (the song list on a phone). */ fit?: boolean }) {
  const c = useColors();
  return (
    <Text accessibilityRole="header" numberOfLines={fit ? 1 : 2} adjustsFontSizeToFit={fit} minimumFontScale={0.6} style={[BIG_TITLE, { color: c.ink }]}>
      {children}
    </Text>
  );
}

/**
 * The back button, search (src/ui/Spotlight.tsx) and the screen's buttons, then its title when it has one. A
 * section's own screen (a tab, or one beside the sidebar) has its large title; `small` is for a page opened from
 * another (Settings' pages), whose title sits in the button row, as iOS draws a page pushed onto another. With no
 * back button, the buttons sit beside the large title: on a row of their own they'd leave its left side empty.
 */
export function ScreenHeader({ title, waiting, actions, small, column = COLUMN.list }: { title?: string; /** The title is still being read: a gray bar as long as these words in its place. */ waiting?: string; actions?: React.ReactNode; small?: boolean; /** The screen's column (`COLUMN`), so the back button and title line up with its content in a roomy window. */ column?: number }) {
  const insets = useSafeAreaInsets();
  const maxWidth = useContentMax(column);
  const c = useColors();
  const back = useBackShown();
  const search = <HeaderButton icon="magnifyingglass" label="Search" onPress={openSpotlight} fallback="⌕" />;
  if (title && small) {
    return (
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm, maxWidth, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm, minHeight: 44 }}>
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <BackButton />
          </View>
          <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: size.lead, fontWeight: weight.semibold }}>
            {title}
          </Text>
          <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: space.xsm }}>
            {search}
            {actions}
          </View>
        </View>
      </View>
    );
  }
  if (title && !back) {
    return (
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm, maxWidth, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm, minHeight: 44 }}>
          <View style={{ flex: 1 }}>
            <BigTitle>{title}</BigTitle>
          </View>
          {search}
          {actions}
        </View>
      </View>
    );
  }
  return (
    <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: title || waiting ? space.sm : 0, gap: space.smd, maxWidth, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm, minHeight: 44 }}>
        <BackButton />
        <View style={{ flex: 1 }} />
        {search}
        {actions}
      </View>
      {title ? (
        <BigTitle>{title}</BigTitle>
      ) : waiting ? (
        <Skeleton>
          <GhostText style={BIG_TITLE}>{waiting}</GhostText>
        </Skeleton>
      ) : null}
    </View>
  );
}

/**
 * The top of a song's screens: back, the screen's buttons, the title beside the song's tile, then
 * `children` (the Lyrics, Takes and Tracks tabs). It's the page's own color, so the song's shows on its tile and the
 * picked tab, and the takes and tracks under it have their own. `compact` puts the title beside the back button (the
 * performance view, which needs the room for the words), and `slim` also puts the tabs in that row.
 * `folded` is the song screen scrolled down: the title shrinks into the button row, the tabs stay.
 * `lockBack` hides the back button (recording).
 */
export function SongHeader({
  song,
  known,
  waiting,
  title,
  onTitle,
  subtitle,
  facts,
  art,
  actions,
  children,
  compact,
  slim,
  folded,
  lockBack,
}: {
  /** For its tile; null until it's read. */
  song: Song | null;
  /** The song as the song list has it, for the tile until then. */
  known?: SongSummary;
  /** The title isn't known yet either: a gray bar in its place. */
  waiting?: boolean;
  title: string;
  /** The title is a prompt (Name this song), and this is what tapping it does. */
  onTitle?: () => void;
  /** A line under the title (a cover's artist); not shown in the compact, slim or folded header. */
  subtitle?: string;
  /** The key, tempo and time under it (`SongSummary`); not shown in the compact, slim or folded header. */
  facts?: React.ReactNode;
  /** The album art of a cover's original (src/core/original.ts), beside the title; not shown in the compact, slim or folded header. */
  art?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  compact?: boolean;
  /** One row: back, title, `children`, then the buttons. For a phone turned sideways, where height is scarce. */
  slim?: boolean;
  /** Scrolled down: the title sits in the button row at a smaller size. */
  folded?: boolean;
  lockBack?: boolean;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const small = compact || slim;
  // Tall enough for the tail of a g: a name on one line is cut to its line's height.
  const titleStyle = (fontSize: number) => ({ color: c.ink, fontSize, lineHeight: fontSize * 1.25, fontWeight: weight.bold as '700', letterSpacing: tracking.title });
  const prompt = onTitle ? ({ opacity: 0.75, cursor: 'pointer' } as TextStyle) : null;
  // 0 is the full header, 1 the folded one. The big title's height and the small one's opacity follow it
  // together, so the pane under the header moves with it on every frame instead of snapping first.
  const fold = useSharedValue(folded ? 1 : 0);
  const fullHeight = useSharedValue(-1);
  React.useEffect(() => {
    fold.value = withTiming(folded ? 1 : 0, { duration: 200 });
  }, [folded, fold]);
  // Unfolded, the title is as tall as it is, whatever was measured: a height of 0 kept from when it was folded (see its onLayout) would hide it for good.
  const bigStyle = useAnimatedStyle(() => {
    const p = fold.value;
    if (p === 0 || fullHeight.value <= 0) return { height: 'auto' as const, marginBottom: -space.md * p, opacity: 1 - p };
    return { height: fullHeight.value * (1 - p), marginBottom: -space.md * p, opacity: 1 - p };
  });
  const rowTitleStyle = useAnimatedStyle(() => ({ opacity: fold.value }));
  // The folded title is two lines at most, so a longer name is read in full on a card opened by tapping it.
  const [fullTitle, setFullTitle] = React.useState(false);
  React.useEffect(() => {
    if (!folded) setFullTitle(false);
  }, [folded]);
  return (
    <View
      style={{
        // Above the pane under it, so content slides beneath the header rather than over its tabs.
        zIndex: 1,
        backgroundColor: c.bg,
        paddingTop: insets.top + (slim ? space.xs : space.sm),
        paddingHorizontal: space.md,
        paddingBottom: slim ? space.xs : space.md,
        gap: space.md,
      }}
    >
      <SlimHeader.Provider value={!!slim}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: small ? space.smd : space.xsm, minHeight: slim ? 36 : 44 }}>
        <BackButton hidden={lockBack} />
        {small ? (
          <>
            <OpenSongTile song={song} known={known} side={slim ? 28 : 36} />
            {waiting ? (
              <GhostTitle style={titleStyle(slim ? size.clock : size.title)} />
            ) : (
              <Text accessibilityRole={onTitle ? 'button' : 'header'} onPress={onTitle} numberOfLines={1} style={[titleStyle(slim ? size.clock : size.title), prompt, { flex: 1 }]}>
                {title}
              </Text>
            )}
          </>
        ) : (
          <Animated.View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }, rowTitleStyle]} pointerEvents={folded ? 'auto' : 'none'} accessibilityElementsHidden={!folded} importantForAccessibility={folded ? 'auto' : 'no-hide-descendants'}>
            <OpenSongTile song={song} known={known} side={24} />
            <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={onTitle ? undefined : 'Shows the full title'} disabled={!folded || !title} onPress={onTitle ?? (() => setFullTitle(true))} style={{ flex: 1 }}>
              <Text numberOfLines={2} style={[titleStyle(size.body), prompt]}>
                {title}
              </Text>
            </Pressable>
          </Animated.View>
        )}
        {slim ? children : null}
        {actions}
      </View>
      {small ? null : (
        <Animated.View style={[{ overflow: 'hidden' }, bigStyle]} pointerEvents={folded ? 'none' : 'auto'} accessibilityElementsHidden={!!folded} importantForAccessibility={folded ? 'no-hide-descendants' : 'auto'}>
          {/* Measured folded or not: a title that arrives while the header is folded (the Tracks tab) would otherwise leave the height at what the empty title measured, and Lyrics and Takes would open with no title. A 0 is ignored: on a phone, though not in a browser, anything inside a box folded to a height of 0 measures 0 too, and keeping that would leave the title no height to unfold to. */}
          <View onLayout={(e) => { const { height } = e.nativeEvent.layout; if (height > 0) fullHeight.value = height; }} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xs }}>
            <OpenSongTile song={song} known={known} side={48} />
            <View style={{ flex: 1, gap: space.xxs }}>
              {waiting ? (
                <GhostTitle style={titleStyle(size.title)} />
              ) : (
                <Text accessibilityRole={onTitle ? 'button' : 'header'} onPress={onTitle} numberOfLines={2} style={[titleStyle(size.title), prompt]}>
                  {title}
                </Text>
              )}
              {subtitle ? (
                <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.lead, fontWeight: weight.medium }}>
                  {subtitle}
                </Text>
              ) : null}
              {facts}
            </View>
            {art ? <OriginalArt artwork={art} side={64} /> : null}
          </View>
        </Animated.View>
      )}
      {slim ? null : children}
      </SlimHeader.Provider>
      <Modal visible={fullTitle} transparent animationType="fade" onRequestClose={() => setFullTitle(false)}>
        <Pressable style={{ flex: 1 }} onPress={() => setFullTitle(false)} accessibilityLabel="Close the title">
          <View
            style={{
              position: 'absolute',
              top: insets.top + space.sm + 48,
              left: insets.left + space.md,
              right: insets.right + space.md,
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              ...shadow.float,
            }}
          >
            <Text style={{ color: c.ink, fontSize: size.heading, lineHeight: size.heading * 1.2, fontWeight: weight.bold }}>{title}</Text>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function GhostTitle({ style }: { style: TextStyle }) {
  return (
    <Skeleton style={{ flexGrow: 1 }}>
      <GhostText style={style}>Song title</GhostText>
    </Skeleton>
  );
}

/** The song's tabs: kit's segmented control, larger, with the picked tab in the song's color, as bright as its tile. */
export function SongTabs<T extends string>({ options, value, onChange, disabled }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; disabled?: boolean }) {
  const c = useColors();
  const slim = React.useContext(SlimHeader);
  const song = React.useContext(SongColorContext);
  return <Segmented options={options} value={value} onChange={onChange} disabled={disabled} tabs height={slim ? 28 : 34} inks={song ? { track: c.fill, piece: song.dark, on: c.onTrack, off: c.inkSoft } : undefined} />;
}
