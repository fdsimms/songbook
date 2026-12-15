import { useRouter, type Href } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'expo-symbols';
import { THEME_CHOICES } from '../core/appearance';
import { COLUMN } from '../core/layout';
import { sortSongs, type SongMatch } from '../core/search';
import { scrapTitle, sheetSongs, SHEET_LIMIT, spotlightHits, type SpotlightHit } from '../core/spotlight';
import type { SongSummary } from '../core/types';
import { UNTITLED_ALBUM } from '../core/album';
import { UNTITLED } from '../core/song';
import { useApp } from '../state/AppState';
import { useKeyCommands } from '../state/keyCommands';
import { useRememberSearch, useSpotlightSources } from '../state/spotlight';
import { Button, Empty, Icon, Label, SearchField, Segmented, Switch, tap } from './kit';
import { initialOf, SongTile } from './SongTile';
import { size, space, useColors, useContentMax, useRoomy } from './theme';

/**
 * Spotlight (src/core/spotlight.ts): the song list's search field finds settings, screens, scraps,
 * setlists and albums above its songs (`SpotlightHits`), and every other screen opens the same search
 * as a sheet, from its search button or Command-K (`SpotlightHost`, `openSpotlight`).
 */

/** Whether the sheet is open, for every screen's search button and the one `SpotlightHost` that shows it. */
let sheetOpen = false;
const listeners = new Set<(open: boolean) => void>();
function setSheetOpen(open: boolean) {
  sheetOpen = open;
  for (const l of listeners) l(open);
}

/** Opens the Spotlight sheet over whatever screen is showing. */
export function openSpotlight(): void {
  setSheetOpen(true);
}

/**
 * The sheet, mounted once beside the screens (src/app/_layout.tsx), and Command-K to open it.
 * Command-K is registered at the lowest priority, so a screen with a search field of its own (the song
 * list) takes the key for that field.
 */
export function SpotlightHost() {
  const [visible, setVisible] = useState(sheetOpen);
  useEffect(() => {
    listeners.add(setVisible);
    return () => {
      listeners.delete(setVisible);
    };
  }, []);
  useKeyCommands([{ input: 'k', modifiers: ['command'], title: 'Search', run: openSpotlight }], { priority: -1, active: !visible });
  return <SpotlightSheet visible={visible} onClose={() => setSheetOpen(false)} />;
}

/** One result: an icon, what it is and a line under it, and a control or a chevron at its right. */
function ResultRow({ icon, fallback, tile, title, subtitle, onPress, selected, children }: { icon?: SFSymbol; fallback?: string; tile?: React.ReactNode; title: string; subtitle?: string; onPress?: () => void; selected?: boolean; children?: React.ReactNode }) {
  const c = useColors();
  const body = (pressed: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.sm, minHeight: 52, borderRadius: 8, backgroundColor: pressed || selected ? c.fill : undefined }}>
      {tile ?? (
        <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon ?? 'magnifyingglass'} color={c.inkSoft} size={16} fallback={fallback} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.body }}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={2} style={{ color: c.inkSoft, fontSize: size.small }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {children}
      {onPress && !children ? <Icon name="chevron.right" color={c.inkFaint} size={13} fallback="›" /> : null}
    </View>
  );
  if (!onPress) return body(false);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

const HEADING: Record<SpotlightHit['kind'], string> = { screen: 'Screens', setting: 'Settings', setlist: 'Setlists', album: 'Albums', scrap: 'Scraps' };

function hitKey(h: SpotlightHit): string {
  switch (h.kind) {
    case 'screen':
      return `screen:${h.screen.id}`;
    case 'setting':
      return `setting:${h.entry.id}`;
    case 'setlist':
      return `setlist:${h.setlist.id}`;
    case 'album':
      return `album:${h.album.id}`;
    case 'scrap':
      return `scrap:${h.scrap.id}`;
  }
}

