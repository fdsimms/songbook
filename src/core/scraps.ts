import { newId } from './id';
import { storedTakeDb } from './boost';
import { mergeFields, mergeTags } from './merge';
import { mergeText } from './mergeText';
import { parseSavedSound, type SavedSound } from './savedSounds';
import { scrapPlayOf, withScrapPlay, type ScrapChord } from './scrapPlay';
import { editSong, newSong } from './song';
import { checked, isPlainName } from './storedNames';
import { defaultSongColor, type SongColorKey } from './songColor';
import type { Song } from './types';

/**
 * The rummage bin: loose ideas that aren't a song yet (a line, a title, a chord change, a hummed
 * melody), kept to reach for while writing another song. Each scrap is its own pair of files in the
 * songs folder's `Scraps` folder (`Library.saveScrap`): `<id>.json`, and `<id>.m4a` beside it for a
 * recorded one. One file per scrap, so two devices adding scraps at once never touch the same file.
 */

export interface ScrapUse {
  songId: string;
  /** The song's title when the scrap was used, for "Used in Porch Light" after the song is renamed or gone. */
  title: string;
  at: string;
}

export interface Scrap {
  version: 1;
  id: string;
  /** What was typed: a line, a title, anything. Can be blank for a recording. */
  text: string;
  /** Lowercase, no repeats, in the order given. */
  tags: string[];
  /** The recording's file name in the Scraps folder, or null for a scrap that's only words. */
  audio: string | null;
  /** The recording's length in seconds (0 without one). */
  duration: number;
  createdAt: string;
  updatedAt: string;
  /** Each song it was put in, the latest use first, once per song. */
  usedIn: ScrapUse[];
  /** How far its recording plays turned up, in dB, with the file left as recorded (`Take.db`, src/core/boost.ts); the take it's put in as keeps it. Absent is 0. */
  db?: number;
  /** How to play it again later (src/core/scrapPlay.ts), all absent when never set. The six open strings as pitch classes, lowest first; absent is standard tuning. */
  tuning?: number[];
  /** The fret the capo is on, 1 to 11. Absent is none. */
  capo?: number;
  /** The key it's played in, e.g. "Bm". */
  key?: string;
  /** Beats a minute, counting quarter notes. */
  bpm?: number;
  /** What the person wrote about how it goes, e.g. "Fingerpicked, thumb on the low string". */
  howTo?: string;
  /** Chords written as the fret held on each string, in the tuning and capo above. */
  chords?: ScrapChord[];
  /**
   * The sound a guitar was heard through while this was recorded (the Guitar tab, src/core/guitar.ts), which the dry recording plays
   * back through and takes into a song. Its plugins' settings are kept where a saved sound's are, under its own id. Absent is as recorded.
   */
  sound?: SavedSound;
}

export function newScrap(text: string, tags: string[], now: Date, audio: { file: string; duration: number } | null = null): Scrap {
  const at = now.toISOString();
  return { version: 1, id: newId(now), text: text.trim(), tags: cleanTags(tags), audio: audio?.file ?? null, duration: audio?.duration ?? 0, createdAt: at, updatedAt: at, usedIn: [] };
}

/** The file a recorded scrap's audio goes in: named by the scrap, with the recording's own extension. */
export function scrapAudioFile(id: string, ext: string): string {
  return `${id}.${ext.replace(/^\./, '') || 'm4a'}`;
}

export function editScrap(scrap: Scrap, changes: Partial<Pick<Scrap, 'text' | 'tags'>>, now: Date): Scrap {
  return {
    ...scrap,
    ...(changes.text !== undefined ? { text: changes.text } : {}),
    ...(changes.tags !== undefined ? { tags: cleanTags(changes.tags) } : {}),
    updatedAt: now.toISOString(),
  };
}

/** What a scrap's two fields hold while it's open in the list: its words, and its tags in one line. */
export interface ScrapFields {
  text: string;
  tagsText: string;
}

export function scrapFields(scrap: Scrap): ScrapFields {
  return { text: scrap.text, tagsText: scrap.tags.join(', ') };
}

/**
 * What the person changed in the fields since they were filled from `filled`. Compared with that and never
 * with the scrap as it is now: when another device changed it since, a field nobody typed in still holds
 * the old words, and saving those would undo the other device's edit.
 */
export function typedChanges(filled: Scrap, typed: ScrapFields): Partial<Pick<Scrap, 'text' | 'tags'>> {
  const text = typed.text.trim();
  const tags = parseTags(typed.tagsText);
  return { ...(text !== filled.text.trim() ? { text } : {}), ...(tags.join(',') !== filled.tags.join(',') ? { tags } : {}) };
}

/** The fields once the scrap they were filled from (`filled`) is now `scrap`: one typed in keeps what was typed, the other shows the scrap as it is. */
export function refilledFields(filled: Scrap, scrap: Scrap, typed: ScrapFields): ScrapFields {
  const changes = typedChanges(filled, typed);
  const now = scrapFields(scrap);
  return {
    // Left as typed when it already says the same, so a space just typed at the end isn't taken away.
    text: changes.text !== undefined || typed.text.trim() === scrap.text.trim() ? typed.text : now.text,
    tagsText: changes.tags !== undefined || parseTags(typed.tagsText).join(',') === scrap.tags.join(',') ? typed.tagsText : now.tagsText,
  };
}

