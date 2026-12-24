import type { SFSymbol } from 'expo-symbols';
import { useNavigation, usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Modal, Pressable, Text, View, type TextStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconButton, Segmented } from './kit';
import { useHover } from './useHover';
import { OriginalArt } from './OriginalArt';
import { useSidebarShown } from './Sidebar';
import { MoreMenu, type MenuItem } from './MoreMenu';
import { COLUMN } from '../core/layout';
import { dim, PlainBandContext, radius, shadow, size, SongColorContext, space, tracking, useColors, useContentMax, useWideScale, weight } from './theme';
import { openSpotlight } from './Spotlight';

/**
 * The top of every screen, drawn by the app rather than the navigation bar: a round back button, the
 * screen's buttons at the right, and its title large underneath. The song screens and the performance
 * view use `ColorBand` instead, in the song's color. Swiping back from the edge still works.
 */

/** A round button at the top of a screen. `onBand` draws it for the song's colored band. */
/**
 * The band is slim (a phone turned sideways, `ColorBand`'s `slim`): its round buttons and tabs are smaller, so the
 * band is 44 points tall and the Tracks timeline keeps the height.
 */
const SlimBand = React.createContext(false);
/** A round button's width on the band: smaller on the slim one. */
function useBandDiameter(onBand?: boolean): number {
  return React.useContext(SlimBand) && onBand ? 36 : 40;
}