/** Where a result goes: its screen, or Settings scrolled to the result's group. Scraps opens with the same search typed. */
function hitHref(h: SpotlightHit, query: string): Href {
  switch (h.kind) {
    case 'screen':
      return h.screen.route as Href;
    case 'setting':
      return (h.entry.route as Href | undefined) ?? { pathname: '/settings', params: { at: h.entry.group ?? '' } };
    case 'setlist':
      return { pathname: '/setlist/[id]', params: { id: h.setlist.id } };
    case 'album':
      return { pathname: '/album/[id]', params: { id: h.album.id } };
    case 'scrap':
      return { pathname: '/scraps', params: { q: query.trim() } };
  }
}

/** A setting changed from its result, with the same control Settings has for it. */
function SettingControl({ hit }: { hit: Extract<SpotlightHit, { kind: 'setting' }> }) {
  const { settings, updateSettings } = useApp();
  switch (hit.entry.control) {
    case 'metronome':
      return <Switch value={settings.metronome} onValueChange={(metronome) => void updateSettings({ metronome })} accessibilityLabel="Metronome" />;
    case 'monitor':
      return <Switch value={settings.monitor} onValueChange={(monitor) => void updateSettings({ monitor })} accessibilityLabel="Hear the microphone while recording" />;
    case 'appleMusic':
      return <Switch value={settings.appleMusic} onValueChange={(appleMusic) => void updateSettings({ appleMusic })} accessibilityLabel="Find and play originals on Apple Music" />;
    default:
      return null;
  }
}

/** The results other than songs for `query`, best first, at most `limit`; scraps, setlists and albums are read once something is typed. */
export function useSpotlightHits(query: string, limit: number, active = true): SpotlightHit[] {
  const sources = useSpotlightSources(active && query.trim() !== '');
  return useMemo(() => spotlightHits(query, sources, limit).hits, [query, sources, limit]);
}

/**
 * The results other than songs, grouped by kind under small headings, in the order the best of each
 * kind ranked. `onOpen` is called with where a tapped result goes; the caller navigates (the sheet
 * closes first).
 */
export function SpotlightHits({ hits, query, onOpen, selectedKey }: { hits: readonly SpotlightHit[]; query: string; onOpen: (href: Href) => void; selectedKey?: string | null }) {
  const { settings, updateSettings } = useApp();
  if (hits.length === 0) return null;
  const kinds = [...new Set(hits.map((h) => h.kind))];
  return (
    <View style={{ gap: space.md }}>
      {kinds.map((kind) => (
        <View key={kind} style={{ gap: space.xs }}>
          <Label style={{ fontSize: size.tiny, paddingHorizontal: space.sm }}>{HEADING[kind]}</Label>
          {hits
            .filter((h) => h.kind === kind)
            .map((h) => {
              const key = hitKey(h);
              const go = () => onOpen(hitHref(h, query));
              if (h.kind === 'setting' && h.entry.control === 'theme') {
                // Light or dark takes the whole row's width for its three choices, as it does in Settings.
                return (
                  <View key={key} style={{ gap: space.sm }}>
                    <ResultRow icon="circle.lefthalf.filled" fallback="◐" title={h.entry.title} subtitle={h.entry.group ?? 'Settings'} selected={selectedKey === key} />
                    <View style={{ paddingLeft: 52, paddingRight: space.sm }}>
                      <Segmented options={THEME_CHOICES} value={settings.appearance.theme} onChange={(theme) => void updateSettings((now) => ({ appearance: { ...now.appearance, theme } }))} />
                    </View>
                  </View>
                );
              }
              switch (h.kind) {
                case 'screen':
                  return <ResultRow key={key} icon="rectangle.stack" fallback="▭" title={h.screen.title} onPress={go} selected={selectedKey === key} />;
                case 'setting':
                  return (
                    <ResultRow key={key} icon="gearshape" fallback="⚙" title={h.entry.title} subtitle={h.entry.group ?? 'Settings'} onPress={h.entry.control ? undefined : go} selected={selectedKey === key}>
                      {h.entry.control ? <SettingControl hit={h} /> : undefined}
                    </ResultRow>
                  );
                case 'setlist':
                  return <ResultRow key={key} icon="music.note.list" fallback="☰" title={h.setlist.name.trim() || 'Setlist'} subtitle={`${h.setlist.songIds.length} ${h.setlist.songIds.length === 1 ? 'song' : 'songs'}`} onPress={go} selected={selectedKey === key} />;
                case 'album':
                  return <ResultRow key={key} icon="square.stack" fallback="▤" title={h.album.name.trim() || UNTITLED_ALBUM} subtitle={`${h.album.songIds.length} ${h.album.songIds.length === 1 ? 'song' : 'songs'}`} onPress={go} selected={selectedKey === key} />;
                case 'scrap':
                  return <ResultRow key={key} icon="tray.full" fallback="▤" title={scrapTitle(h.scrap)} subtitle={h.scrap.usedIn[0] ? `Used in ${h.scrap.usedIn[0].title}` : h.scrap.tags.length > 0 ? `Tagged ${h.scrap.tags.join(', ')}` : undefined} onPress={go} selected={selectedKey === key} />;
              }
            })}
        </View>
      ))}
    </View>
  );
}