/**
 * Two devices' changes to a scrap since `base`, as `mergeSong` does for a song: a field changed here wins,
 * otherwise the other's is kept; its words and how to play it merge a line at a time, tags one at a time,
 * and every song either put it in stays in "Used in".
 */
export function mergeScrap(base: Scrap, ours: Scrap, theirs: Scrap): Scrap {
  const gone = new Set(base.usedIn.map((u) => u.songId).filter((id) => ![ours, theirs].every((s) => s.usedIn.some((u) => u.songId === id))));
  const uses = new Map<string, ScrapUse>();
  for (const u of [...ours.usedIn, ...theirs.usedIn]) if (!gone.has(u.songId) && !(uses.has(u.songId) && uses.get(u.songId)!.at >= u.at)) uses.set(u.songId, u);
  const howTo = mergeText(base.howTo ?? '', ours.howTo ?? '', theirs.howTo ?? '').text;
  return {
    ...mergeFields(base, ours, theirs, ['text', 'howTo', 'tags', 'usedIn', 'updatedAt']),
    text: mergeText(base.text, ours.text, theirs.text).text,
    ...(howTo ? { howTo } : {}),
    tags: mergeTags(base.tags, ours.tags, theirs.tags),
    usedIn: [...uses.values()].sort((a, b) => (a.at > b.at ? -1 : a.at < b.at ? 1 : 0)),
    updatedAt: ours.updatedAt > theirs.updatedAt ? ours.updatedAt : theirs.updatedAt,
  };
}

/** Notes that the scrap went into this song: the use moves to the front, one per song. */
export function markUsed(scrap: Scrap, song: { id: string; title: string }, now: Date): Scrap {
  const use: ScrapUse = { songId: song.id, title: song.title, at: now.toISOString() };
  return { ...scrap, usedIn: [use, ...scrap.usedIn.filter((u) => u.songId !== song.id)], updatedAt: now.toISOString() };
}

/** Tags typed into one field: "Title, sad  chorus" is title, sad and chorus. A leading # is dropped. */
export function parseTags(typed: string): string[] {
  return cleanTags(typed.split(/[,\s]+/));
}

