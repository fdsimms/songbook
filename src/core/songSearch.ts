import { nameTier } from './spotlight';
import { plain } from './search';
import { formatTime } from './timeline';
import type { Song } from './types';

/**
 * Spotlight inside the open song (src/core/spotlight.ts): its sections, takes, tracks and things to work
 * on, found by their names and words, and the song's own panels (Song details, the rows under the tracks)
 * by their names and other words. Each says where it is (`SongTarget`); the song screen goes there.
 */

/** What the Tracks tab opens: a track's or a section's panel, or one of the rows under the tracks. */
export type LayersTarget =
  | { kind: 'track'; id: string }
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

export interface SongPart {
  /** Unique among the song's results. */
  id: string;
  kind: 'section' | 'take' | 'track' | 'workOn' | 'panel';
  title: string;
  subtitle?: string;
  target: SongTarget;
}

/** The song's panels Spotlight opens, by the names they show and other words someone might use. */
export const SONG_PANELS: readonly { id: string; title: string; subtitle?: string; keywords: readonly string[]; target: SongTarget }[] = [
  { id: 'details', title: 'Song details', subtitle: 'Title, key, tempo and capo', keywords: ['tempo', 'bpm', 'key', 'capo', 'status', 'time signature', 'color', 'cover', 'artist', 'tap tempo'], target: { sheet: 'details' } },
  { id: 'lyricsFont', title: 'Lyrics font', subtitle: 'This song only', keywords: ['font', 'typeface', 'lettering'], target: { tab: 'lyrics', at: 'font' } },
  { id: 'workOn', title: 'To work on', keywords: ['notes', 'to do', 'todo', 'fix', 'practice'], target: { tab: 'lyrics', at: 'workOn' } },
  { id: 'songReverb', title: 'Song reverb', keywords: ['reverb', 'room', 'space', 'hall'], target: { tab: 'layers', open: { kind: 'songReverb' } } },
  { id: 'songEcho', title: 'Song echo', keywords: ['echo', 'delay'], target: { tab: 'layers', open: { kind: 'songEcho' } } },
  { id: 'wholeMix', title: 'Whole mix', subtitle: 'EQ, saturation, Glue and width', keywords: ['master', 'mastering', 'eq', 'glue', 'compression', 'width', 'mono', 'saturation'], target: { tab: 'layers', open: { kind: 'wholeMix' } } },
  { id: 'compare', title: 'Compare with a reference', keywords: ['reference', 'a/b', 'ab', 'match'], target: { tab: 'layers', open: { kind: 'compare' } } },
  { id: 'mixVersions', title: 'Mix versions', keywords: ['versions', 'save the mix', 'snapshot'], target: { tab: 'layers', open: { kind: 'mixVersions' } } },
  { id: 'mixCheck', title: 'Check the mix', keywords: ['check', 'loudness', 'clipping', 'problems'], target: { tab: 'layers', open: { kind: 'mixCheck' } } },
];

/** The most results from inside the song in the sheet. */
export const SONG_PART_LIMIT = 5;

/** What in the open song matches, best first: by name, then by where it is (sections first), then in the song's order. */
export function songParts(query: string, song: Song, limit = SONG_PART_LIMIT): SongPart[] {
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
  for (const p of SONG_PANELS) add({ id: `panel:${p.id}`, kind: 'panel', title: p.title, subtitle: p.subtitle, target: p.target }, nameTier(p.title, words, p.keywords));
  scored.sort((a, b) => b.tier - a.tier || a.at - b.at);
  return scored.slice(0, limit).map((s) => s.part);
}
