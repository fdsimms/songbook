import { useRouter, type Href } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'expo-symbols';
import { THEME_CHOICES } from '../core/appearance';
import { songOffers, trackOffers, type CommandOffer, type CommandSpec } from '../core/commands';
import { recentParts, songParts, type SongPart } from '../core/songSearch';
import { goalParts } from '../core/soundGoals';
import { shortcutLabel } from '../core/keys';
import { COLUMN } from '../core/layout';
import { sortSongs, type SongMatch } from '../core/search';
import { scrapTitle, sheetSongs, SHEET_LIMIT, spotlightHits, type SpotlightHit } from '../core/spotlight';
import type { SongSummary } from '../core/types';
import { UNTITLED_ALBUM } from '../core/album';
import { UNTITLED } from '../core/song';
import { useApp } from '../state/AppState';
import { useAppCommands } from '../state/appCommands';
import { useLiveCommands, type SongValues } from '../state/commands';
import { liveShortcutTitle, useKeyCommands } from '../state/keyCommands';
import { useRememberSearch, useSpotlightSources } from '../state/spotlight';
import { Button, Empty, Icon, Label, SearchField, Segmented, Switch } from './kit';
import { ListenSwitch } from './ListenSwitch';
import { MatchText } from './MatchText';
import { ResultsSkeleton } from './skeletons/Picks';
import { initialOf, SongTile } from './SongTile';
import { radius, size, space, useColors, useContentMax, useRoomy } from './theme';
import { SheetModal } from './SheetModal';
import { openRoute } from '../state/openRoute';

/**
 * Spotlight (src/core/spotlight.ts): the song list's search field finds commands, settings, screens,
 * scraps, setlists and albums above its songs (`SpotlightHits`), and every other screen opens the same
 * search as a sheet, from its search button or Command-K (`SpotlightHost`, `openSpotlight`). In a song,
 * the sheet also takes a change with its value ("tempo 92", src/core/commands.ts), run only when tapped,
 * finds the song's own sections, takes, tracks and panels (src/core/songSearch.ts), and opens on the
 * picked track's commands (src/ui/song/TrackCommands.ts).
 */

/** Whether the sheet is open, for every screen's search button and the one `SpotlightHost` that shows it. */
let sheetOpen = false;
const listeners = new Set<(open: boolean) => void>();
function setSheetOpen(open: boolean) {
  sheetOpen = open;
  for (const l of listeners) l(open);
}

/** What the sheet opens with: empty, or the search a result was picked from, for `reopenSpotlight`. */
let opening = '';
/** The search the last result was picked from. */
let pickedFrom = '';

/** Opens the Spotlight sheet over whatever screen is showing. */
export function openSpotlight(): void {
  opening = '';
  setSheetOpen(true);
}

/** Opens the sheet again with the search the last result was picked from: an effect's Back to search (EffectPanel.tsx). */
export function reopenSpotlight(): void {
  opening = pickedFrom;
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
  useKeyCommands(
    [
      { input: 'k', modifiers: ['command'], title: 'Search', run: openSpotlight },
      { input: 'f', modifiers: ['command'], title: 'Find', run: openSpotlight },
    ],
    { priority: -1, active: !visible },
  );
  useAppCommands();
  return <SpotlightSheet visible={visible} onClose={() => setSheetOpen(false)} />;
}

/** One result: an icon, what it is and a line under it, and a control or a chevron at its right. */
function ResultRow({ icon, fallback, tile, title, subtitle, bold, onPress, inPlace, selected, children }: { icon?: SFSymbol; fallback?: string; tile?: React.ReactNode; title: string; subtitle?: string; /** The search, whose words are bold in the subtitle. */ bold?: string; onPress?: () => void; /** Tapping changes something here rather than going somewhere: no chevron. */ inPlace?: boolean; selected?: boolean; children?: React.ReactNode }) {
  const c = useColors();
  const body = (pressed: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.sm, minHeight: 52, borderRadius: radius.sm, backgroundColor: pressed || selected ? c.fill : undefined }}>
      {tile ?? (
        <View style={{ width: 32, height: 32, borderRadius: radius.sm, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon ?? 'magnifyingglass'} color={c.inkSoft} size={16} fallback={fallback} />
        </View>
      )}
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.body }}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={2} style={{ color: c.inkSoft, fontSize: size.small }}>
            {bold !== undefined ? <MatchText text={subtitle} query={bold} wash={c.fill} /> : subtitle}
          </Text>
        ) : null}
      </View>
      {children}
      {onPress && !children && !inPlace ? <Icon name="chevron.right" color={c.inkFaint} size={13} fallback="›" /> : null}
    </View>
  );
  if (!onPress) return body(false);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        onPress();
      }}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

