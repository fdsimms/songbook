import { soundsIn } from './drumRows';
import { DEFAULT_EFFECTS } from './effects';
import { mergeText } from './mergeText';
import { sortNotes } from './noteTrack';
import { sortTab } from './tab';
import type { Clip, Drums, NoteTrack, Song, Track, TrackTab } from './types';
import { DEFAULT_WHOLE_MIX } from './wholeMix';

/**
 * Two devices can change one song at once: lyrics typed on the Mac while the iPhone records a take.
 * Each song is one file in iCloud Drive, so whichever saves last would quietly drop the other's
 * change. Instead a save first reads the file back, and when someone else wrote it since this screen
 * loaded it, the three versions are merged here:
 *
 * - `base` is what this screen loaded (or last saved), `ours` what it holds now, `theirs` the file now.
 * - A field changed here wins; otherwise the other device's value is kept.
 * - Takes, tracks, clips, sections, other versions of lines, drafts of the lyrics, rhyme letters corrected by hand, what's known of each line, deleted takes,
 *   things to work on and a take's marks merge by id: one added on either side is kept, one removed on either side
 *   is removed, and one changed on both takes this side's version. A take deleted on either side
 *   stays deleted, even one changed on the other. A track removed on one side stays when the other
 *   put a recording on it meanwhile (`keptTrack`).
 * - A clip moved to another track is on that one track only, however each side changed it (`clipsOnOneTrack`).
 * - A note track's notes merge by id like clips (`mergeNotes`).
 * - A track's effects, the lines over its effects and a Drums track's beats merge one effect, line or
 *   stretch at a time, and tags one tag at a time, so reverb turned on here and EQ there are both on.
 * - Two devices that each recorded a take since they last met both call it "Take 4" (`nextTakeName`
 *   counts only the takes it can see); the later one is renumbered past the highest number used, and
 *   the same for "Track 4" (`renumberClashes`).
 *
 * - Lyrics, a draft's words and the notes merge a line at a time (src/core/mergeText.ts), so a verse written
 *   here and a word fixed there are both kept. A line changed on both keeps this side's; `Library.saveSong`
 *   then keeps the other's lyrics in History.
 */

/**
 * How a field of a track or a song merges:
 * - `whole`: as one value. Changed on one side, that side's is kept; changed on both, this side's.
 * - `parts`: it holds several things, and each merges on its own, so one changed here and another there are both
 *   kept. `mergeTrack` or `mergeSong` does it, and `conflictBase` empties it.
 */
type Merges = 'whole' | 'parts';

/** Every field of a track. One that isn't here doesn't compile, so a new field can't be left out by accident and lose what one device put in it. */
export const TRACK_FIELDS = {
  id: 'whole',
  name: 'whole',
  volume: 'whole',
  pan: 'whole',
  muted: 'whole',
  solo: 'whole',
  clips: 'parts',
  reference: 'whole',
  effects: 'parts',
  volumeLine: 'whole',
  songReverbSend: 'whole',
  panLine: 'whole',
  sendLine: 'whole',
  songEchoSend: 'whole',
  echoSendLine: 'whole',
  effectLines: 'parts',
  lanes: 'parts',
  drums: 'parts',
  notes: 'parts',
  tab: 'parts',
  clean: 'whole',
  cleaned: 'whole',
  tune: 'parts',
  tuned: 'whole',
  room: 'whole',
  rooms: 'parts',
  plugins: 'parts',
  effectOrder: 'whole',
  duck: 'whole',
  isGroup: 'whole',
  group: 'whole',
  color: 'whole',
} as const satisfies Record<keyof Track, Merges>;

/**
 * Every field of a song, as `TRACK_FIELDS`. `lines` is words, merged a line at a time (src/core/mergeText.ts), which
 * takes a version both sides started from, so `mergeConflict` can't; `latest` is the later of the two.
 */
