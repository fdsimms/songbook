import type { SFSymbol } from 'expo-symbols';
import { useNavigation, usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, Icon, tap } from './kit';
import { OriginalArt } from './OriginalArt';
import { useSidebarShown } from './Sidebar';
import { MoreMenu, type MenuItem } from './MoreMenu';
import { COLUMN } from '../core/layout';
import { radius, size, space, useColors, useContentMax, useWideScale, weight } from './theme';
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

export function HeaderButton({ icon, label, text, caption, onPress, disabled, fallback, onBand, badge }: { icon: SFSymbol; label: string; /** A count in a red dot on the button's corner; nothing when 0. */ badge?: number; /** Words beside the icon, for a window with the room (the song list on an iPad). */ text?: string; /** One short word under the round button, for a phone where the icon alone doesn't say what it opens. */ caption?: string; onPress: () => void; disabled?: boolean; fallback?: string; onBand?: boolean }) {
  const c = useColors();
  const diameter = useBandDiameter(onBand);
  const dot = badge ? (
    <View pointerEvents="none" style={{ position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: radius.pill, backgroundColor: c.record, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.onRecord, fontSize: size.micro, fontWeight: weight.bold }}>{badge > 9 ? '9+' : badge}</Text>
    </View>
  ) : null;
  if (text) {
    return (
      <View>
        <LabeledButton icon={icon} label={badge ? `${label}, ${badge} new` : label} text={text} fallback={fallback} onPress={onPress} disabled={disabled} />
        {dot}
      </View>
    );
  }
  const button = (
    <View>
      <IconButton
        icon={icon}
        label={badge ? `${label}, ${badge} new` : label}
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
  return caption ? <Captioned caption={caption} onPress={onPress} disabled={disabled}>{button}</Captioned> : button;
}

/** A round button with one short word under it. The word is a second place to tap, and is left out of what VoiceOver reads (the button's own label says it). */
function Captioned({ caption, onPress, disabled, children }: { caption: string; onPress: () => void; disabled?: boolean; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', gap: 2 }}>
      {children}
      <Pressable accessible={false} disabled={disabled} onPress={onPress} hitSlop={4}>
        <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.medium, opacity: disabled ? 0.35 : 1 }}>
          {caption}
        </Text>
      </Pressable>
    </View>
  );
}