const HEADING: Record<SpotlightHit['kind'], string> = { offer: 'Commands', part: 'In the song', command: 'Commands', screen: 'Screens', setting: 'Settings', setlist: 'Setlists', album: 'Albums', scrap: 'Scraps' };

/** What a result is shown under: its kind's heading, the song's name for a part of it, or the picked track's name for its commands. */
export interface Headings {
  song: string | null;
  track: string | null;
}

function headingOf(h: SpotlightHit, names: Headings): string {
  if (h.kind === 'part' && h.part.context) return h.part.context;
  if (h.kind === 'part' && names.song) return `In ${names.song}`;
  if (h.kind === 'command' && h.command.context) return h.command.context;
  if (h.kind === 'offer' && (h.offer.id === 'volume' || h.offer.id === 'effect' || h.offer.id === 'pan') && names.track) return names.track;
  return HEADING[h.kind];
}

const PART_ICON: Record<SongPart['kind'], { icon: SFSymbol; fallback: string }> = {
  section: { icon: 'text.badge.plus', fallback: '§' },
  take: { icon: 'waveform', fallback: '∿' },
  track: { icon: 'slider.horizontal.3', fallback: '≡' },
  workOn: { icon: 'checklist', fallback: '☐' },
  panel: { icon: 'rectangle.stack', fallback: '▭' },
  control: { icon: 'dial.medium', fallback: '◎' },
};

function hitKey(h: SpotlightHit): string {
  switch (h.kind) {
    case 'offer':
      return `offer:${h.offer.id}`;
    case 'part':
      return `part:${h.part.id}`;
    case 'command':
      return `command:${h.command.id}`;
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

/**
 * What tapping a result does: go to a screen, or run a command (the sheet closes first for both). A
 * command that `stays` runs with the sheet open, which shows the change (a track muted).
 */
export type Act = { href: Href } | { run: () => void; stays?: boolean } | { query: string };

/** A command as it runs now: the registered one with this id, which acts on the screen as it is. */
function liveRun(spec: CommandSpec, commands: readonly { id: string; run(): void }[]): () => void {
  return () => commands.find((c) => c.id === spec.id)?.run();
}

/**
 * What a tapped result does: a command runs, and anything else goes to its screen, or to Settings
 * scrolled to the result's group; Scraps opens with the same search typed. An offer runs in place
 * (`SpotlightHits`' `onOffer`), so it has no act here.
 */
function hitAct(h: SpotlightHit, query: string, commands: readonly { id: string; run(): void }[], values: SongValues | null): Act | null {
  if (h.kind === 'offer') return null;
  if (h.kind === 'command') return { run: liveRun(h.command, commands), stays: h.command.stays };
  if (h.kind === 'part') {
    const target = h.part.target;
    // A goal's effect with no track picked searches for it, which lists it on every track (src/core/soundGoals.ts).
    if ('search' in target) return { query: target.search };
    return { run: () => values?.open(target) };
  }
  return { href: hitHref(h, query) };
}

function hitHref(h: Exclude<SpotlightHit, { kind: 'offer' } | { kind: 'command' } | { kind: 'part' }>, query: string): Href {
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
    case 'songOut':
      return <Switch value={settings.songOut} onValueChange={(songOut) => void updateSettings({ songOut })} accessibilityLabel="Take the song out of speaker recordings" />;
    case 'listen':
      return <ListenSwitch />;
    case 'appleMusic':
      return <Switch value={settings.appleMusic} onValueChange={(appleMusic) => void updateSettings({ appleMusic })} accessibilityLabel="Find and play originals on Apple Music" />;
    case 'findPlugins':
      return <Switch value={settings.findPlugins} onValueChange={(findPlugins) => void updateSettings({ findPlugins })} accessibilityLabel="Show App Store pages" />;
    default:
      return null;
  }
}

/**
 * The results other than songs for `query`, best first, at most `limit`; scraps, setlists and albums are
 * read once something is typed. Commands are what the screens showing offer now. In a song, the search
 * may be a change with its value (`songOffers`, and `trackOffers` for a picked track), and parts of the
 * song come first (`songParts`), with room for them on top of `limit`. `pinned` are the picked track's
 * commands, shown before anything is typed.
 */
export function useSpotlightHits(
  query: string,
  limit: number,
  active = true,
  scoped = true,
): { hits: SpotlightHit[]; pinned: SpotlightHit[]; values: SongValues | null; headings: Headings; act: (h: SpotlightHit) => Act | null; /** What it searches is still being read, so no results yet isn't none. */ reading: boolean } {
  const { sources: stored, reading } = useSpotlightSources(active && query.trim() !== '');
  const { settings } = useApp();
  const live = useLiveCommands();
  const { values } = live;
  // With the track's chip dropped from the field, the search is the whole song's: no track, and none of its commands.
  const commands = useMemo(() => (scoped ? live.commands : live.commands.filter((c) => !c.context)), [live.commands, scoped]);
  const trackId = scoped ? live.track : null;
  const track = (trackId && values?.song.tracks.find((t) => t.id === trackId)) || null;
  const hits = useMemo(() => {
    const offers = values ? [...songOffers(query, values.song), ...(track ? trackOffers(query, track) : [])] : [];
    // A sound described ("muddy") comes first, then the song's own parts and controls.
    const parts = values ? [...goalParts(query, values.song, track?.id ?? null), ...songParts(query, values.song, track?.id ?? null)] : [];
    return spotlightHits(query, { ...stored, commands, offers, parts }, limit + parts.length).hits;
  }, [query, stored, commands, values, track, limit]);
  const pinned = useMemo(() => {
    const recent = values ? recentParts(values.song, track?.id ?? null, settings.recentControls).map((part): SpotlightHit => ({ kind: 'part', part })) : [];
    return [...commands.filter((c) => c.context).map((command): SpotlightHit => ({ kind: 'command', command })), ...recent];
  }, [commands, values, track, settings.recentControls]);
  const headings = { song: values ? values.song.title.trim() || UNTITLED : null, track: track ? track.name.trim() || 'Track' : null };
  return { hits, pinned, values, headings, act: (h) => hitAct(h, query, commands, values), reading };
}

/** A change that has run: what the row says now, and how to put it back. */
export interface Receipt {
  id: CommandOffer['id'];
  title: string;
  subtitle: string;
  undo: () => void;
}

const OFFER_ICON: Record<CommandOffer['id'], { icon: SFSymbol; fallback: string }> = {
  tempo: { icon: 'metronome', fallback: '♩' },
  key: { icon: 'music.note', fallback: '♪' },
  capo: { icon: 'guitars', fallback: '⌗' },
  volume: { icon: 'speaker.wave.2', fallback: '♫' },
  effect: { icon: 'dial.medium', fallback: '◎' },
  pan: { icon: 'arrow.left.and.right', fallback: '↔' },
};

/** A command's key, beside it in a roomy window while the key still does this command (⌘R is a take in a song, an idea on the song list). */
function KeyBadge({ command }: { command: CommandSpec }) {
  const c = useColors();
  const roomy = useRoomy();
  if (!roomy || !command.key || liveShortcutTitle(command.key) !== command.key.title) return null;
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.xs, paddingHorizontal: space.xsm, paddingVertical: space.xxs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{shortcutLabel(command.key)}</Text>
    </View>
  );
}

