import { parseDuck } from './duck';
import { parseEffectOrder } from './effectOrder';
import { parseEffects } from './effects';
import { canJoinGroup } from './groups';
import { newId } from './id';
import { parsePlugins } from './plugins';
import { parseRoom } from './realRoom';
import { parseSend, parseSongReverb } from './songReverb';
import { parseEchoSend, parseSongEcho } from './songEcho';
import { canTune, parseTune, tuneWork } from './tune';
import type { MixTune, MixVersion, Song, TakePart, Track, TrackMix, TrackRoom, TrackTune } from './types';
import { MOST_VOLUME, parseVolumeLine } from './volume';
import { parseLines } from './lines';
import { parseWholeMix } from './wholeMix';

/**
 * Mix versions: the mix kept under a name ("Louder vocal") so another can be tried and the two
 * compared by switching between them while the song plays (src/ui/song/MixVersions.tsx).
 *
 * A version holds every track's mix (`TrackMix`: volume, pan, mute, volume line, effects, their order,
 * plugins, the song reverb and echo sends, every line, ducking, the group it plays through, its pitch
 * correction and its Real room) and the song reverb, song echo and whole mix. Not the arrangement (clips and their
 * volumes), nor Clean up, nor solo, which is for listening. Switching is an ordinary change to the song,
 * so undo goes back.
 *
 * Pitch correction is kept as it sounds (on or off, the notes it pulls to, Strength or Speed and Amount),
 * not the notes changed by hand in the Notes editor: those belong to the track's takes, as its clips do,
 * and switching to a version saved before them would wipe them out. So switching keeps the track's own
 * changed notes (and whether they're shown), and its takes are tuned again with the version's settings
 * in the background (src/state/useTune.ts). A version saved before versions kept pitch correction has no
 * `keepsTune`, and switching to one leaves pitch correction as it is.
 *
 * Real room is kept as which room, how much of it and how many times through. The rooms themselves are
 * recordings, so they stay with the track (src/core/realRoom.ts), and a version whose room has been deleted
 * since plays the newest one left. None is the same as off, and a version from before has no `keepsRoom`, as with
 * pitch correction.
 *
 * `Song.mixVersion` names the version last saved or switched to; `mixChanged` says whether the mix has
 * moved on since.
 */

/** The fields of a track a version holds, in the order they're kept. */
const MIX_FIELDS = ['volume', 'pan', 'muted', 'volumeLine', 'panLine', 'sendLine', 'echoSendLine', 'effectLines', 'effects', 'effectOrder', 'plugins', 'songReverbSend', 'songEchoSend', 'duck', 'group'] as const;

/** The fields of pitch correction a version holds, in the order they're compared. */
const TUNE_FIELDS = ['on', 'tonic', 'scale', 'detailed', 'strength', 'speed', 'amount'] as const;

/** A track's pitch correction as a version keeps it: without the notes changed by hand, or whether they're shown. */
function mixTuneOf(tune: TrackTune): MixTune {
  const { notes: _notes, showNotes: _shown, ...kept } = tune;
  return kept;
}

/** A track's mix as a version keeps it: only the fields it has. */
export function trackMixOf(track: Track): TrackMix {
  const out: Record<string, unknown> = {};
  for (const key of MIX_FIELDS) if (track[key] !== undefined) out[key] = track[key];
  if (track.tune && canTune(track)) out.tune = mixTuneOf(track.tune);
  if (track.room) out.room = track.room;
  return out as unknown as TrackMix;
}

/** The song's mix as it is now, as a version would keep it (without its name). */
export function songMixOf(song: Song): Pick<MixVersion, 'tracks' | 'songReverb' | 'songEcho' | 'wholeMix'> {
  // Reference tracks (a cover's original) play the same in every mix, so they're left out.
  const tracks: Record<string, TrackMix> = {};
  for (const t of song.tracks) if (!t.reference) tracks[t.id] = trackMixOf(t);
  return { tracks, ...(song.songReverb ? { songReverb: song.songReverb } : {}), ...(song.songEcho ? { songEcho: song.songEcho } : {}), ...(song.wholeMix ? { wholeMix: song.wholeMix } : {}) };
}