export const SONG_FIELDS = {
  version: 'whole',
  id: 'whole',
  title: 'whole',
  status: 'whole',
  key: 'whole',
  bpm: 'whole',
  barOne: 'whole',
  dottedClick: 'whole',
  countInBars: 'whole',
  capo: 'whole',
  tuning: 'whole',
  kind: 'whole',
  instrumental: 'whole',
  artist: 'whole',
  originalKey: 'whole',
  original: 'whole',
  streamReference: 'whole',
  beatsPerBar: 'whole',
  beatUnit: 'whole',
  grouping: 'whole',
  lyrics: 'lines',
  notes: 'lines',
  tags: 'parts',
  takes: 'parts',
  tracks: 'parts',
  sections: 'parts',
  recall: 'parts',
  alternates: 'parts',
  drafts: 'parts',
  rhymeOverrides: 'parts',
  sureness: 'parts',
  lyricsFont: 'whole',
  scrollSpeed: 'whole',
  noteLoop: 'whole',
  color: 'whole',
  deletedTakes: 'parts',
  workOn: 'parts',
  songReverb: 'whole',
  songEcho: 'whole',
  wholeMix: 'parts',
  mixVersions: 'parts',
  mixVersion: 'whole',
  createdAt: 'whole',
  updatedAt: 'latest',
} as const satisfies Record<keyof Song, Merges | 'lines' | 'latest'>;

/** The fields a list says merge in parts. */
type PartsIn<Fields> = { [K in keyof Fields]: Fields[K] extends 'parts' ? K : never }[keyof Fields];
export type TrackPart = PartsIn<typeof TRACK_FIELDS>;
export type SongPart = PartsIn<typeof SONG_FIELDS>;

/** The fields `mergeFields` leaves alone: all that don't merge whole. */
function notWhole<Field extends string>(fields: Record<Field, string>): Field[] {
  return (Object.keys(fields) as Field[]).filter((field) => fields[field] !== 'whole');
}