export function HeaderButton({ icon, label, text, onPress, disabled, fallback, onBand, badge, badgeWord = 'new' }: { icon: SFSymbol; label: string; /** A count in a red dot on the button's corner; nothing when 0. */ badge?: number; /** What the count is of, for VoiceOver: "2 new", "2 left". */ badgeWord?: string; /** Words beside the icon, for a window with the room (the song list on an iPad). */ text?: string; onPress: () => void; disabled?: boolean; fallback?: string; onBand?: boolean }) {
  const c = useColors();
  const diameter = useBandDiameter(onBand);
  const dot = badge ? (
    <View pointerEvents="none" style={{ position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, paddingHorizontal: space.xs, borderRadius: radius.pill, backgroundColor: c.record, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.onRecord, fontSize: size.micro, fontWeight: weight.bold }}>{badge > 9 ? '9+' : badge}</Text>
    </View>
  ) : null;
  if (text) {
    return (
      <View>
        <LabeledButton icon={icon} label={badge ? `${label}, ${badge} ${badgeWord}` : label} text={text} fallback={fallback} onPress={onPress} disabled={disabled} />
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
        fallback={fallback}
        diameter={diameter}
        color={onBand ? c.onSong : c.ink}
        background={onBand ? c.onSongSoft : c.fill}
      />
      {dot}
    </View>
  );
  return button;
}

/** The icon and a word in a pill, the shape of a `HeaderButton` that has `text`. */
function LabeledButton({ icon, label, text, fallback, onPress, disabled }: { icon: SFSymbol; label: string; text: string; fallback?: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  const wide = useWideScale();
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => ({ height: Math.round(40 * wide), borderRadius: radius.pill, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: hover.hovered && !disabled ? c.hover : c.fill, cursor: 'pointer', opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
    >
      <Icon name={icon} color={c.ink} size={Math.round(18 * wide)} fallback={fallback} />
      <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{text}</Text>
    </Pressable>
  );
}

/** A round button at the top of a screen that opens a short list of actions; with `text`, an icon and a word. */
export function HeaderMenu({ items, label, text, icon = 'ellipsis', fallback = '⋯', onBand }: { items: MenuItem[]; label: string; text?: string; icon?: SFSymbol; fallback?: string; onBand?: boolean }) {
  const c = useColors();
  const diameter = useBandDiameter(onBand);
  if (text) return <MoreMenu items={items} label={label} trigger={(open) => <LabeledButton icon={icon} label={label} text={text} fallback={fallback} onPress={open} />} />;
  const round = { icon, fallback, diameter, color: onBand ? c.onSong : c.ink, background: onBand ? c.onSongSoft : c.fill };
  return <MoreMenu items={items} label={label} {...round} />;
}

/** Whether this screen has a back button: not on a tab, nor beside the sidebar that is the way back. */
function useBackShown(): boolean {
  const router = useRouter();
  const pathname = usePathname();
  const canGoBack = router.canGoBack();
  const sidebar = useSidebarShown();
  const state = useNavigation().getState();
  // A tab (src/app/(tabs)): the tab bar, or the sidebar, is the way to the others.
  if (state?.type === 'tab') return false;
  // Nothing under this screen (it was opened from outside the app): Back goes to the song list, so
  // no screen but the list itself is ever one there's no way out of.
  if (!canGoBack && pathname === '/') return false;
  // A section beside the sidebar, with only the tabs under it: the sidebar is the way back. Opened over a
  // song (Activity from a job's bar), Back still returns to the song.
  const below = state && state.index > 0 ? state.routes[state.index - 1] : null;
  return !(sidebar && (!below || below.name === '(tabs)'));
}

function BackButton({ onBand, hidden }: { onBand?: boolean; hidden?: boolean }) {
  const router = useRouter();
  const canGoBack = router.canGoBack();
  if (!useBackShown()) return null;
  // Kept in place while hidden, so the title doesn't jump when it comes back.
  return (
    <View style={{ opacity: hidden ? 0 : 1 }} pointerEvents={hidden ? 'none' : 'auto'}>
      <HeaderButton icon="chevron.left" label="Back" fallback="‹" onBand={onBand} onPress={() => (canGoBack ? router.back() : router.replace('/'))} />
    </View>
  );
}

/** A screen's title, large. */
export function BigTitle({ children, fit }: { children: string; /** One line, shrunk to fit: a title beside buttons (the song list on a phone). */ fit?: boolean }) {
  const c = useColors();
  const s = size.display;
  return (
    <Text accessibilityRole="header" numberOfLines={fit ? 1 : 2} adjustsFontSizeToFit={fit} minimumFontScale={0.6} style={{ color: c.ink, fontSize: s, lineHeight: s * 1.08, fontWeight: weight.bold, letterSpacing: tracking.display }}>
      {children}
    </Text>
  );
}

/**
 * The back button, search (src/ui/Spotlight.tsx) and the screen's buttons, then its title when it has one. A
 * section's own screen (a tab, or one beside the sidebar) has its large title; `small` is for a page opened from
 * another (Settings' pages), whose title sits in the button row, as iOS draws a page pushed onto another. With no
 * back button and no buttons of its own, search sits beside the large title rather than on a row of its own.
 */
export function ScreenHeader({ title, actions, small, column = COLUMN.list }: { title?: string; actions?: React.ReactNode; small?: boolean; /** The screen's column (`COLUMN`), so the back button and title line up with its content in a roomy window. */ column?: number }) {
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
  if (title && !back && !actions) {
    return (
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm, maxWidth, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
          <View style={{ flex: 1 }}>
            <BigTitle>{title}</BigTitle>
          </View>
          {search}
        </View>
      </View>
    );
  }
  return (
    <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: title ? space.sm : 0, gap: space.smd, maxWidth, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm, minHeight: 44 }}>
        <BackButton />
        <View style={{ flex: 1 }} />
        {search}
        {actions}
      </View>
      {title ? <BigTitle>{title}</BigTitle> : null}
    </View>
  );
}

/**
 * The top of a song's screens, in the song's color: back, the screen's buttons, the title, then
 * `children` (the Lyrics, Takes and Layers tabs). `compact` puts the title beside the back button (the
 * performance view, which needs the room for the words), and `slim` also puts the tabs in that row.
 * `folded` is the song screen scrolled down: the title shrinks into the button row, the tabs stay.
 * `lockBack` hides the back button (recording). `plain` takes the song's color off it, down to a mark by the title,
 * where the tracks under it have colors of their own (the Tracks tab).
 */
export function ColorBand({ plain, ...props }: BandProps & { plain?: boolean }) {
  return (
    <PlainBandContext.Provider value={!!plain}>
      <Band {...props} />
    </PlainBandContext.Provider>
  );
}

type BandProps = { title: string; /** The title is a prompt (Name this song), and this is what tapping it does. */ onTitle?: () => void; /** A line under the title (a cover's artist); not shown in the compact, slim or folded band. */ subtitle?: string; /** The album art of a cover's original (src/core/original.ts), beside the title; not shown in the compact, slim or folded band. */ art?: string; actions?: React.ReactNode; children?: React.ReactNode; compact?: boolean; /** One row: back, title, `children`, then the buttons. For a phone turned sideways, where height is scarce. */ slim?: boolean; /** Scrolled down: the title sits in the button row at a smaller size. */ folded?: boolean; lockBack?: boolean };

function Band({ title, onTitle, subtitle, art, actions, children, compact, slim, folded, lockBack }: BandProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const small = compact || slim;
  const titleStyle = (fontSize: number) => ({ color: c.onSong, fontSize, lineHeight: fontSize * 1.1, fontWeight: weight.bold as '700', letterSpacing: tracking.title });
  const prompt = onTitle ? ({ opacity: 0.75, cursor: 'pointer' } as TextStyle) : null;
  // 0 is the full band, 1 the folded one. The big title's height and the small one's opacity follow it
  // together, so the pane under the band moves with it on every frame instead of snapping first.
  const fold = useSharedValue(folded ? 1 : 0);
  const fullHeight = useSharedValue(-1);
  React.useEffect(() => {
    fold.value = withTiming(folded ? 1 : 0, { duration: 200 });
  }, [folded, fold]);
  const bigStyle = useAnimatedStyle(() => {
    const p = fold.value;
    if (fullHeight.value < 0) return { opacity: 1 - p };
    return { height: fullHeight.value * (1 - p), marginBottom: -space.md * p, opacity: 1 - p };
  });
  const rowTitleStyle = useAnimatedStyle(() => ({ opacity: fold.value }));
  // Into and out of the song's color as it folds, not in one frame.
  const tint = useSharedValue(c.song);
  React.useEffect(() => {
    tint.value = withTiming(c.song, { duration: 200 });
  }, [c.song, tint]);
  const bandStyle = useAnimatedStyle(() => ({ backgroundColor: tint.value }));
  const songColor = React.useContext(SongColorContext);
  // The song's color as a mark where the band isn't in it, as on the desk's toolbar.
  const mark = React.useContext(PlainBandContext) && songColor ? <View style={{ width: 12, height: 12, borderRadius: radius.xxs, backgroundColor: songColor.dark }} /> : null;
  // The folded title is two lines at most, so a longer name is read in full on a card opened by tapping it.
  const [fullTitle, setFullTitle] = React.useState(false);
  React.useEffect(() => {
    if (!folded) setFullTitle(false);
  }, [folded]);
  return (
    <Animated.View
      style={[{
        // Above the pane under it, so content slides beneath the band rather than over its tabs.
        zIndex: 1,
        paddingTop: insets.top + (slim ? space.xs : space.sm),
        // Turned sideways, the screen is inset clear of the notch (src/app/_layout.tsx): the band reaches back out to the
        // edges, and what's on it stays in.
        marginLeft: -insets.left,
        marginRight: -insets.right,
        paddingLeft: insets.left + space.md,
        paddingRight: insets.right + space.md,
        paddingBottom: slim ? space.xs : space.md,
        borderBottomLeftRadius: slim ? 20 : 26,
        borderBottomRightRadius: slim ? 20 : 26,
        gap: space.md,
      }, bandStyle]}
    >
      <SlimBand.Provider value={!!slim}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: small ? space.smd : space.xsm, minHeight: slim ? 36 : 44 }}>
        <BackButton onBand hidden={lockBack} />
        {folded || small ? mark : null}
        {small ? (
          <Text accessibilityRole={onTitle ? 'button' : 'header'} onPress={onTitle} numberOfLines={1} style={[titleStyle(slim ? 22 : size.title), prompt, { flex: 1 }]}>
            {title}
          </Text>
        ) : (
          <Animated.View style={[{ flex: 1 }, rowTitleStyle]} pointerEvents={folded ? 'auto' : 'none'} accessibilityElementsHidden={!folded} importantForAccessibility={folded ? 'auto' : 'no-hide-descendants'}>
            <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={onTitle ? undefined : 'Shows the full title'} disabled={!folded || !title} onPress={onTitle ?? (() => setFullTitle(true))}>
              <Text numberOfLines={2} style={[titleStyle(16), prompt]}>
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
          {/* Measured folded or not: a title that arrives while the band is folded (the Tracks tab) would otherwise leave the height at what the empty title measured, and Lyrics and Takes would open with no title. The minimum keeps an empty title from measuring 0. */}
          <View onLayout={(e) => { fullHeight.value = e.nativeEvent.layout.height; }} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md, minHeight: 38 * 1.1 }}>
            <View style={{ flex: 1, gap: space.md }}>
              <Text accessibilityRole={onTitle ? 'button' : 'header'} onPress={onTitle} numberOfLines={2} style={[titleStyle(38), prompt, { paddingHorizontal: space.xs }]}>
                {title}
              </Text>
              {subtitle ? (
                <Text numberOfLines={1} style={{ color: c.onSong, fontSize: size.lead, fontWeight: weight.medium, paddingHorizontal: space.xs, marginTop: -space.sm }}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {art ? <OriginalArt uri={art} side={76} /> : null}
          </View>
        </Animated.View>
      )}
      {slim ? null : children}
      </SlimBand.Provider>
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
    </Animated.View>
  );
}

/** Tabs on the song's band: kit's segmented control in the band's tone, the picked tab in the screen's background. */
export function BandTabs<T extends string>({ options, value, onChange, disabled }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; disabled?: boolean }) {
  const slim = React.useContext(SlimBand);
  return <Segmented options={options} value={value} onChange={onChange} disabled={disabled} tone="band" height={slim ? 28 : 32} />;
}