function cleanTags(tags: readonly string[]): string[] {
  const out: string[] = [];
  for (const t of tags) {
    const tag = t.trim().replace(/^#+/, '').toLowerCase();
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

/** Every tag in use, the most used first (then alphabetical), for the filter. */
export function allTags(scraps: readonly Scrap[]): string[] {
  const count = new Map<string, number>();
  for (const s of scraps) for (const t of s.tags) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || a.localeCompare(b));
}

export type ScrapKind = 'all' | 'lyrics' | 'music';

/** Music is a scrap with a recording or chords, whatever words it has too; lyrics is every other one. */
export function isOfKind(scrap: Scrap, kind: ScrapKind): boolean {
  if (kind === 'all') return true;
  const music = !!scrap.audio || !!scrap.chords?.length;
  return kind === 'music' ? music : !music;
}

/**
 * The scraps to show, newest first: those of `kind` with `tag` (when one is picked) whose words or tags hold
 * every word of `query`, ignoring case and punctuation. A recording with no words still matches a
 * blank query. `keep` is a scrap shown whatever its kind: the one open for changes, which adding a
 * chord would otherwise take out of the list mid-edit.
 */
export function findScraps(scraps: readonly Scrap[], query: string, tag: string | null, kind: ScrapKind, keep: string | null = null): Scrap[] {
  const words = normalize(query).split(' ').filter(Boolean);
  return scraps
    .filter((s) => s.id === keep || isOfKind(s, kind))
    .filter((s) => !tag || s.tags.includes(tag))
    .filter((s) => {
      if (words.length === 0) return true;
      const hay = normalize(`${s.text} ${s.tags.join(' ')}`);
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** What the list of scraps is narrowed to: a kind and a tag, each on its own or both at once. */
export interface ScrapFilter {
  kind: ScrapKind;
  tag: string | null;
}

export const ALL_SCRAPS: ScrapFilter = { kind: 'all', tag: null };

/**
 * The row of choices over the scraps: All, Lyrics, Music, then every tag, with the filter each one gives when it's
 * tapped. All is on only when nothing is left out and puts everything back; tapping a kind or a tag that's on turns it off.
 */
export function filterChoices(filter: ScrapFilter, tags: readonly string[]): { title: string; on: boolean; next: ScrapFilter }[] {
  const kind = (k: 'lyrics' | 'music', title: string) => ({ title, on: filter.kind === k, next: { ...filter, kind: filter.kind === k ? ('all' as const) : k } });
  return [
    { title: 'All', on: filter.kind === 'all' && filter.tag === null, next: ALL_SCRAPS },
    kind('lyrics', 'Lyrics'),
    kind('music', 'Music'),
    ...tags.map((t) => ({ title: `#${t}`, on: filter.tag === t, next: { ...filter, tag: filter.tag === t ? null : t } })),
  ];
}

/** The filter with whatever would leave `scrap` out taken off: one just added always shows. */
export function filterShowing(filter: ScrapFilter, scrap: Scrap): ScrapFilter {
  const tag = filter.tag !== null && !scrap.tags.includes(filter.tag) ? null : filter.tag;
  const kind = isOfKind(scrap, filter.kind) ? filter.kind : 'all';
  return tag === filter.tag && kind === filter.kind ? filter : { kind, tag };
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Puts a scrap's words into lyrics at the cursor, as lines of their own: a line break is added
 * before them unless the cursor is at the start of a line, and after them unless it's at the end of
 * one. Returns the new lyrics and where the cursor goes (just after the words).
 */
export function insertScrap(lyrics: string, cursor: number, text: string): { lyrics: string; cursor: number } {
  const at = Math.max(0, Math.min(lyrics.length, cursor));
  const words = text.trim();
  if (!words) return { lyrics, cursor: at };
  const before = at > 0 && lyrics[at - 1] !== '\n' ? '\n' : '';
  const after = at < lyrics.length && lyrics[at] !== '\n' ? '\n' : '';
  const inserted = before + words + after;
  return { lyrics: lyrics.slice(0, at) + inserted + lyrics.slice(at), cursor: at + before.length + words.length };
}

export function serializeScrap(scrap: Scrap): string {
  return JSON.stringify(scrap, null, 2);
}

/** Reads a scrap's file, filling in anything missing so an older or hand-edited file still opens. */
export function parseScrap(text: string): Scrap {
  const raw = JSON.parse(text) as Partial<Scrap> & Record<string, unknown>;
  if (typeof raw.id !== 'string' || !raw.id) throw new Error('A scrap needs an id.');
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString();
  return {
    version: 1,
    // A recording dropped into Scraps by hand is a scrap by its file's name, so it isn't held to letters and digits.
    id: checked(raw.id, isPlainName),
    text: typeof raw.text === 'string' ? raw.text : '',
    tags: Array.isArray(raw.tags) ? cleanTags(raw.tags.filter((t): t is string => typeof t === 'string')) : [],
    audio: typeof raw.audio === 'string' && raw.audio ? checked(raw.audio, isPlainName) : null,
    duration: typeof raw.duration === 'number' && Number.isFinite(raw.duration) ? Math.max(0, raw.duration) : 0,
    createdAt,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt,
    usedIn: Array.isArray(raw.usedIn)
      ? raw.usedIn.filter((u): u is ScrapUse => !!u && typeof u === 'object' && typeof (u as ScrapUse).songId === 'string').map((u) => ({
          songId: u.songId,
          title: typeof u.title === 'string' ? u.title : '',
          at: typeof u.at === 'string' ? u.at : createdAt,
        }))
      : [],
    ...scrapDb(raw.db),
    ...scrapPlayOf(raw),
    ...scrapSound(raw.sound),
  };
}

/** One it can't make sense of is left out: the recording still plays, as recorded. */
function scrapSound(raw: unknown): Pick<Scrap, 'sound'> {
  if (!raw || typeof raw !== 'object') return {};
  const sound = parseSavedSound(JSON.stringify(raw));
  return sound ? { sound } : {};
}

/** A recording's own level (`Scrap.db`), kept only when it's turned up. */
function scrapDb(v: unknown): Pick<Scrap, 'db'> {
  const db = typeof v === 'number' ? storedTakeDb(v) : undefined;
  return db !== undefined ? { db } : {};
}

/** A scrap's own color, one of the songs' (src/core/songColor.ts): given by its id, so it's the same on every device, and kept by a song started from it. */
export function scrapColor(scrap: Pick<Scrap, 'id'>): SongColorKey {
  return defaultSongColor(scrap.id);
}

/** The name a recorded scrap's take gets in a song: its words' first line, kept short, or "Scrap recording". */
export function scrapTakeName(scrap: Scrap): string {
  const line = scrap.text.split('\n')[0].trim();
  if (!line) return 'Scrap recording';
  return line.length > 40 ? `${line.slice(0, 39).trimEnd()}…` : line;
}

/**
 * A new song started from a scrap. A scrap of words becomes the song's lyrics, and the song is named
 * after their first line as typing names it. A recorded scrap goes in as the song's first take (added
 * once the song is saved, `scrapToNewSong` in src/state/useScraps.ts), and its words, when it has any,
 * name the song and the take: a recording's words more often say what it is than hold its lyrics. `name`
 * is the song's name when nothing else names it. The song keeps the scrap's color.
 */
export function songFromScrap(scrap: Scrap, name: string, now: Date): Song {
  const song = { ...newSong(name, now), color: scrapColor(scrap) };
  // What was needed to play it again (tuning, capo, key, tempo, its note) goes with it, whichever way it started.
  if (scrap.audio) return withScrapPlay(scrap.text.trim() ? { ...song, title: scrapTakeName(scrap) } : song, scrap, now);
  return withScrapPlay(editSong(song, { lyrics: scrap.text }, now), scrap, now);
}