/**
 * The results other than songs, grouped by kind under small headings, in the order the best of each
 * kind ranked. `onOpen` is called with where a tapped result goes; the caller navigates (the sheet
 * closes first).
 */
export function SpotlightHits({
  hits,
  headings: names = { song: null, track: null },
  act,
  onGo,
  onOffer,
  receipt,
  selectedKey,
}: {
  hits: readonly SpotlightHit[];
  headings?: Headings;
  act: (h: SpotlightHit) => Act | null;
  onGo: (act: Act) => void;
  /** Runs an offer in place; without it (the song list, where there's no song) offers aren't shown. */
  onOffer?: (offer: CommandOffer) => void;
  receipt?: Receipt | null;
  selectedKey?: string | null;
}) {
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const shown = onOffer ? hits : hits.filter((h) => h.kind !== 'offer');
  if (shown.length === 0) return null;
  const headings = [...new Set(shown.map((h) => headingOf(h, names)))];
  return (
    <View style={{ gap: space.md }}>
      {headings.map((heading) => (
        <View key={heading} style={{ gap: space.xs }}>
          <Label style={{ fontSize: size.tiny, paddingHorizontal: space.sm }}>{heading}</Label>
          {shown
            .filter((h) => headingOf(h, names) === heading)
            .map((h) => {
              const key = hitKey(h);
              const go = () => {
                const a = act(h);
                if (a) onGo(a);
              };
              if (h.kind === 'offer') {
                const { icon, fallback } = OFFER_ICON[h.offer.id];
                if (receipt?.id === h.offer.id) {
                  return (
                    <ResultRow key={key} tile={<OfferTile icon="checkmark" fallback="✓" done />} title={receipt.title} subtitle={receipt.subtitle}>
                      <Button title="Undo" kind="ghost" onPress={receipt.undo} />
                    </ResultRow>
                  );
                }
                const offer = h.offer;
                return <ResultRow key={key} tile={<OfferTile icon={icon} fallback={fallback} />} title={offer.title} subtitle={offer.subtitle} onPress={offer.changes && onOffer ? () => onOffer(offer) : undefined} inPlace selected={selectedKey === key} />;
              }
              if (h.kind === 'part') {
                const { icon, fallback } = PART_ICON[h.part.kind];
                const row = <ResultRow key={key} icon={icon} fallback={fallback} title={h.part.title} subtitle={h.part.subtitle} onPress={go} selected={selectedKey === key} />;
                if (!h.part.explain) return row;
                // A described sound says what is usually going on and what to listen for, above the controls to try.
                return (
                  <View key={key} style={{ gap: space.sm }}>
                    <View style={{ gap: space.xs, paddingHorizontal: space.sm }}>
                      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{h.part.explain.why}</Text>
                      <Label style={{ fontSize: size.tiny, marginTop: space.xs }}>Listen for</Label>
                      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{h.part.explain.listen}</Text>
                    </View>
                    {row}
                  </View>
                );
              }
              if (h.kind === 'command') {
                return (
                  <ResultRow key={key} icon="command" fallback="⌘" title={h.command.title} subtitle={h.command.subtitle} onPress={go} inPlace={h.command.stays} selected={selectedKey === key}>
                    <KeyBadge command={h.command} />
                  </ResultRow>
                );
              }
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
 * What the sheet's arrow keys and Return move through, in the order they're shown: the results other
 * than songs (a setting with a control is skipped, since Return can't say which way to set it, and so
 * is an offer that can't run or has run), then songs.
 */
function keyboardTargets(
  hits: readonly SpotlightHit[],
  songs: readonly SongMatch[],
  act: (h: SpotlightHit) => Act | null,
  receipt: Receipt | null,
  names: Headings,
): { key: string; target: { act: Act } | { offer: CommandOffer } }[] {
  const headings = [...new Set(hits.map((h) => headingOf(h, names)))];
  const grouped = headings.flatMap((heading) => hits.filter((h) => headingOf(h, names) === heading));
  const out: { key: string; target: { act: Act } | { offer: CommandOffer } }[] = [];
  for (const h of grouped) {
    if (h.kind === 'offer') {
      if (h.offer.changes && receipt?.id !== h.offer.id) out.push({ key: hitKey(h), target: { offer: h.offer } });
      continue;
    }
    if (h.kind === 'setting' && h.entry.control) continue;
    const a = act(h);
    if (a) out.push({ key: hitKey(h), target: { act: a } });
  }
  for (const m of songs) out.push({ key: `song:${m.song.id}`, target: { act: { href: { pathname: '/song/[id]', params: { id: m.song.id } } } } });
  return out;
}

/** An offer's icon: what it changes, or a check once it has run. */
function OfferTile({ icon, fallback, done }: { icon: SFSymbol; fallback: string; done?: boolean }) {
  const c = useColors();
  return (
    <View style={{ width: 32, height: 32, borderRadius: radius.sm, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={done ? c.accent : c.inkSoft} size={16} fallback={fallback} />
    </View>
  );
}

/** A song's result: the lyric line the search found, or its first, quoted like the song list does, the searched words in bold. */
function SongResult({ song, line, query, onPress, selected }: { song: SongSummary; line: string | null; query: string; onPress: () => void; selected?: boolean }) {
  const lyric = line ?? song.firstLine;
  return <ResultRow tile={<SongTile color={song.color} text={initialOf(song.title)} side={32} />} title={song.title.trim() || UNTITLED} subtitle={lyric ? `"${lyric}"` : undefined} bold={query} onPress={onPress} selected={selected} />;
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
  // Whether the track picked on the Tracks tab limits the search: its chip in the field, until removed.
  const [scoped, setScoped] = useState(true);
  const [selected, setSelected] = useState(0);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  // What to do once the sheet is gone: iOS pushes onto the stack under a sheet only after it has closed,
  // and a command runs on the screen under it, so it waits as well.
  const pending = useRef<Act | null>(null);

  useEffect(() => {
    if (visible) {
      setQuery(opening);
      setScoped(true);
      setSelected(0);
    }
  }, [visible]);
  useEffect(() => {
    setSelected(0);
    setReceipt(null);
  }, [query, scoped]);

  const { hits, pinned, values, headings, act, reading } = useSpotlightHits(query, SHEET_LIMIT, visible, scoped);
  const ordered = useMemo(() => sortSongs(songs, settings.songSort), [songs, settings.songSort]);
  const found = useMemo(() => sheetSongs(ordered, query), [ordered, query]);
  const targets = keyboardTargets(hits, found.shown, act, receipt, headings);
  // The songs changed last, as the Recent songs widget shows them, whichever order the list is in.
  const recentSongs = useMemo(() => sortSongs(songs, 'edited').slice(0, 3), [songs]);
  // The highlighted row only means something with a keyboard; a roomy window (an iPad, the Mac) is where one usually is.
  const [arrowed, setArrowed] = useState(false);
  const selectedKey = (roomy || arrowed) && query.trim() ? (targets[Math.min(selected, targets.length - 1)]?.key ?? null) : null;

  const perform = (a: Act) => {
    if ('href' in a) openRoute(router, a.href);
    else if ('run' in a) a.run();
  };
  const go = (a: Act) => {
    // A described sound's effect with no track picked searches for it, which lists it on every track.
    if ('query' in a) return setQuery(a.query);
    if (query.trim()) remember(query);
    pickedFrom = query;
    if ('run' in a && a.stays) return a.run();
    Keyboard.dismiss();
    if (Platform.OS === 'ios') {
      pending.current = a;
      onClose();
    } else {
      onClose();
      perform(a);
    }
  };

  // A change with its value runs here and the sheet stays, so its row can say what changed, with Undo.
  const runOffer = (offer: CommandOffer) => {
    const { changes, done } = offer;
    if (!values || !changes || !done) return;
    values.apply(offer, (undo) => {
      remember(query);
      setReceipt({
        id: offer.id,
        ...done,
        undo: () => {
          undo();
          setReceipt(null);
        },
      });
    });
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
    const href: Href = { pathname: '/', params: { q: query.trim() } };
    go({ run: () => router.dismissTo(href) });
  };

  const typed = query.trim() !== '';
  const nothing = typed && hits.length === 0 && found.shown.length === 0;
  const offering = !receipt && hits.some((h) => h.kind === 'offer' && h.offer.changes);

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      onDismiss={() => {
        const a = pending.current;
        pending.current = null;
        if (a) perform(a);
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
                const t = targets[Math.min(selected, targets.length - 1)];
                if (!t) return;
                if ('offer' in t.target) runOffer(t.target.offer);
                else go(t.target.act);
              }}
              placeholder={headings.track ? 'Search' : 'Search songs, scraps and settings'}
              label="Search"
              chip={headings.track ? { title: headings.track, onRemove: () => setScoped(false) } : undefined}
            />
          </View>
          <Button title="Cancel" kind="ghost" onPress={onClose} />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: space.smd, paddingTop: space.sm, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
        >
          {!typed ? (
            <>
              {/* With a track picked on the Tracks tab, its commands come first. */}
              <SpotlightHits hits={pinned} headings={headings} act={act} onGo={go} />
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
                    <SongResult key={s.id} song={s} line={null} query="" onPress={() => go({ href: { pathname: '/song/[id]', params: { id: s.id } } })} />
                  ))}
                </View>
              ) : null}
            </>
          ) : nothing && reading ? (
            <ResultsSkeleton />
          ) : nothing ? (
            <Empty icon="magnifyingglass" fallback="⌕" title="Nothing matches" body={`Try other words. Search looks through ${values ? "this song's sections, takes and tracks, " : ''}song titles and lyrics, commands, scraps, setlists, albums, screens and settings.`} />
          ) : (
            <>
              <SpotlightHits hits={hits} headings={headings} act={act} onGo={go} onOffer={runOffer} receipt={receipt} selectedKey={selectedKey} />
              {offering ? <Text style={{ color: c.inkFaint, fontSize: size.small, paddingHorizontal: space.sm }}>Tap a command to run it. Nothing changes until you do.</Text> : null}
              {found.shown.length > 0 ? (
                <View style={{ gap: space.xs }}>
                  <Label style={{ fontSize: size.tiny, paddingHorizontal: space.sm }}>Songs</Label>
                  {found.shown.map((m) => (
                    <SongResult key={m.song.id} song={m.song} line={m.line} query={query} selected={selectedKey === `song:${m.song.id}`} onPress={() => go({ href: { pathname: '/song/[id]', params: { id: m.song.id } } })} />
                  ))}
                  {found.more > 0 ? <ResultRow icon="music.note" fallback="♪" title={`Show all ${found.shown.length + found.more} songs`} onPress={showAll} /> : null}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </View>
    </SheetModal>
  );
}