interface WithId {
  id: string;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function pick<T>(base: T, ours: T, theirs: T): T {
  return same(ours, base) ? theirs : ours;
}

/**
 * Whether an item one side removed stays, given the other side still has it (`kept`, on `side`). The
 * usual answer: one changed here since `base` stays, since what's on this screen is what the person is
 * looking at, and one the other device changed goes.
 */
type Keeps<T> = (base: T, kept: T, side: 'ours' | 'theirs') => boolean;

const keepsChangedHere: Keeps<unknown> = (base, kept, side) => side === 'ours' && !same(kept, base);

/**
 * A take removed on either side is gone, even one changed on the other. Deleting moves its file to the
 * song's deleted/ folder and deleting for good removes it, so keeping it as a take would list a
 * recording that can't play.
 */
const keepsNone: Keeps<unknown> = () => false;

/**
 * A track removed on one side stays when the other put a recording on it since: a clip or a kept
 * recording that wasn't there before. Taking the track away would take a new recording out of the
 * song without anyone having seen it there. Any other change on the other device (its volume, an
 * effect) goes with the track, and one changed here stays, as for every list.
 */
const keptTrack: Keeps<Track> = (base, kept, side) => {
  // Its color isn't a change of its own: putting the tracks in another order gives every one its color (src/core/trackOrder.ts).
  if (side === 'ours') return !same({ ...kept, color: undefined }, { ...base, color: undefined });
  const before = new Set([...base.clips, ...(base.lanes ?? []), ...(base.rooms ?? []), ...(base.notes?.notes ?? [])].map((c) => c.id));
  return [...kept.clips, ...(kept.lanes ?? []), ...(kept.rooms ?? []), ...(kept.notes?.notes ?? [])].some((c) => !before.has(c.id));
};

function mergeList<T extends WithId>(base: T[], ours: T[], theirs: T[], mergeItem: (b: T, o: T, t: T) => T, keeps: Keeps<T> = keepsChangedHere): T[] {
  const b = new Map(base.map((x) => [x.id, x]));
  const o = new Map(ours.map((x) => [x.id, x]));
  const t = new Map(theirs.map((x) => [x.id, x]));
  const out: T[] = [];
  const seen = new Set<string>();
  // Our order first, then anything new from theirs, in their order.
  for (const item of [...ours, ...theirs]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const inBase = b.get(item.id);
    const inOurs = o.get(item.id);
    const inTheirs = t.get(item.id);
    if (inOurs && inTheirs) out.push(inBase ? mergeItem(inBase, inOurs, inTheirs) : inOurs);
    else if (inOurs && !inBase) out.push(inOurs); // added here
    else if (inTheirs && !inBase) out.push(inTheirs); // added there
    // Otherwise it was in base and one side removed it: it stays removed, unless `keeps` says otherwise.
    else if (inOurs && inBase && keeps(inBase, inOurs, 'ours')) out.push(inOurs);
    else if (inTheirs && inBase && keeps(inBase, inTheirs, 'theirs')) out.push(inTheirs);
  }
  return out;
}

/**
 * `merged` (from `mergeList`) in the order of the side that moved things since `base`, ours when both did: for a
 * list the person orders, the tracks. What only the other side has goes after what it follows there, so a
 * track duplicated on one device lands under its original while the other moved something else.
 */
function mergeOrder<T extends WithId>(base: readonly T[], ours: readonly T[], theirs: readonly T[], merged: readonly T[]): T[] {
  const moved = (side: readonly T[]) => {
    const both = (a: readonly T[], b: readonly T[]) => a.map((x) => x.id).filter((id) => b.some((y) => y.id === id));
    return both(side, base).join('\n') !== both(base, side).join('\n');
  };
  const [lead, other] = !moved(ours) && moved(theirs) ? [theirs, ours] : [ours, theirs];
  const left = new Map(merged.map((x) => [x.id, x]));
  const order = lead.map((x) => x.id).filter((id) => left.has(id));
  const isNew = (id: string) => !base.some((x) => x.id === id);
  other.forEach((x, i) => {
    if (!left.has(x.id) || order.includes(x.id)) return;
    const after = other.slice(0, i).reverse().find((y) => order.includes(y.id));
    let at = after ? order.indexOf(after.id) + 1 : 0;
    // Both added something in the same place: the leading side's comes first.
    while (at < order.length && isNew(order[at]) && lead.some((y) => y.id === order[at])) at++;
    order.splice(at, 0, x.id);
  });
  return order.map((id) => left.get(id)!);
}

export function mergeFields<T extends object>(base: T, ours: T, theirs: T, skip: (keyof T)[]): T {
  const out = { ...theirs };
  // Base's keys too: an optional field cleared here (a fade set back to none) is a change, not a gap.
  for (const key of new Set([...Object.keys(ours), ...Object.keys(base)]) as Set<keyof T>) {
    if (skip.includes(key)) continue;
    const value = pick(base[key], ours[key], theirs[key]);
    if (value === undefined) delete out[key];
    else out[key] = value;
  }
  return out;
}

/**
 * An optional object merged one key at a time (each effect of a track, each band of the whole mix),
 * so two devices that each changed a different one both keep theirs. `none` is what an absent one
 * means; without it, one absent on any side is merged as a single value.
 */
function mergeKeys<T extends object>(base: T | undefined, ours: T | undefined, theirs: T | undefined, none?: T): T | undefined {
  if (!ours && !theirs) return undefined;
  const [b, o, t] = [base ?? none, ours ?? none, theirs ?? none];
  if (!b || !o || !t) return pick(base, ours, theirs);
  const merged = mergeFields(b, o, t, []);
  // Still absent when it comes to nothing and a side had none: undoing the first effect turned on
  // leaves the track as it was, without an object that says "none".
  return none && (!ours || !theirs) && same(merged, none) ? undefined : merged;
}

/** Tags one at a time: one added on either side is kept, one removed on either side is removed. */
export function mergeTags(base: string[], ours: string[], theirs: string[]): string[] {
  const gone = new Set(base.filter((tag) => !ours.includes(tag) || !theirs.includes(tag)));
  return [...new Set([...ours, ...theirs])].filter((tag) => !gone.has(tag));
}

/** A Drums track's beats, a part at a time, and its rows' settings, each setting of each row on its own. */
function mergeDrums(b: Drums, o: Drums, t: Drums): Drums {
  const rows: NonNullable<Drums['rows']> = {};
  for (const sound of new Set([...soundsIn(o), ...soundsIn(t)])) {
    const row = mergeKeys(b.rows?.[sound], o.rows?.[sound], t.rows?.[sound], {});
    if (row && Object.keys(row).length > 0) rows[sound] = row;
  }
  const { rows: _rows, ...rest } = mergeFields(b, o, t, ['beats', 'rows']);
  return { ...rest, beats: mergeFields(b.beats, o.beats, t.beats, []), ...(Object.keys(rows).length > 0 ? { rows } : {}) };
}

/** A track's fields, with what holds several things (effects, lines, beats) merged one at a time. */
function mergeTrack(b: Track, o: Track, t: Track): Track {
  const track = mergeFields(b, o, t, notWhole(TRACK_FIELDS));
  const tune = mergeTune(b.tune, o.tune, t.tune);
  if (tune) track.tune = tune;
  else delete track.tune;
  const plugins = mergePlugins(b.plugins, o.plugins, t.plugins);
  if (plugins) track.plugins = plugins;
  else delete track.plugins;
  const effects = mergeKeys(b.effects, o.effects, t.effects, DEFAULT_EFFECTS);
  if (effects) track.effects = effects;
  else delete track.effects;
  const effectLines = mergeKeys(b.effectLines, o.effectLines, t.effectLines, {});
  if (effectLines) track.effectLines = effectLines;
  else delete track.effectLines;
  // A Drums track's beat for one section changed here and another's there: both changes are kept.
  const drums = b.drums && o.drums && t.drums ? mergeDrums(b.drums, o.drums, t.drums) : pick(b.drums, o.drums, t.drums);
  if (drums) track.drums = drums;
  else delete track.drums;
  // A note track's notes merge by id: notes added on both devices are both kept, a note moved here and
  // another there both move, one deleted on either side is gone, and one changed on both takes this side's.
  const notes = mergeNotes(b.notes, o.notes, t.notes);
  if (notes) track.notes = notes;
  else delete track.notes;
  // Tab notes merge by id like a note track's: notes written on both devices are both kept.
  const tab = mergeTab(b.tab, o.tab, t.tab);
  if (tab) track.tab = tab;
  else delete track.tab;
  track.clips = mergeList(b.clips, o.clips, t.clips, (bc, oc, tc) => mergeFields(bc, oc, tc, []));
  // Recordings kept to comp from, made on two devices at once, are both kept, like clips.
  const lanes = mergeList(b.lanes ?? [], o.lanes ?? [], t.lanes ?? [], (bc, oc, tc) => mergeFields(bc, oc, tc, []));
  if (lanes.length > 0) track.lanes = lanes;
  else delete track.lanes;
  // Rooms recorded on two devices at once are both kept too: neither can be made again.
  const rooms = mergeList(b.rooms ?? [], o.rooms ?? [], t.rooms ?? [], (br, or, tr) => mergeFields(br, or, tr, []));
  if (rooms.length > 0) track.rooms = rooms;
  else delete track.rooms;
  return track;
}

function mergeTune(base: Track['tune'], ours: Track['tune'], theirs: Track['tune']): Track['tune'] {
  if (!base || !ours || !theirs) return pick(base, ours, theirs);
  const { notes: _n, ...rest } = mergeFields(base, ours, theirs, ['notes']);
  const notes = mergeKeys(base.notes, ours.notes, theirs.notes, {});
  return { ...rest, ...(notes && Object.keys(notes).length > 0 ? { notes } : {}) };
}

function mergePlugins(base: Track['plugins'], ours: Track['plugins'], theirs: Track['plugins']): Track['plugins'] {
  const [b, o, t] = [base ?? [], ours ?? [], theirs ?? []];
  const out = mergeOrder(b, o, t, mergeList(b, o, t, (bp, op, tp) => mergeFields(bp, op, tp, [])));
  return out.length > 0 ? out : undefined;
}

/**
 * A clip dragged to another track is gone from one track's list and new in another's, so merging each track on its
 * own could leave it on both, or drop what the other device changed on it. Each clip that changed tracks since
 * `base` goes on the one track this side moved it to, else the other device's, with both sides' changes to it. One
 * removed on this side stays removed, and one removed on the other stays when it was moved here, like any clip
 * changed here.
 */
function clipsOnOneTrack(base: Song, ours: Song, theirs: Song, tracks: Track[]): Track[] {
  const placed = (song: Song) => new Map(song.tracks.flatMap((t) => t.clips.map((clip) => [clip.id, { track: t.id, clip }] as const)));
  const [b, o, t] = [placed(base), placed(ours), placed(theirs)];
  const settled = new Map<string, { track: string; clip: Clip } | null>();
  for (const [id, was] of b) {
    const mine = o.get(id);
    const other = t.get(id);
    if ((mine?.track ?? was.track) === was.track && (other?.track ?? was.track) === was.track) continue;
    if (!mine) settled.set(id, null);
    else if (!other) settled.set(id, mine);
    else settled.set(id, { track: mine.track !== was.track ? mine.track : other.track, clip: mergeFields(was.clip, mine.clip, other.clip, []) });
  }
  if (settled.size === 0) return tracks;
  return tracks.map((track) => {
    const has = new Set(track.clips.map((c) => c.id));
    const arrived = [...settled.values()].filter((s) => s?.track === track.id && !has.has(s.clip.id)).map((s) => s!.clip);
    const clips = track.clips.flatMap((c) => {
      const s = settled.get(c.id);
      return s === undefined ? [c] : s?.track === track.id ? [s.clip] : [];
    });
    return { ...track, clips: [...clips, ...arrived] };
  });
}

function mergeNotes(base: NoteTrack | undefined, ours: NoteTrack | undefined, theirs: NoteTrack | undefined): NoteTrack | undefined {
  if (!base || !ours || !theirs) return pick(base, ours, theirs);
  return { ...mergeFields(base, ours, theirs, ['notes']), notes: sortNotes(mergeList(base.notes, ours.notes, theirs.notes, (b, o, t) => mergeFields(b, o, t, []))) };
}

function mergeTab(base: TrackTab | undefined, ours: TrackTab | undefined, theirs: TrackTab | undefined): TrackTab | undefined {
  if (!base || !ours || !theirs) return pick(base, ours, theirs);
  return { ...mergeFields(base, ours, theirs, ['notes']), notes: sortTab(mergeList(base.notes, ours.notes, theirs.notes, (b, o, t) => mergeFields(b, o, t, []))) };
}

export function mergeSong(base: Song, ours: Song, theirs: Song): Song {
  const merged = mergeFields(base, ours, theirs, notWhole(SONG_FIELDS));
  merged.lyrics = mergeText(base.lyrics, ours.lyrics, theirs.lyrics).text;
  merged.notes = mergeText(base.notes, ours.notes, theirs.notes).text;
  merged.tags = mergeTags(base.tags, ours.tags, theirs.tags);
  const wholeMix = mergeKeys(base.wholeMix, ours.wholeMix, theirs.wholeMix);
  if (wholeMix) {
    const plugins = mergePlugins(base.wholeMix?.plugins, ours.wholeMix?.plugins, theirs.wholeMix?.plugins);
    const { plugins: _p, ...mix } = wholeMix;
    merged.wholeMix = plugins ? { ...mix, plugins } : mix;
  }
  else delete merged.wholeMix;
  // In time order, as every edit to a section leaves them: one added on the other device lands in its place.
  merged.sections = mergeList(base.sections, ours.sections, theirs.sections, (b, o, t) => mergeFields(b, o, t, [])).sort((a, b) => a.start - b.start);
  const alternates = mergeList(base.alternates ?? [], ours.alternates ?? [], theirs.alternates ?? [], (b, o, t) => mergeFields(b, o, t, []));
  if (alternates.length > 0) merged.alternates = alternates;
  else delete merged.alternates;
  // Drafts started on both devices are both kept. A draft's words merge a line at a time, as the main lyrics do.
  const drafts = mergeList(base.drafts ?? [], ours.drafts ?? [], theirs.drafts ?? [], (b, o, t) => ({ ...mergeFields(b, o, t, ['lyrics']), lyrics: mergeText(b.lyrics, o.lyrics, t.lyrics).text }));
  if (drafts.length > 0) merged.drafts = drafts;
  else delete merged.drafts;
  // A rhyme letter corrected on both devices for the same line (they share an id) takes this side's.
  const rhymeOverrides = mergeList(base.rhymeOverrides ?? [], ours.rhymeOverrides ?? [], theirs.rhymeOverrides ?? [], (b, o, t) => mergeFields(b, o, t, []));
  if (rhymeOverrides.length > 0) merged.rhymeOverrides = rhymeOverrides;
  else delete merged.rhymeOverrides;
  // A line marked on both devices (they share an id) takes this side's mark.
  const sureness = mergeList(base.sureness ?? [], ours.sureness ?? [], theirs.sureness ?? [], (b, o, t) => mergeFields(b, o, t, []));
  if (sureness.length > 0) merged.sureness = sureness;
  else delete merged.sureness;
  // Things to work on added on both devices are both kept; one checked off on either side is fixed.
  const workOn = mergeList(base.workOn ?? [], ours.workOn ?? [], theirs.workOn ?? [], (b, o, t) => mergeFields(b, o, t, []));
  if (workOn.length > 0) merged.workOn = workOn;
  else delete merged.workOn;
  // Mix versions saved on both devices are both kept. A version's mix is one thing: the side that saved
  // over it since `base` has it (so undoing an Update puts the earlier mix back, though it's the older
  // save), and when both did, the later save.
  const mixVersions = mergeList(base.mixVersions ?? [], ours.mixVersions ?? [], theirs.mixVersions ?? [], (b, o, t) => {
    // Whether it keeps pitch correction and Real room goes with the mix it describes.
    const named = mergeFields(b, o, t, ['tracks', 'keepsTune', 'keepsRoom', 'songReverb', 'songEcho', 'wholeMix', 'savedAt']);
    const mixOf = (v: typeof b) => [v.savedAt, v.tracks, v.keepsTune, v.keepsRoom, v.songReverb, v.songEcho, v.wholeMix];
    const mix = same(mixOf(o), mixOf(b)) ? t : same(mixOf(t), mixOf(b)) ? o : o.savedAt >= t.savedAt ? o : t;
    const { tracks: _t, keepsTune: _k, keepsRoom: _m, songReverb: _r, songEcho: _e, wholeMix: _w, ...rest } = named;
    return {
      ...rest,
      savedAt: mix.savedAt,
      tracks: mix.tracks,
      ...(mix.keepsTune ? { keepsTune: true as const } : {}),
      ...(mix.keepsRoom ? { keepsRoom: true as const } : {}),
      ...(mix.songReverb ? { songReverb: mix.songReverb } : {}),
      ...(mix.songEcho ? { songEcho: mix.songEcho } : {}),
      ...(mix.wholeMix ? { wholeMix: mix.wholeMix } : {}),
    };
  });
  if (mixVersions.length > 0) merged.mixVersions = mixVersions;
  else delete merged.mixVersions;
  // Lines practiced on both devices: each keeps whichever answer was given last.
  const theirRecall = new Map((theirs.recall ?? []).map((r) => [r.id, r]));
  const recall = mergeList(base.recall ?? [], ours.recall ?? [], theirs.recall ?? [], (_b, o) => o).map((r) => {
    const t = theirRecall.get(r.id);
    return t && t.at > r.at ? t : r;
  });
  if (recall.length > 0) merged.recall = recall;
  else delete merged.recall;
  // A take deleted on one device stays deleted even when the other changed it (starred it, say) before
  // the two met: its file has already moved to the song's deleted/ folder, so keeping it as a take
  // would list a recording that can't play. One put back on either side was in base's deleted list.
  const wasDeleted = new Set((base.deletedTakes ?? []).map((d) => d.id));
  const newlyDeleted = new Set([...(ours.deletedTakes ?? []), ...(theirs.deletedTakes ?? [])].map((d) => d.id).filter((id) => !wasDeleted.has(id)));
  merged.takes = mergeList(base.takes, ours.takes, theirs.takes, (b, o, t) => {
    const take = mergeFields(b, o, t, ['marks']);
    // Marks made on two devices at once are both kept, like clips.
    const marks = mergeList(b.marks ?? [], o.marks ?? [], t.marks ?? [], (bm, om, tm) => mergeFields(bm, om, tm, [])).sort((x, y) => x.at - y.at);
    if (marks.length > 0) take.marks = marks;
    else delete take.marks;
    return take;
  }, keepsNone).filter((t) => !newlyDeleted.has(t.id));
  merged.tracks = mergeOrder(base.tracks, ours.tracks, theirs.tracks, mergeList(base.tracks, ours.tracks, theirs.tracks, mergeTrack, keptTrack));
  merged.tracks = clipsOnOneTrack(base, ours, theirs, merged.tracks);
  // A clip whose take was removed on the other side goes with it.
  const takeIds = new Set(merged.takes.map((t) => t.id));
  // Takes deleted on either device are both kept for putting back; one put back is no longer deleted.
  const deleted = mergeList(base.deletedTakes ?? [], ours.deletedTakes ?? [], theirs.deletedTakes ?? [], (b, o, t) => pick(b, o, t)).filter((d) => !takeIds.has(d.id));
  if (deleted.length > 0) merged.deletedTakes = deleted;
  else delete merged.deletedTakes;
  merged.tracks = merged.tracks.map((tr) => ({ ...tr, clips: tr.clips.filter((c) => takeIds.has(c.takeId)) }));
  // A kept recording goes when its take is gone for good, and stays while the take can be put back.
  const keptIds = new Set([...takeIds, ...deleted.map((d) => d.id)]);
  merged.tracks = merged.tracks.map((tr) => {
    if (!tr.lanes) return tr;
    const lanes = tr.lanes.filter((c) => keptIds.has(c.takeId));
    const { lanes: _old, ...rest } = tr;
    return lanes.length > 0 ? { ...rest, lanes } : rest;
  });
  merged.takes = renumberClashes(base.takes, merged.takes, 'Take', (t) => `${t.recordedAt} ${t.id}`);
  merged.tracks = renumberClashes(base.tracks, merged.tracks, 'Track', (t) => t.id);
  merged.updatedAt = ours.updatedAt > theirs.updatedAt ? ours.updatedAt : theirs.updatedAt;
  return merged;
}

/**
 * Gives a new item a fresh "Take N" (or "Track N") when another item in the merged list has the same
 * name. Of the items sharing a name, one that was in `base` keeps it, or else the earliest (by `order`,
 * the same on both devices so either merge gives the same names); the other new ones are renumbered past the
 * highest number in use. Names the person typed, and clashes that were already there, are left alone.
 */
function renumberClashes<T extends { id: string; name: string }>(base: T[], items: T[], word: string, order: (item: T) => string): T[] {
  const pattern = new RegExp(`^${word} (\\d+)$`);
  const before = new Set(base.map((x) => x.id));
  const byName = new Map<string, T[]>();
  for (const item of items) {
    if (!pattern.test(item.name)) continue;
    byName.set(item.name, [...(byName.get(item.name) ?? []), item]);
  }
  let highest = items.reduce((n, x) => Math.max(n, Number(pattern.exec(x.name)?.[1] ?? 0)), 0);
  const renamed = new Map<string, string>();
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    // One that was already there keeps its name; among new ones, the earliest does.
    const key = (x: T) => `${before.has(x.id) ? 0 : 1} ${order(x)}`;
    const [, ...later] = [...group].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
    for (const item of later) if (!before.has(item.id)) renamed.set(item.id, `${word} ${++highest}`);
  }
  return renamed.size === 0 ? items : items.map((x) => (renamed.has(x.id) ? { ...x, name: renamed.get(x.id)! } : x));
}

