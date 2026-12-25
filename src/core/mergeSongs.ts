import { sampleFiles } from './drumSamples';
import { freeName } from './clipboard';
import { newId } from './id';
import type { Library } from './library';
import { trashedFile } from './trash';
import type { Album, Setlist, Song, Track } from './types';
import type { Scrap } from './scraps';
import { versionTrackMixes, wholeMixesOf } from './mixVersions';
import { pluginStateFiles } from './plugins';
import { roomFiles } from './realRoom';
import { savedLyricsFile } from './savedLyrics';
import { UNTITLED } from './song';

/**
 * Merging one song into another (the song screen's More, Merge into another song): for a song started
 * by mistake when the idea already had a song. `into` is the song that stays; `from` moves to Recently
 * Deleted once everything it had is in `into`, so a merge picked by mistake can be taken back from there.
 *
 * What `from` brings, added to what `into` has: its lyrics (after `into`'s, a blank line between), its
 * takes, tracks (with every setting, names made unique), sections, notes, tags, things to work on, line
 * versions, drafts of the lyrics, rhyme corrections, how sure each line is and Learn progress, its deleted takes, and the lyrics
 * it saved under a name (src/core/savedLyrics.ts). `into` keeps its own song
 * details, and only those it hasn't set (no key, no tempo...) are filled in from `from`; its title,
 * status, color, font, song reverb, song echo, whole-mix effects and mix versions stay as they were.
 */
export function mergeSongs(into: Song, from: Song, now: Date): Song {
  const takeIds = new Set(into.takes.map((t) => t.id));
  const { tracks, idOf } = tracksToBring(into, from, now);
  const merged: Song = {
    ...into,
    lyrics: joinText(into.lyrics, from.lyrics),
    notes: joinText(into.notes, from.notes),
    tags: [...into.tags, ...from.tags.filter((t) => !into.tags.includes(t))],
    takes: [...into.takes, ...from.takes.filter((t) => !takeIds.has(t.id))],
    tracks: [...into.tracks, ...tracks],
    sections: byId(into.sections, from.sections),
    updatedAt: now.toISOString(),
  };
  const lists = { recall: byId(into.recall, from.recall), alternates: byId(into.alternates, from.alternates), drafts: byId(into.drafts, from.drafts), rhymeOverrides: byId(into.rhymeOverrides, from.rhymeOverrides), workOn: byId(into.workOn, from.workOn), sureness: byId(into.sureness, from.sureness) };
  for (const [k, v] of Object.entries(lists)) if (v.length > 0) Object.assign(merged, { [k]: v });
  const fromDeleted = from.deletedTakes?.map((d) => ({ ...d, clips: d.clips.map((c) => ({ ...c, trackId: idOf(c.trackId) })) }));
  const deleted = byId(into.deletedTakes, fromDeleted).filter((d) => !takeIds.has(d.take.id));
  if (deleted.length > 0) merged.deletedTakes = deleted;
  return fillDetails(merged, from);
}

/**
 * The tracks `from` brings, and the id each of its tracks has in the merged song. Both songs can have a
 * track with one id: pasting clips into another song makes their track there with the same id
 * (src/core/clipboard.ts), and a duplicated song keeps every id. Such a track comes in as one of its own,
 * under a new id, unless it is the same in both, since leaving it out would lose what is only on this one.
 */
function tracksToBring(into: Song, from: Song, now: Date): { tracks: Track[]; idOf: (id: string) => string } {
  const there = new Map(into.tracks.map((t) => [t.id, t]));
  const content = (t: Track) => JSON.stringify({ ...t, name: '', solo: false, color: undefined });
  const bringing = from.tracks.filter((t) => !there.has(t.id) || content(there.get(t.id)!) !== content(t));
  const ids = new Map(bringing.filter((t) => there.has(t.id)).map((t) => [t.id, newId(now)]));
  const idOf = (id: string) => ids.get(id) ?? id;
  const names = new Set(into.tracks.map((t) => t.name));
  const tracks = bringing.map((t): Track => {
    const name = freeName(t.name, names);
    names.add(name);
    // A track soloed in the other song would silence every track already here, and its color is one of that song's.
    const { color: _theirs, ...rest } = t;
    const own: Track = { ...rest, id: idOf(t.id), name, solo: false, ...(t.group ? { group: idOf(t.group) } : {}), ...(t.duck ? { duck: { ...t.duck, under: idOf(t.duck.under) } } : {}) };
    // Its clips can be on both tracks too, and a clip is found by its id alone.
    return ids.has(t.id) ? { ...own, clips: t.clips.map((c) => ({ ...c, id: newId(now) })), ...(t.lanes ? { lanes: t.lanes.map((c) => ({ ...c, id: newId(now) })) } : {}) } : own;
  });
  return { tracks, idOf };
}