/** The icon and a word in a pill, the shape of a `HeaderButton` that has `text`. */
function LabeledButton({ icon, label, text, fallback, onPress, disabled }: { icon: SFSymbol; label: string; text: string; fallback?: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  const wide = useWideScale();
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
      style={({ pressed }) => ({ height: Math.round(40 * wide), borderRadius: radius.pill, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: c.fill, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} color={c.ink} size={Math.round(18 * wide)} fallback={fallback} />
      <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{text}</Text>
    </Pressable>
  );
}

/** A round button at the top of a screen that opens a short list of actions; with `text`, an icon and a word. */
export function HeaderMenu({ items, label, text, caption, icon = 'ellipsis', fallback = '⋯', onBand }: { items: MenuItem[]; label: string; text?: string; /** One short word under the round button (see `HeaderButton`). */ caption?: string; icon?: SFSymbol; fallback?: string; onBand?: boolean }) {
  const c = useColors();
  const diameter = useBandDiameter(onBand);
  if (text) return <MoreMenu items={items} label={label} trigger={(open) => <LabeledButton icon={icon} label={label} text={text} fallback={fallback} onPress={open} />} />;
  const round = { icon, fallback, diameter, color: onBand ? c.onSong : c.ink, background: onBand ? c.onSongSoft : c.fill };
  if (caption) {
    return <MoreMenu items={items} label={label} trigger={(open) => <Captioned caption={caption} onPress={open}><IconButton {...round} label={label} onPress={open} /></Captioned>} />;
  }
  return <MoreMenu items={items} label={label} {...round} />;
}

function BackButton({ onBand, hidden }: { onBand?: boolean; hidden?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const canGoBack = router.canGoBack();
  const sidebar = useSidebarShown();
  const state = useNavigation().getState();
  // Nothing under this screen (it was opened from outside the app): Back goes to the song list, so
  // no screen but the list itself is ever one there's no way out of.
  if (!canGoBack && pathname === '/') return null;
  // A section beside the sidebar, with only the song list under it: the sidebar is the way back. Opened over a
  // song (Activity from a job's bar), Back still returns to the song.
  const below = state && state.index > 0 ? state.routes[state.index - 1] : null;
  if (sidebar && (!below || below.name === 'index')) return null;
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
    <Text accessibilityRole="header" numberOfLines={fit ? 1 : 2} adjustsFontSizeToFit={fit} minimumFontScale={0.6} style={{ color: c.ink, fontSize: s, lineHeight: s * 1.08, fontWeight: weight.bold, letterSpacing: -0.8 }}>
      {children}
    </Text>
  );
}

/** The back button, search (src/ui/Spotlight.tsx) and the screen's buttons, then its title when it has one. */
export function ScreenHeader({ title, actions, column = COLUMN.list }: { title?: string; actions?: React.ReactNode; /** The screen's column (`COLUMN`), so the back button and title line up with its content in a roomy window. */ column?: number }) {
  const insets = useSafeAreaInsets();
  const maxWidth = useContentMax(column);
  return (
    <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: title ? space.sm : 0, gap: space.smd, maxWidth, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm, minHeight: 44 }}>
        <BackButton />
        <View style={{ flex: 1 }} />
        <HeaderButton icon="magnifyingglass" label="Search" onPress={openSpotlight} fallback="⌕" />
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
 * `lockBack` hides the back button (recording).
 */
export function ColorBand({ title, subtitle, art, actions, children, compact, slim, folded, lockBack }: { title: string; /** A line under the title (a cover's artist); not shown in the compact, slim or folded band. */ subtitle?: string; /** The album art of a cover's original (src/core/original.ts), beside the title; not shown in the compact, slim or folded band. */ art?: string; actions?: React.ReactNode; children?: React.ReactNode; compact?: boolean; /** One row: back, title, `children`, then the buttons. For a phone turned sideways, where height is scarce. */ slim?: boolean; /** Scrolled down: the title sits in the button row at a smaller size. */ folded?: boolean; lockBack?: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const small = compact || slim;
  const titleStyle = (fontSize: number) => ({ color: c.onSong, fontSize, lineHeight: fontSize * 1.1, fontWeight: weight.bold as '700', letterSpacing: -0.5 });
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
  // The folded title is two lines at most, so a longer name is read in full on a card opened by tapping it.
  const [fullTitle, setFullTitle] = React.useState(false);
  React.useEffect(() => {
    if (!folded) setFullTitle(false);
  }, [folded]);
  return (
    <View
      style={{
        backgroundColor: c.song,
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
      }}
    >
      <SlimBand.Provider value={!!slim}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: small ? space.smd : space.xsm, minHeight: slim ? 36 : 44 }}>
        <BackButton onBand hidden={lockBack} />
        {small ? (
          <Text accessibilityRole="header" numberOfLines={1} style={[titleStyle(slim ? 22 : size.title), { flex: 1 }]}>
            {title}
          </Text>
        ) : (
          <Animated.View style={[{ flex: 1 }, rowTitleStyle]} pointerEvents={folded ? 'auto' : 'none'} accessibilityElementsHidden={!folded} importantForAccessibility={folded ? 'auto' : 'no-hide-descendants'}>
            <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint="Shows the full title" disabled={!folded || !title} onPress={() => setFullTitle(true)}>
              <Text numberOfLines={2} style={titleStyle(16)}>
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
              <Text accessibilityRole="header" numberOfLines={2} style={[titleStyle(38), { paddingHorizontal: space.xs }]}>
                {title}
              </Text>
              {subtitle ? (
                <Text numberOfLines={1} style={{ color: c.onSong, fontSize: size.body + 1, fontWeight: weight.medium, paddingHorizontal: space.xs, marginTop: -space.sm }}>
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
              shadowColor: '#000',
              shadowOpacity: 0.15,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 4 },
            }}
          >
            <Text style={{ color: c.ink, fontSize: size.heading, lineHeight: size.heading * 1.2, fontWeight: weight.bold }}>{title}</Text>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

/** Tabs on the song's band: the picked one in the screen's background with its text in `ink` (white in dark, black in light), the rest washed white. */
export function BandTabs<T extends string>({ options, value, onChange, disabled }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; disabled?: boolean }) {
  const c = useColors();
  const slim = React.useContext(SlimBand);
  return (
    // One segmented track on the band, not three separate pills: the picked tab is the only solid piece.
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 3, borderRadius: radius.sm + 2, backgroundColor: 'rgba(0, 0, 0, 0.16)' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: !!disabled && !on }}
            disabled={disabled && !on}
            onPress={() => {
              if (!on) tap();
              onChange(o.value);
            }}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: slim ? 28 : 32,
              borderRadius: radius.sm,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? c.bg : 'transparent',
              opacity: disabled && !on ? 0.5 : pressed ? 0.75 : 1,
            })}
          >
            <Text style={{ color: on ? c.ink : c.onSong, fontSize: size.small + 1, fontWeight: on ? weight.bold : weight.semibold }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