/**
 * The keys the sheet's arrow keys and Return move through, in the order they're shown: the results
 * other than songs (those with a control are skipped: Return can't say which way to set it), then songs.
 */
function keyboardTargets(hits: readonly SpotlightHit[], songs: readonly SongMatch[], query: string): { key: string; href: Href }[] {
  const kinds = [...new Set(hits.map((h) => h.kind))];
  const grouped = kinds.flatMap((k) => hits.filter((h) => h.kind === k));
  return [
    ...grouped.filter((h) => !(h.kind === 'setting' && h.entry.control)).map((h) => ({ key: hitKey(h), href: hitHref(h, query) })),
    ...songs.map((m) => ({ key: `song:${m.song.id}`, href: { pathname: '/song/[id]', params: { id: m.song.id } } as Href })),
  ];
}

function SongResult({ song, line, onPress, selected }: { song: SongSummary; line: string | null; onPress: () => void; selected?: boolean }) {
  return <ResultRow tile={<SongTile color={song.color} text={initialOf(song.title)} side={32} />} title={song.title.trim() || UNTITLED} subtitle={line ?? (song.firstLine || undefined)} onPress={onPress} selected={selected} />;
}

/** Spotlight as a sheet over any screen: the field, then results, or recent searches and songs while it's empty. */
function SpotlightSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const roomy = useRoomy();
  const contentWidth = useContentMax(COLUMN.form);
  const { songs, settings, updateSettings } = useApp();
  const remember = useRememberSearch();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  // Where to go once the sheet is gone: iOS pushes onto the stack under a sheet only after it has closed.
  const pending = useRef<Href | null>(null);

  useEffect(() => {
    if (visible) {
      setQuery('');
      setSelected(0);
    }
  }, [visible]);
  useEffect(() => setSelected(0), [query]);

  const hits = useSpotlightHits(query, SHEET_LIMIT, visible);
  const ordered = useMemo(() => sortSongs(songs, settings.songSort), [songs, settings.songSort]);
  const found = useMemo(() => sheetSongs(ordered, query), [ordered, query]);
  const targets = useMemo(() => keyboardTargets(hits, found.shown, query), [hits, found.shown, query]);
  // The songs changed last, as the Recent songs widget shows them, whichever order the list is in.
  const recentSongs = useMemo(() => sortSongs(songs, 'edited').slice(0, 3), [songs]);
  // The highlighted row only means something with a keyboard; a roomy window (an iPad, the Mac) is where one usually is.
  const [arrowed, setArrowed] = useState(false);
  const selectedKey = (roomy || arrowed) && query.trim() ? (targets[selected]?.key ?? null) : null;

  const go = (href: Href) => {
    if (query.trim()) remember(query);
    Keyboard.dismiss();
    if (Platform.OS === 'ios') {
      pending.current = href;
      onClose();
    } else {
      onClose();
      router.push(href);
    }
  };

  const step = (by: number) => {
    setArrowed(true);
    setSelected((i) => Math.max(0, Math.min(i + by, targets.length - 1)));
  };

  useKeyCommands(
    [
      { input: 'escape', title: 'Close search', run: onClose },
      { input: 'down', title: 'Next result', run: () => step(1) },
      { input: 'up', title: 'Previous result', run: () => step(-1) },
    ],
    { priority: 100, active: visible },
  );

  const showAll = () => {
    remember(query);
    Keyboard.dismiss();
    const href: Href = { pathname: '/', params: { q: query.trim() } };
    if (Platform.OS === 'ios') {
      pending.current = href;
      onClose();
    } else {
      onClose();
      router.dismissTo(href);
    }
  };

  const typed = query.trim() !== '';
  const nothing = typed && hits.length === 0 && found.shown.length === 0;

  return (
    <Modal
      visible={visible}
      presentationStyle="pageSheet"
      animationType="slide"
      onRequestClose={onClose}
      onDismiss={() => {
        const href = pending.current;
        pending.current = null;
        if (!href) return;
        if (typeof href === 'object' && 'pathname' in href && href.pathname === '/') router.dismissTo(href);
        else router.push(href);
      }}
    >
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, paddingBottom: space.sm, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
          <View style={{ flex: 1 }}>
            <SearchField
              autoFocus
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => {
                const target = targets[selected];
                if (target) go(target.href);
              }}
              placeholder="Search songs, scraps and settings"
              label="Search"
            />
          </View>
          <Button title="Cancel" kind="ghost" onPress={onClose} />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: space.sm + 2, paddingTop: space.sm, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
        >
          {!typed ? (
            <>
              {settings.recentSearches.length > 0 ? (
                <View style={{ gap: space.xs }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.sm }}>
                    <Label style={{ fontSize: size.tiny }}>Recent searches</Label>
                    <Button title="Clear" kind="ghost" onPress={() => void updateSettings({ recentSearches: [] })} />
                  </View>
                  {settings.recentSearches.map((r) => (
                    <ResultRow key={r} icon="clock" fallback="◷" title={r} onPress={() => setQuery(r)} />
                  ))}
                </View>
              ) : null}
              {recentSongs.length > 0 ? (
                <View style={{ gap: space.xs }}>
                  <Label style={{ fontSize: size.tiny, paddingHorizontal: space.sm }}>Recent songs</Label>
                  {recentSongs.map((s) => (
                    <SongResult key={s.id} song={s} line={null} onPress={() => go({ pathname: '/song/[id]', params: { id: s.id } })} />
                  ))}
                </View>
              ) : null}
            </>
          ) : nothing ? (
            <Empty icon="magnifyingglass" fallback="⌕" title="Nothing matches" body="Try other words. Search looks through song titles and lyrics, scraps, setlists, albums, screens and settings." />
          ) : (
            <>
              <SpotlightHits hits={hits} query={query} onOpen={go} selectedKey={selectedKey} />
              {found.shown.length > 0 ? (
                <View style={{ gap: space.xs }}>
                  <Label style={{ fontSize: size.tiny, paddingHorizontal: space.sm }}>Songs</Label>
                  {found.shown.map((m) => (
                    <SongResult key={m.song.id} song={m.song} line={m.line} selected={selectedKey === `song:${m.song.id}`} onPress={() => go({ pathname: '/song/[id]', params: { id: m.song.id } })} />
                  ))}
                  {found.more > 0 ? <ResultRow icon="music.note" fallback="♪" title={`Show all ${found.shown.length + found.more} songs`} onPress={showAll} /> : null}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}
