import { controlMatches, recentControlMatches, type ControlMatch, type RecentControl } from './effectSearch';
import type { ControlStep } from './effectOrder';
import { nameTier } from './spotlight';
import { plain } from './search';
import { formatTime } from './timeline';
import type { Song } from './types';

/**
 * Spotlight inside the open song (src/core/spotlight.ts): its sections, takes, tracks and things to work
 * on, found by their names and words, and the song's own panels (Song details, the mixer's strips and buttons)
 * by their names and other words. Each says where it is (`SongTarget`); the song screen goes there.
 */

/** What the Tracks tab opens: a track's or a section's panel, or one of the mixer's strips or buttons. */
export type LayersTarget =
  | { kind: 'track'; id: string }
  /** One of a track's effects, or its Real room, alone in the panel under the timeline (src/core/effectSearch.ts). */
  | { kind: 'effect'; track: string; effect: ControlStep }
  /** `at`: the song time to bring into view, inside the clip (a lyric line's Show on Tracks). */
  | { kind: 'clip'; id: string; at?: number }
  | { kind: 'section'; id: string; loop?: boolean }
  | { kind: 'songReverb' }
  | { kind: 'songEcho' }
  | { kind: 'wholeMix' }
  | { kind: 'compare' }
  | { kind: 'mixVersions' }
  | { kind: 'mixCheck' };

/** Where in the song a result goes. */
export type SongTarget = { tab: 'lyrics'; at: 'workOn' | 'font' } | { tab: 'takes'; take: string } | { tab: 'layers'; open: LayersTarget } | SheetTarget;

/** A result that opens a sheet over whichever tab is showing, rather than going to a tab: Song details. */
export type SheetTarget = { sheet: 'details' };

/** Where a result goes: a part of the song, or another search, for a goal's effect with no track picked (src/core/soundGoals.ts). */
export type PartTarget = SongTarget | { search: string };

export interface SongPart {
  /** Unique among the song's results. */
  id: string;
  kind: 'section' | 'take' | 'track' | 'workOn' | 'panel' | 'control';
  title: string;
  subtitle?: string;
  target: PartTarget;
  /** The heading to show it under in place of the song's name: the picked track's, for its effects, or a goal's. */
  context?: string;
  /** Under a goal's heading, on its first control: why it happens and what to listen for. */
  explain?: { why: string; listen: string };
}

/** The name of the per-song font control: an instrumental has chords and sections but no lyrics. */
export function songFontTitle(song: Pick<Song, 'instrumental'>): string {
  return song.instrumental ? 'Chart font' : 'Lyrics font';
}

/** The song's panels Spotlight opens, by the names they show and other words someone might use. */
export const SONG_PANELS: readonly { id: string; title: string; subtitle?: string; keywords: readonly string[]; target: SongTarget }[] = [
  { id: 'details', title: 'Song details', subtitle: 'Title, key, tempo, capo and tuning', keywords: ['tempo', 'bpm', 'key', 'capo', 'tuning', 'drop d', 'dadgad', 'status', 'time signature', 'color', 'cover', 'artist', 'tap tempo'], target: { sheet: 'details' } },
  { id: 'lyricsFont', title: 'Lyrics font', subtitle: 'This song only', keywords: ['font', 'typeface', 'lettering', 'lyrics', 'chart'], target: { tab: 'lyrics', at: 'font' } },
  { id: 'workOn', title: 'To work on', keywords: ['notes', 'to do', 'todo', 'fix', 'practice'], target: { tab: 'lyrics', at: 'workOn' } },
  { id: 'songReverb', title: 'Song reverb', keywords: ['reverb', 'room', 'space', 'hall'], target: { tab: 'layers', open: { kind: 'songReverb' } } },
  { id: 'songEcho', title: 'Song echo', keywords: ['echo', 'delay'], target: { tab: 'layers', open: { kind: 'songEcho' } } },
  { id: 'wholeMix', title: 'Whole mix', subtitle: 'EQ, saturation, Glue and width', keywords: ['master', 'mastering', 'eq', 'width', 'mono', 'saturation'], target: { tab: 'layers', open: { kind: 'wholeMix' } } },
  { id: 'compare', title: 'Compare with a reference', keywords: ['reference', 'a/b', 'ab', 'match'], target: { tab: 'layers', open: { kind: 'compare' } } },
  { id: 'mixVersions', title: 'Mix versions', keywords: ['versions', 'save the mix', 'snapshot'], target: { tab: 'layers', open: { kind: 'mixVersions' } } },
  { id: 'mixCheck', title: 'Check the mix', keywords: ['check', 'loudness', 'clipping', 'problems'], target: { tab: 'layers', open: { kind: 'mixCheck' } } },
];