/** `into`'s song details, with those it hasn't set taken from `from`. A cover's artist and original key only go onto a cover. */
function fillDetails(into: Song, from: Song): Song {
  const out = { ...into };
  if (!out.key.trim() && from.key.trim()) out.key = from.key;
  if (out.bpm === null && from.bpm !== null) {
    // A tempo counts beats of the signature it was set in, so the signature comes with it.
    out.bpm = from.bpm;
    out.beatsPerBar = from.beatsPerBar;
    if (from.beatUnit !== undefined) out.beatUnit = from.beatUnit;
    else delete out.beatUnit;
    if (from.grouping !== undefined) out.grouping = from.grouping;
    else delete out.grouping;
    // And where its bars start, since a grid's bars are only where they are with both.
    if (from.barOne !== undefined) out.barOne = from.barOne;
    else delete out.barOne;
  }
  if (out.countInBars === undefined && from.countInBars !== undefined) out.countInBars = from.countInBars;
  if (out.capo === undefined && from.capo !== undefined) out.capo = from.capo;
  if (out.tuning === undefined && from.tuning !== undefined) out.tuning = from.tuning;
  if (out.streamReference === undefined && from.streamReference !== undefined) out.streamReference = from.streamReference;
  if (out.kind === 'cover') {
    if (!out.artist?.trim() && from.artist?.trim()) out.artist = from.artist;
    if (!out.originalKey?.trim() && from.originalKey?.trim()) out.originalKey = from.originalKey;
    if (out.original === undefined && from.original !== undefined) out.original = from.original;
  }
  return out;
}

/** Two texts one after the other with a blank line between, or whichever isn't blank. */
function joinText(first: string, second: string): string {
  if (!second.trim()) return first;
  if (!first.trim()) return second;
  return `${first.replace(/\s+$/, '')}\n\n${second.replace(/^\s*\n/, '')}`;
}

/** `first`, then those of `second` whose id it hasn't got. */
function byId<T extends { id: string }>(first: readonly T[] | undefined, second: readonly T[] | undefined): T[] {
  const have = new Set((first ?? []).map((x) => x.id));
  return [...(first ?? []), ...(second ?? []).filter((x) => !have.has(x.id))];
}

/**
 * The files of `from`'s folder the merged song names, each relative to a song's folder: every take's
 * recording, the cleaned and tuned copies its tracks play, the rooms they were recorded in and their plugins' settings (`needed`), and a
 * deleted take's file, wherever it waits (`trashed`: in `deleted/`, or still in `audio/` when moving it
 * there failed; one that's in neither is left out, as it is when the take is restored).
 */
export function mergeFiles(from: Song): { needed: string[]; trashed: string[][] } {
  const needed = new Set<string>(from.takes.map((t) => t.file));
  for (const t of from.tracks) for (const made of [...Object.values(t.cleaned ?? {}), ...Object.values(t.tuned ?? {})]) needed.add(made.file);
  for (const f of pluginStateFiles(from.tracks)) needed.add(f);
  for (const f of roomFiles(from.tracks)) needed.add(f);
  for (const t of from.tracks) for (const f of sampleFiles(t.drums?.rows)) needed.add(f);
  return { needed: [...needed], trashed: (from.deletedTakes ?? []).map((d) => [trashedFile(d.take.file), d.take.file]) };
}

/**
 * The files an exact copy of `from` names, as `mergeFiles` lists them: those, and the plugin settings the whole
 * mix and the mix versions hold, which a merge leaves behind (`into` keeps its own mix) and a copy doesn't.
 */
export function copyFilesOf(from: Song): { needed: string[]; trashed: string[][] } {
  const { needed, trashed } = mergeFiles(from);
  return { needed: [...new Set([...needed, ...pluginStateFiles([...versionTrackMixes(from), ...wholeMixesOf(from)])])], trashed };
}

/**
 * The setlist with `from` swapped for `into`: in its place, or left out where `into` is already on it. Null when `from` isn't on it.
 * The key and capo set for `from` are dropped: they were set against its key, not `into`'s.
 */