/**
 * What a screen holds once a save comes back merged (`written` isn't what it `sent`) while more was
 * changed on the screen meanwhile (`current`). The merge brought in the other device's change, which
 * `current` doesn't have; the next save passes `written` as its base and finds the file unchanged
 * since, so it would write `current` over it and drop that change. Merging the edits made since the
 * save onto what was written keeps both.
 */
export function rebaseOnSave(sent: Song, written: Song, current: Song): Song {
  return written === sent || current === sent ? written : mergeSong(sent, current, written);
}

/**
 * What `mergeConflict` merges from in place of a version known to both: a song holding only what both have,
 * emptied of everything that merges in parts, so every item either side has reads as added there and nothing
 * reads as removed. Leaving one out doesn't compile.
 */
function conflictBase(newer: Song, older: Song): Song {
  const inNewer = <T extends WithId>(list: T[] | undefined, other: T[] | undefined): T[] => {
    const ids = new Set((other ?? []).map((x) => x.id));
    return (list ?? []).filter((x) => ids.has(x.id));
  };
  // Without what only the older version has (a track's volume line, a tab, a take's level), which would otherwise
  // read as removed by the newer.
  const inBoth = <T extends WithId>(item: T, list: T[]): T => {
    const other = list.find((x) => x.id === item.id) ?? item;
    return Object.fromEntries(Object.entries(item).filter(([key]) => (other as Record<string, unknown>)[key] !== undefined)) as T;
  };
  const emptied = (track: Track): Track => {
    const t = inBoth(track, newer.tracks);
    const parts = {
      clips: [],
      lanes: undefined,
      rooms: undefined,
      plugins: undefined,
      effects: undefined,
      effectLines: undefined,
      notes: t.notes && { ...t.notes, notes: [] },
      tab: t.tab && { ...t.tab, notes: [] },
      drums: t.drums && { ...t.drums, beats: {}, rows: {} },
      tune: t.tune && { ...t.tune, notes: {} },
    } satisfies Record<TrackPart, unknown>;
    return { ...t, ...parts };
  };
  const parts = {
    takes: inNewer(older.takes, newer.takes).map((t) => ({ ...inBoth(t, newer.takes), marks: [] })),
    tracks: inNewer(older.tracks, newer.tracks).map(emptied),
    tags: [],
    sections: [],
    alternates: [],
    drafts: [],
    rhymeOverrides: [],
    sureness: [],
    recall: [],
    deletedTakes: [],
    workOn: [],
    mixVersions: [],
    // Each part of the whole mix, as the tracks' effects.
    wholeMix: newer.wholeMix && older.wholeMix && DEFAULT_WHOLE_MIX,
  } satisfies Record<SongPart, unknown>;
  // Of what merges whole (a capo, an artist, the song's reverb), only what both have: one only the older version has
  // mustn't read as taken off by the newer.
  const inBothSongs = Object.fromEntries(Object.entries(older).filter(([key]) => (newer as unknown as Record<string, unknown>)[key] !== undefined)) as unknown as Song;
  return { ...inBothSongs, ...parts };
}

