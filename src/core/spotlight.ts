import { UNTITLED_ALBUM } from './album';
import type { CommandOffer, CommandSpec } from './commands';
import type { SongPart } from './songSearch';
import { findScraps, type Scrap } from './scraps';
import { plain, searchSongs, type SongMatch } from './search';
import { SETTINGS_INDEX, type SettingsEntry } from './settingsIndex';
import type { Album, Setlist, SongSummary } from './types';

/**
 * Spotlight: one search field for everything that isn't inside a song. Songs are found the way the song
 * list finds them (`searchSongs`), and scraps the way Scraps does (`findScraps`); commands, screens,
 * settings, setlists and albums by their names and the other words someone might use for them. A change
 * typed with its value inside a song ("tempo 92", src/core/commands.ts) comes before everything, then
 * what matches inside the open song (src/core/songSearch.ts).
 *
 * The song list's own field is Spotlight, so everything other than songs is capped to a few rows
 * above them (`INLINE_LIMIT`): typing moves the songs down by at most that much. The sheet opened
 * from other screens shows a few more, and songs under them.
 */

/** The most results other than songs shown above the song list. */
export const INLINE_LIMIT = 3;
/** The most results other than songs in the sheet. */
export const SHEET_LIMIT = 5;
/** The most songs in the sheet before "Show all" takes the search to the song list. */
export const SHEET_SONG_LIMIT = 5;
/** Searches kept to offer again when the field is empty. */
export const RECENT_LIMIT = 5;
/**
 * Below this many letters only songs are searched: "a" would otherwise put a setting and a screen
 * over the songs on every first keystroke.
 */
export const MIN_OTHER_QUERY = 2;

/** The screens Spotlight opens, besides the ones a Settings row opens (`SettingsEntry.route`). */
export const SCREENS = [
  { id: 'songs', title: 'Songs', route: '/', keywords: ['song list', 'home', 'all songs'] },
  { id: 'scraps', title: 'Scraps', route: '/scraps', keywords: ['rummage bin', 'lines', 'ideas', 'recordings'] },
  { id: 'setlists', title: 'Albums and setlists', route: '/setlists', keywords: ['album', 'albums', 'ep', 'setlist', 'setlists', 'gig', 'show'] },
  { id: 'guitar', title: 'Guitar', route: '/guitar', keywords: ['amp', 'electric guitar', 'irig', 'play along', 'practice', 'tuner', 'metronome'] },
  { id: 'ear', title: 'Ear training', route: '/ear', keywords: ['intervals', 'chords', 'practice', 'drills'] },
  { id: 'activity', title: 'Activity', route: '/activity', keywords: ['jobs', 'working', 'progress', 'finished'] },
  { id: 'settings', title: 'Settings', route: '/settings', keywords: ['preferences', 'options'] },
] as const;

export type Screen = (typeof SCREENS)[number];

export type SpotlightHit =
  | { kind: 'offer'; offer: CommandOffer }
  | { kind: 'part'; part: SongPart }
  | { kind: 'command'; command: CommandSpec }
  | { kind: 'screen'; screen: Screen }
  | { kind: 'setting'; entry: SettingsEntry }
  | { kind: 'setlist'; setlist: Setlist }
  | { kind: 'album'; album: Album }
  | { kind: 'scrap'; scrap: Scrap };

export interface SpotlightSources {
  /** What the screens showing can do now (src/state/commands.ts). */
  commands: readonly CommandSpec[];
  /** The change the search asks for in the open song (`songOffers`), if any. */
  offers: readonly CommandOffer[];
  /** What matches inside the open song (`songParts`), best first. */
  parts: readonly SongPart[];
  scraps: readonly Scrap[];
  setlists: readonly Setlist[];
  albums: readonly Album[];
}

/** The order kinds come in when they match equally well. */
const KIND_ORDER: Record<SpotlightHit['kind'], number> = { offer: 0, part: 1, command: 2, screen: 3, setting: 4, setlist: 5, album: 6, scrap: 7 };