export function mixVersionsOf(song: Pick<Song, 'mixVersions'>): MixVersion[] {
  return song.mixVersions ?? [];
}

/** The version the mix was last saved as or switched to, while it's still there; null when none. */
export function currentMixVersion(song: Pick<Song, 'mixVersions' | 'mixVersion'>): MixVersion | null {
  return mixVersionsOf(song).find((v) => v.id === song.mixVersion) ?? null;
}

/** The name a new version gets: "Mix 1", "Mix 2" and so on, past any already used. */
export function nextMixName(song: Pick<Song, 'mixVersions'>): string {
  const used = new Set(mixVersionsOf(song).map((v) => v.name.trim().toLowerCase()));
  for (let n = mixVersionsOf(song).length + 1; ; n++) if (!used.has(`mix ${n}`)) return `Mix ${n}`;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Whether the mix has changed since `version` was saved: a track's mix differs, a track has been
 * added since, or the song reverb, song echo or whole mix differs. A track deleted since doesn't count,
 * nor pitch correction or Real room for a version saved before versions kept it.
 */
export function mixChanged(song: Song, version: MixVersion): boolean {
  const now = songMixOf(song);
  for (const [id, mix] of Object.entries(now.tracks)) {
    const saved = version.tracks[id];
    if (!saved || !same(trackMixOrdered(mix), trackMixOrdered(saved))) return true;
    if (version.keepsTune && !sameTune(mix.tune, saved.tune)) return true;
    if (version.keepsRoom && !sameRoom(mix.room, saved.room)) return true;
  }
  return !same(now.songReverb, version.songReverb) || !same(now.songEcho, version.songEcho) || !same(now.wholeMix, version.wholeMix);
}

/** A track's mix with its fields in one order, so two the same compare the same however they were read. */
function trackMixOrdered(mix: TrackMix): unknown[] {
  return MIX_FIELDS.map((k) => mix[k] ?? null);
}

/**
 * Whether pitch correction is as a version keeps it. None is the same as off, whatever its settings:
 * switching to a version that had none turns a track's off rather than taking it away (`switchMixVersion`).
 */
function sameTune(now: MixTune | undefined, saved: MixTune | undefined): boolean {
  if (!now || !saved) return !(now ?? saved)?.on;
  return same(
    TUNE_FIELDS.map((k) => now[k]),
    TUNE_FIELDS.map((k) => saved[k]),
  );
}

/** Whether Real room is as a version keeps it; none is the same as off, as in `sameTune`. */
function sameRoom(now: TrackRoom | undefined, saved: TrackRoom | undefined): boolean {
  if (!now || !saved) return !(now ?? saved)?.on;
  return now.on === saved.on && now.amount === saved.amount && now.times === saved.times && now.roomId === saved.roomId;
}

const touched = (song: Song, now: Date): Song => ({ ...song, updatedAt: now.toISOString() });

/** The song with its mix as it is now saved as a new version named `name` (`nextMixName` when blank), which becomes the current one. */
export function saveMixVersion(song: Song, name: string, now: Date): Song {
  const version: MixVersion = { id: newId(now), name: name.trim() || nextMixName(song), savedAt: now.toISOString(), ...songMixOf(song), keepsTune: true, keepsRoom: true };
  return touched({ ...song, mixVersions: [...mixVersionsOf(song), version], mixVersion: version.id }, now);
}

/** The song with `id` holding the mix as it is now (keeping its name), as the current version. */
export function updateMixVersion(song: Song, id: string, now: Date): Song {
  if (!mixVersionsOf(song).some((v) => v.id === id)) return song;
  const mixVersions = mixVersionsOf(song).map((v) => (v.id === id ? { id: v.id, name: v.name, savedAt: now.toISOString(), ...songMixOf(song), keepsTune: true as const, keepsRoom: true as const } : v));
  return touched({ ...song, mixVersions, mixVersion: id }, now);
}

/** The song with the version's name changed; unchanged for a blank name. */
export function renameMixVersion(song: Song, id: string, name: string, now: Date): Song {
  if (!name.trim() || !mixVersionsOf(song).some((v) => v.id === id)) return song;
  return touched({ ...song, mixVersions: mixVersionsOf(song).map((v) => (v.id === id ? { ...v, name: name.trim() } : v)) }, now);
}

/** The song without the version. The mix itself is left as it is. */
export function deleteMixVersion(song: Song, id: string, now: Date): Song {
  const left = mixVersionsOf(song).filter((v) => v.id !== id);
  if (left.length === mixVersionsOf(song).length) return song;
  const { mixVersions: _v, mixVersion, ...rest } = song;
  return touched({ ...rest, ...(left.length > 0 ? { mixVersions: left } : {}), ...(mixVersion && mixVersion !== id ? { mixVersion } : {}) }, now);
}

/**
 * The song playing the version's mix: each track it has a mix for takes it (fields the version doesn't
 * have are cleared), and so do the song reverb and whole mix. A track added since keeps its own mix.
 * Pitch correction takes the version's settings and keeps the track's own changed notes; a track the
 * version had none on has its turned off, keeping its settings. A version from before versions kept
 * pitch correction leaves it as it is. Real room goes the same way.
 */
export function switchMixVersion(song: Song, id: string, now: Date): Song {
  const version = mixVersionsOf(song).find((v) => v.id === id);
  if (!version) return song;
  const tracks = song.tracks.map((t) => {
    const mix = version.tracks[t.id];
    if (!mix || t.reference) return t;
    const next: Record<string, unknown> = { ...t };
    for (const key of MIX_FIELDS) {
      if (mix[key] === undefined) delete next[key];
      else next[key] = mix[key];
    }
    if (version.keepsTune && canTune(t)) {
      const own = t.tune;
      // The notes changed by hand stay with the track's takes: a version never holds them (see the top of this file).
      if (mix.tune) next.tune = { ...mix.tune, ...(own?.notes ? { notes: own.notes } : {}), ...(own?.showNotes ? { showNotes: true } : {}) };
      else if (own) next.tune = { ...own, on: false };
    }
    if (version.keepsRoom) {
      if (mix.room) {
        if (t.rooms?.length) next.room = mix.room;
      } else if (t.room) next.room = { ...t.room, on: false };
    }
    // A group deleted since, or one this track can't be in, isn't put back (src/core/groups.ts).
    if (mix.group !== undefined && (!canJoinGroup(t) || !song.tracks.some((g) => g.id === mix.group && g.isGroup))) delete next.group;
    return next as unknown as Track;
  });
  const { songReverb: _r, songEcho: _e, wholeMix: _w, ...rest } = song;
  return touched(
    { ...rest, tracks, ...(version.songReverb ? { songReverb: version.songReverb } : {}), ...(version.songEcho ? { songEcho: version.songEcho } : {}), ...(version.wholeMix ? { wholeMix: version.wholeMix } : {}), mixVersion: id },
    now,
  );
}

/** Every track mix the versions keep, for the plugin settings files they still need (`Library.cleanPluginStates`). */
export function versionTrackMixes(song: Pick<Song, 'mixVersions'>): TrackMix[] {
  return mixVersionsOf(song).flatMap((v) => Object.values(v.tracks));
}

/** The whole mix as the song has it and as each version keeps it, for the plugin settings files they still need. */
export function wholeMixesOf(song: Pick<Song, 'wholeMix' | 'mixVersions'>): Pick<Track, 'plugins'>[] {
  return [song.wholeMix, ...mixVersionsOf(song).map((v) => v.wholeMix)].filter((m): m is NonNullable<typeof m> => !!m);
}

/**
 * The tuned copies the versions would play, by their key (`tuneKey`) and the parts of a long take they hold: each track's takes tuned with a
 * version's pitch correction and the track's own changed notes. Kept when the song is opened
 * (`Library.cleanTuned`), so switching back to a version plays its tuning without making it again.
 */
export function versionTunes(song: Song): { key: string; parts: readonly TakePart[] | null }[] {
  const tunes = new Map<string, readonly TakePart[] | null>();
  for (const v of mixVersionsOf(song)) {
    if (!v.keepsTune) continue;
    for (const t of song.tracks) {
      const kept = v.tracks[t.id]?.tune;
      if (!kept?.on) continue;
      for (const w of tuneWork(song, { ...t, tune: { ...kept, ...(t.tune?.notes ? { notes: t.tune.notes } : {}) } })) tunes.set(w.key, w.reads);
    }
  }
  return [...tunes].map(([key, parts]) => ({ key, parts }));
}

// ==== Reading a song file ====

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function parseTrackMix(raw: unknown): TrackMix {
  const t = obj(raw);
  const volumeLine = parseVolumeLine(t.volumeLine);
  const effectOrder = parseEffectOrder(t.effectOrder);
  const plugins = parsePlugins(t.plugins);
  const duck = parseDuck(t.duck);
  const tune = parseTune(t.tune);
  const room = parseRoom(t.room);
  return {
    volume: Math.min(MOST_VOLUME, Math.max(0, num(t.volume, 1))),
    pan: Math.min(1, Math.max(-1, num(t.pan, 0))),
    muted: t.muted === true,
    ...(volumeLine ? { volumeLine } : {}),
    ...(t.effects !== undefined ? { effects: parseEffects(t.effects) } : {}),
    ...(effectOrder ? { effectOrder } : {}),
    ...(plugins ? { plugins } : {}),
    ...parseSend(t.songReverbSend),
    ...parseEchoSend(t.songEchoSend),
    ...parseLines(t),
    ...(duck ? { duck } : {}),
    ...(typeof t.group === 'string' && t.group ? { group: t.group } : {}),
    ...(tune ? { tune: mixTuneOf(tune) } : {}),
    ...(room ? { room } : {}),
  };
}

/** A song's mix versions as read from its file: only ones with an id and a name; undefined when none. */
export function parseMixVersions(raw: unknown): MixVersion[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: MixVersion[] = [];
  for (const item of raw) {
    const v = obj(item);
    if (typeof v.id !== 'string' || !v.id || typeof v.name !== 'string' || !v.name.trim() || out.some((x) => x.id === v.id)) continue;
    const tracks: Record<string, TrackMix> = {};
    for (const [id, mix] of Object.entries(obj(v.tracks))) tracks[id] = parseTrackMix(mix);
    const songReverb = parseSongReverb(v.songReverb);
    const songEcho = parseSongEcho(v.songEcho);
    const wholeMix = parseWholeMix(v.wholeMix);
    out.push({
      id: v.id,
      name: v.name.trim(),
      savedAt: typeof v.savedAt === 'string' ? v.savedAt : new Date(0).toISOString(),
      tracks,
      ...(v.keepsTune === true ? { keepsTune: true as const } : {}),
      ...(v.keepsRoom === true ? { keepsRoom: true as const } : {}),
      ...(songReverb ? { songReverb } : {}),
      ...(songEcho ? { songEcho } : {}),
      ...(wholeMix ? { wholeMix } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

/** What the mixer's Mix versions button says: the version playing (and whether it has changed since it was saved), or how many are saved. */
export function mixVersionsSummary(song: Song): string {
  const current = currentMixVersion(song);
  const count = mixVersionsOf(song).length;
  return current ? (mixChanged(song, current) ? `${current.name} (changed since saved)` : current.name) : count > 0 ? `${count} saved` : 'None saved';
}