export function swapInSetlist(setlist: Setlist, fromId: string, intoId: string, now: Date): Setlist | null {
  const songIds = swapped(setlist.songIds, fromId, intoId);
  if (!songIds) return null;
  const { gigs, ...rest } = setlist;
  const { [fromId]: _dropped, ...kept } = gigs ?? {};
  return { ...rest, ...(Object.keys(kept).length > 0 ? { gigs: kept } : {}), songIds, updatedAt: now.toISOString() };
}

/** The album with `from` swapped for `into`, as `swapInSetlist` does. Null when `from` isn't on it. */
export function swapInAlbum(album: Album, fromId: string, intoId: string, now: Date): Album | null {
  const songIds = swapped(album.songIds, fromId, intoId);
  return songIds ? { ...album, songIds, updatedAt: now.toISOString() } : null;
}

function swapped(ids: readonly string[], fromId: string, intoId: string): string[] | null {
  if (!ids.includes(fromId)) return null;
  const had = ids.includes(intoId);
  return ids.flatMap((id) => (id === fromId ? (had ? [] : [intoId]) : [id]));
}

/** The scrap saying it went into `into` where it said `from`, so "Used in" opens a song that's there. Null when it never went into `from`. */
export function swapInScrap(scrap: Scrap, from: Song, into: Song, now: Date): Scrap | null {
  if (!scrap.usedIn.some((u) => u.songId === from.id)) return null;
  const title = into.title.trim() || UNTITLED;
  const usedIn = scrap.usedIn.flatMap((u) => {
    if (u.songId !== from.id) return [u];
    return scrap.usedIn.some((o) => o.songId === into.id) ? [] : [{ songId: into.id, title, at: u.at }];
  });
  return { ...scrap, usedIn, updatedAt: now.toISOString() };
}

/**
 * Merges the song `fromId` into `intoId` on disk: copies `from`'s files into `into`'s folder, keeps a copy
 * of `into`'s lyrics in the lyrics History when they're about to change (`keepBeforeRestore`), saves the
 * merged song, points setlists, albums and scraps at it, and moves `from` to Recently Deleted. Until the
 * merged song is saved nothing of either song has changed: a failure before then takes back the files it
 * copied, so none is offered back as a stray recording. Returns the merged song.
 */
export async function mergeSongInto(library: Library, fromId: string, intoId: string, now: Date): Promise<Song> {
  const [from, into] = await Promise.all([library.loadSong(fromId), library.loadSong(intoId)]);
  if (!from || !into) throw new MergeGoneError();
  const { needed, trashed } = mergeFiles(from);
  const copied: string[] = [];
  let merged: Song;
  try {
    // One at a time, so a copy failing partway still leaves the list of what was copied before it.
    for (const file of needed) copied.push(...(await library.copyFiles(fromId, intoId, [file])));
    for (const places of trashed) copied.push(...(await library.copyFiles(fromId, intoId, places, { first: true })));
    // Lyrics saved under a name are kept until the person deletes them, so they come along; the copies kept each day don't.
    for (const saved of await library.savedLyrics(fromId)) copied.push(...(await library.copyFiles(fromId, intoId, [savedLyricsFile(saved.id)])));
    merged = mergeSongs(into, from, now);
    if (merged.lyrics !== into.lyrics) await library.keepBeforeRestore(into);
    merged = await library.saveSong(merged, into);
  } catch (e) {
    for (const f of copied) await library.removeFile(intoId, f).catch(() => undefined);
    throw e;
  }
  for (const s of (await library.listSetlists()).setlists) {
    const next = swapInSetlist(s, fromId, intoId, now);
    if (next) await library.saveSetlist(next, s);
  }
  for (const a of (await library.listAlbums()).albums) {
    const next = swapInAlbum(a, fromId, intoId, now);
    if (next) await library.saveAlbum(next, a);
  }
  for (const s of (await library.listScraps()).scraps) {
    const next = swapInScrap(s, from, merged, now);
    if (next) await library.saveScrap(next, s);
  }
  await library.deleteSong(fromId);
  return merged;
}

/** One of the two songs isn't there anymore (deleted on the other device while the merge was being picked). */
export class MergeGoneError extends Error {
  constructor() {
    super("One of the songs isn't there anymore. It may have been deleted on another device.");
    this.name = 'MergeGoneError';
  }
}