/**
 * How well a name matches every word of the search, or 0 when one is missing: 3 when each word starts
 * a word of the name ("rec" in "Recently Deleted"), 2 when each is somewhere in it, 1 when some are
 * only in `also` (a setting's group and other words).
 */
export function nameTier(name: string, words: readonly string[], also: readonly string[] = []): number {
  const n = plain(name);
  if (words.length === 0) return 0;
  const starts = n.split(/[^\p{L}\p{N}']+/u);
  if (words.every((w) => starts.some((s) => s.startsWith(w)))) return 3;
  if (words.every((w) => n.includes(w))) return 2;
  const hay = [n, ...also.map(plain)].join('\n');
  return words.every((w) => hay.includes(w)) ? 1 : 0;
}

/** A scrap's line as a result shows it: its first line of words, or "Recording" for one with none. */
export function scrapTitle(scrap: Pick<Scrap, 'text'>): string {
  return scrap.text.trim().split('\n')[0].trim() || 'Recording';
}

/** Everything other than songs that matches, best first, cut to `limit`; `total` counts what was cut too. */
export function spotlightHits(query: string, sources: SpotlightSources, limit: number): { hits: SpotlightHit[]; total: number } {
  const q = plain(query);
  if (q.length < MIN_OTHER_QUERY) return { hits: [], total: 0 };
  const words = q.split(' ');
  const scored: { hit: SpotlightHit; tier: number; at: number }[] = [];
  const add = (hit: SpotlightHit, tier: number) => {
    if (tier > 0) scored.push({ hit, tier, at: scored.length });
  };
  // An offer is the search read as a change, so nothing found by its words goes above it.
  for (const offer of sources.offers) add({ kind: 'offer', offer }, 4);
  // Already ranked by songParts; kept in its order, above anything outside the song that matches as well.
  sources.parts.forEach((part, i) => add({ kind: 'part', part }, 3 - i / 100));
  // A command for what's picked on the screen (a track) comes before the screen's own that match as well.
  for (const command of sources.commands) {
    const tier = nameTier(command.title, words, command.keywords);
    add({ kind: 'command', command }, tier && tier + (command.context ? 0.5 : 0));
  }
  for (const screen of SCREENS) add({ kind: 'screen', screen }, nameTier(screen.title, words, screen.keywords));
  for (const entry of SETTINGS_INDEX) add({ kind: 'setting', entry }, nameTier(entry.title, words, [...(entry.group ? [entry.group] : []), ...entry.keywords]));
  for (const setlist of sources.setlists) add({ kind: 'setlist', setlist }, nameTier(setlist.name || 'Setlist', words));
  for (const album of sources.albums) add({ kind: 'album', album }, nameTier(album.name.trim() || UNTITLED_ALBUM, words));
  // Scraps match as Scraps' own search does; one whose words hold the search ranks above one matched by a tag.
  for (const scrap of findScraps(sources.scraps, query, null, 'all')) add({ kind: 'scrap', scrap }, Math.max(1, nameTier(scrap.text, words)));
  scored.sort((a, b) => b.tier - a.tier || KIND_ORDER[a.hit.kind] - KIND_ORDER[b.hit.kind] || a.at - b.at);
  return { hits: scored.slice(0, limit).map((s) => s.hit), total: scored.length };
}

/** The songs the sheet shows, in the song list's order, and how many more "Show all" would bring. */
export function sheetSongs(songs: readonly SongSummary[], query: string): { shown: SongMatch[]; more: number } {
  if (!plain(query)) return { shown: [], more: 0 };
  const all = searchSongs(songs, query);
  return { shown: all.slice(0, SHEET_SONG_LIMIT), more: Math.max(0, all.length - SHEET_SONG_LIMIT) };
}

/** The recent searches with this one first: once each (case and spacing don't count), at most `RECENT_LIMIT`. */
export function rememberSearch(recent: readonly string[], query: string): string[] {
  const q = query.replace(/\s+/g, ' ').trim();
  if (!q) return [...recent];
  return [q, ...recent.filter((r) => plain(r) !== plain(q))].slice(0, RECENT_LIMIT);
}