/**
 * Two versions of a song saved at once with no version known to both: what iCloud keeps aside as a
 * conflict when two devices saved while out of touch (`Library.loadSong`). With nothing to tell an
 * addition on one side from a removal on the other, nothing is removed: takes, tracks, clips,
 * sections, marks, notes, tab notes, a section's beat, tags, plugins, effects and whatever else is on a track
 * from either version are all kept, and where both have the same one, or the same field, the version saved last wins. A take deleted on either side stays deleted (it can be put back).
 *
 * With no version known to both, lyrics can't be merged a line at a time, so the lyrics saved first would
 * be lost; when they differ they're kept at the end of the notes instead (`CONFLICT_LYRICS`), for the
 * person to take what they want from.
 */
export function mergeConflict(a: Song, b: Song): Song {
  const [newer, older] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  // A clip on one track here and another there is on the track the newer version has it on, not both.
  const trackOf = new Map(newer.tracks.flatMap((t) => t.clips.map((c) => [c.id, t.id] as const)));
  const placed = { ...older, tracks: older.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => (trackOf.get(c.id) ?? t.id) === t.id) })) };
  const merged = mergeSong(conflictBase(newer, older), newer, placed);
  if (older.lyrics.trim() && older.lyrics !== newer.lyrics && !merged.notes.includes(older.lyrics)) {
    merged.notes = [merged.notes.trimEnd(), `${CONFLICT_LYRICS}\n${older.lyrics}`].filter(Boolean).join('\n\n');
  }
  merged.updatedAt = newer.updatedAt;
  return merged;
}

/** The heading over lyrics kept in the notes by `mergeConflict`. */
export const CONFLICT_LYRICS = 'Lyrics saved on another device at the same time:';