/** The most results from inside the song in the sheet. */
export const SONG_PART_LIMIT = 5;

/**
 * What in the open song matches, best first: by name, then by where it is (sections first), then in the
 * song's order. A track's effects are found by their names too (`controlMatches`), the picked track's
 * (`picked`, the one picked on the Tracks tab) first.
 */
export function songParts(query: string, song: Song, picked: string | null, limit = SONG_PART_LIMIT): SongPart[] {
  const q = plain(query);
  if (q.length < 2) return [];
  const words = q.split(' ');
  const scored: { part: SongPart; tier: number; at: number }[] = [];
  const add = (part: SongPart, tier: number) => {
    if (tier > 0) scored.push({ part, tier, at: scored.length });
  };
  for (const s of song.sections) {
    add({ id: `section:${s.id}`, kind: 'section', title: s.name.trim() || 'Section', subtitle: `${formatTime(s.start)} to ${formatTime(s.end)}`, target: { tab: 'layers', open: { kind: 'section', id: s.id } } }, nameTier(s.name, words));
  }
  for (const t of song.tracks) {
    add({ id: `track:${t.id}`, kind: 'track', title: t.name.trim() || 'Track', subtitle: t.isGroup ? 'Group' : 'Track', target: { tab: 'layers', open: { kind: 'track', id: t.id } } }, nameTier(t.name, words));
  }
  // A take's note is found too, a little below its name.
  for (const t of [...song.takes].reverse()) {
    add({ id: `take:${t.id}`, kind: 'take', title: t.name.trim() || 'Take', subtitle: t.note.trim() ? t.note.trim().split('\n')[0] : 'Take', target: { tab: 'takes', take: t.id } }, nameTier(t.name, words, [t.note]));
  }
  for (const w of song.workOn ?? []) {
    if (w.fixedAt) continue;
    add({ id: `workOn:${w.id}`, kind: 'workOn', title: w.text.trim(), subtitle: 'To work on', target: { tab: 'lyrics', at: 'workOn' } }, nameTier(w.text, words));
  }
  for (const m of controlMatches(query, song, picked)) add(controlPart(m), m.tier);
  for (const p of SONG_PANELS) {
    const title = p.id === 'lyricsFont' ? songFontTitle(song) : p.title;
    add({ id: `panel:${p.id}`, kind: 'panel', title, subtitle: p.subtitle, target: p.target }, nameTier(title, words, p.keywords));
  }
  scored.sort((a, b) => b.tier - a.tier || a.at - b.at);
  return scored.slice(0, limit).map((s) => s.part);
}

/** A found effect as a result. */
function controlPart(m: ControlMatch): SongPart {
  const target: SongTarget = { tab: 'layers', open: m.target.kind === 'effect' ? { kind: 'effect', track: m.target.track, effect: m.target.effect } : { kind: 'wholeMix' } };
  return { id: m.id, kind: 'control', title: m.title, subtitle: m.subtitle, target, ...(m.context ? { context: m.context } : {}) };
}

/** The picked track's effects opened lately, for the empty field (`recentControlMatches`). */
export function recentParts(song: Song, picked: string | null, recent: readonly RecentControl[]): SongPart[] {
  return recentControlMatches(song, picked, recent).map(controlPart);
}
