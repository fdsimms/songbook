import { effectsTail, nativeEffectLines, nativeEffects, NO_EFFECT_LINES } from './effects';
import { barOneOf } from './grid';
import { nativePlugins } from './plugins';
import { effectOrderOf } from './effectOrder';
import { fromDb, integratedLoudness, toDb } from './loudness';
import { newId } from './id';
import { exportFileName, sideBySideTitle } from './song';
import { mixLength, mixOf, recordedSchedule, scheduleOf, songLength, type MixEntry, type ScheduledClip } from './timeline';
import type { Song, Take, Track } from './types';
import { echoSendLineOf, panLineOf, sendLineOf } from './lines';
import { echoSendOf, songEchoOf } from './songEcho';
import { nativeSongReverb, NO_SONG_REVERB, sendOf, songReverbOf, type NativeSongReverb } from './songReverb';
import { nativeWholeMix, NO_WHOLE_MIX, type NativeWholeMix } from './wholeMix';
import { trackLines, type Levels } from './duck';
import { groupOf, layerRows, membersOf } from './groups';
import { MOST_VOLUME } from './volume';

/**
 * Mixing down: how loud Share mix comes out (a gain and a limiter on the whole mix), each track as a
 * file of its own (stems), and merging several tracks into one take. The engine (modules/song-audio
 * `export`, `measure`) only renders and measures what's worked out here.
 */

// ==== How loud Share mix comes out ====

/** How loud Share mix is made: left as mixed, about as loud as streaming services play songs, or louder. */
export type MixLoudness = 'asis' | 'streaming' | 'loud';

export const MIX_LOUDNESS: readonly MixLoudness[] = ['asis', 'streaming', 'loud'];

/** The file Share mix writes: smaller AAC, lossless ALAC (.m4a), or 24-bit WAV, which distributors, mastering services and most other apps take. */
export type MixFormat = 'aac' | 'lossless' | 'wav';

export const MIX_FORMATS: readonly MixFormat[] = ['aac', 'lossless', 'wav'];

/**
 * The format the shared mix is saved as: `mixFormat`, or what the old "Lossless" switch (`mixLossless`)
 * comes to for settings saved before there was a WAV choice.
 */
export function parseMixFormat(raw: { mixFormat?: unknown; mixLossless?: unknown }): MixFormat {
  if (typeof raw.mixFormat === 'string' && (MIX_FORMATS as readonly string[]).includes(raw.mixFormat)) return raw.mixFormat as MixFormat;
  return raw.mixLossless === true ? 'lossless' : 'aac';
}

/** What the engine's `export` is asked for to write a shared mix in `format`: its WAV is 24-bit, where stems are 32-bit float. */
export function mixExportFormat(format: MixFormat): 'aac' | 'lossless' | 'wav24' {
  return format === 'wav' ? 'wav24' : format;
}

/** The integrated loudness (LUFS) each choice aims for. */
export const LOUDNESS_TARGET: Record<Exclude<MixLoudness, 'asis'>, number> = { streaming: -14, loud: -9 };

/**
 * The loudest a shared mix may be, as a true peak (the signal between samples too, `truePeakFilter`), in
 * dB under full scale: the -1 dBTP streaming services ask for, room for the encoder's own overshoot.
 */
export const CEILING_DB = -1;

/** The furthest the limiter's own ceiling is lowered to keep the true peak under `CEILING_DB`. */
const LOWEST_CEILING_DB = -3;

/** The most a quiet mix is turned up, in dB, so a near-silent one doesn't become all hiss. */
export const MOST_GAIN_DB = 18;

/** The limiter's own input gain only goes so far either way (Apple's peak limiter, in dB). */
const LIMITER_RANGE = 40;

/**
 * What the engine does to the whole mix: `preGain` dB into the limiter when it's on, then `gain`
 * (linear) on what comes out. The limiter stops samples at full scale, so `gain` sets where they stop:
 * `ceiling` (dB), kept here so a second look can lower it.
 */
export interface MasterPlan {
  limiter: boolean;
  preGain: number;
  gain: number;
  ceiling: number;
}

/**
 * What a render of the mix measured (src/core/loudness.ts): its loudest sample and loudest true peak
 * (linear; the true peak is the sample peak when it wasn't asked for), and its 100 ms K-weighted mean squares.
 */
export interface MixMeasure {
  peak: number;
  truePeak: number;
  blocks: number[];
}

/** The whole mix untouched. */
export const PLAIN_MASTER: MasterPlan = { limiter: false, preGain: 0, gain: 1, ceiling: CEILING_DB };

/** How much to scale a merge whose loudest sample is `peak`: only down, and only when it would clip. */
export function mergeGain(peak: number): number {
  return peak > 1 ? 0.99 / peak : 1;
}

const clampGain = (db: number) => Math.max(-LIMITER_RANGE, Math.min(MOST_GAIN_DB, db));

/**
 * The plan for a mix that measured `first` untouched. As mixed, it's only turned down if its true peak
 * would go past `CEILING_DB` (`asMixedGain`). Otherwise it's turned up or down to the target, and when that would push its true peak past
 * `CEILING_DB` the limiter holds it there: the gain goes in before the limiter, which stops at full
 * scale, and the ceiling comes off after it.
 */
export function masterPlan(choice: MixLoudness, first: MixMeasure): MasterPlan {
  return planToward(loudnessTarget(choice), first);
}

/** The loudness (LUFS) a choice aims for, or null as mixed. */
export function loudnessTarget(choice: MixLoudness): number | null {
  return choice === 'asis' ? null : LOUDNESS_TARGET[choice];
}

/**
 * How much a mix left as mixed is turned down: only as far as keeps its true peak (`truePeak`, linear; the
 * wave between samples too) at `CEILING_DB`, so it doesn't clip once it's encoded or played. 1 when it's under.
 */
export function asMixedGain(truePeak: number): number {
  return toDb(truePeak) > CEILING_DB ? fromDb(CEILING_DB) / truePeak : 1;
}

/**
 * `masterPlan` toward any loudness: `target` in LUFS, or null to leave the mix as mixed (turned down only
 * as far as keeps its true peak under `CEILING_DB`). An album aims each song at its own target (src/core/albumMaster.ts `songTarget`).
 */
export function planToward(target: number | null, first: MixMeasure): MasterPlan {
  if (target === null) return { ...PLAIN_MASTER, gain: asMixedGain(first.truePeak) };
  const loudness = integratedLoudness(first.blocks);
  const gainDb = Number.isFinite(loudness) ? clampGain(target - loudness) : 0;
  return planAt(gainDb, first.truePeak, CEILING_DB);
}

function planAt(gainDb: number, truePeak: number, ceiling: number): MasterPlan {
  if (toDb(truePeak) + gainDb <= CEILING_DB) return { limiter: false, preGain: 0, gain: fromDb(gainDb), ceiling: CEILING_DB };
  return { limiter: true, preGain: gainDb - ceiling, gain: fromDb(ceiling), ceiling };
}

/**
 * What playback aims for when it matches loudness (`Settings.matchLoudness`, and a mix played from the
 * song list): what streaming services play at, so a song sits next to others at the same volume setting.
 * Not `Settings.mixLoudness`, which is for the file Share mix writes.
 */
export const MATCHED_LOUDNESS: MixLoudness = 'streaming';

/** The plan with no gain at all: how the engine plays when it isn't matching loudness. */
export const NO_MASTER: MasterPlan = { ...PLAIN_MASTER };

/**
 * `plan` in the one form the live engine takes (`setMaster`): the limiter always on, the gain going in
 * before it, and the ceiling taken off after it. The engine's mixer can only turn a mix down, so a plan
 * that turns it up without needing the limiter (`gain` over 1) is put in the limiter's form instead, where
 * the limiter never acts because the mix stays under the ceiling. Same loudness either way.
 */
export function liveMaster(plan: MasterPlan): MasterPlan {
  if (plan.limiter) return plan;
  return { limiter: true, preGain: planGainDb(plan) - plan.ceiling, gain: fromDb(plan.ceiling), ceiling: plan.ceiling };
}

/** The gain in dB a plan puts on the mix before anything is held down. */
export function planGainDb(plan: MasterPlan): number {
  return plan.limiter ? plan.preGain + plan.ceiling : toDb(plan.gain);
}

/**
 * A limited mix is measured again (`limited`, rendered with `plan`) and corrected twice over: turned
 * up by what it came out short of the target, since holding the loudest moments down takes a little off
 * the loudness, and with the limiter's ceiling lowered by however far its true peak still went past
 * `CEILING_DB` (the limiter stops samples, and the wave between two of them can go higher). Null when
 * the plan needs no second look (no limiter, or as mixed).
 */
export function correctedPlan(choice: MixLoudness, plan: MasterPlan, first: MixMeasure, limited: MixMeasure): MasterPlan | null {
  return correctedToward(loudnessTarget(choice), plan, first, limited);
}

/** `correctedPlan` toward `target` in LUFS (null as mixed), as `planToward` aims. */
export function correctedToward(target: number | null, plan: MasterPlan, first: MixMeasure, limited: MixMeasure): MasterPlan | null {
  if (target === null || !plan.limiter) return null;
  const loudness = integratedLoudness(limited.blocks);
  if (!Number.isFinite(loudness)) return null;
  const over = Math.max(0, toDb(limited.truePeak) - CEILING_DB);
  const ceiling = Math.max(LOWEST_CEILING_DB, plan.ceiling - over);
  return planAt(clampGain(planGainDb(plan) + target - loudness), first.truePeak, ceiling);
}

/**
 * What the last mix came out as: its loudness (null when too short or silent to measure), its true peak
 * in dB, and how far the limiter pulled the loudest sample down (null when it didn't run).
 */
export interface MixReport {
  loudness: number | null;
  truePeakDb: number | null;
  limited: number | null;
}

/** The report for a mix that measured `first` untouched and `written` as written with `plan`. */
export function mixReport(plan: MasterPlan, first: MixMeasure, written: MixMeasure): MixReport {
  const loudness = integratedLoudness(written.blocks);
  const truePeakDb = toDb(written.truePeak);
  return {
    loudness: Number.isFinite(loudness) ? loudness : null,
    truePeakDb: Number.isFinite(truePeakDb) ? truePeakDb : null,
    limited: plan.limiter ? limitedDb(plan, first) : null,
  };
}

/** How far the limiter pulls the loudest sample of a mix that measured `first` down under `plan`, in dB: 0 without it. */
export function limitedDb(plan: MasterPlan, first: MixMeasure): number {
  return plan.limiter ? Math.max(0, toDb(first.peak) + planGainDb(plan) - plan.ceiling) : 0;
}

// ==== Each track as a file of its own ====

/** How stems sound: as each track plays in the mix (volume, pan, effects), as recorded, or both, a file of each. */
export type StemSound = 'mix' | 'dry' | 'both';

/** One way of rendering a stem: what `stemsPlan` makes. */
export type StemRender = Exclude<StemSound, 'both'>;

/** The renders a choice makes, the mix first. */
export function stemRenders(sound: StemSound): StemRender[] {
  return sound === 'both' ? ['mix', 'dry'] : [sound];
}

/**
 * A stem's file name for a render: as `stemsPlan` names it, and with both sounds picked, the recorded
 * one marked, so the two files of a track sort together and can't overwrite each other.
 */
export function stemFileName(name: string, render: StemRender, sound: StemSound): string {
  return sound === 'both' && render === 'dry' ? `${name} (as recorded)` : name;
}

export interface StemPlan {
  trackId: string;
  /** The file's name, without its extension. */
  name: string;
  schedule: ScheduledClip[];
  mix: MixEntry[];
}

/**
 * One file per track or group in `trackIds` (those with clips, in the order `stemChoices` gives), every one starting
 * at the song's start and running as long as the longest, so they line up wherever they're dropped.
 * Mute and solo don't apply: these were picked. Reference tracks are left out. Null when none of them
 * has a clip. A group's file is all its tracks together (src/core/groups.ts).
 * As mixed, each stem has its share of the song reverb in it, so the stems add up to the mix, and the
 * whole mix's EQ and Width (not its Glue or Saturation: src/core/wholeMix.ts `WholeMixUse`); a track in a group plays through
 * the group's volume and effects, as in the mix. As recorded, each is without volume, pan, effects,
 * plugins, groups, clean up, pitch correction or Real room.
 */
export function stemsPlan(song: Song, trackIds: readonly string[], sound: StemRender, levels: Levels): { stems: StemPlan[]; length: number; songReverb: NativeSongReverb; wholeMix: NativeWholeMix } | null {
  const chosen = stemChoices(song).filter((t) => trackIds.includes(t.id));
  if (chosen.length === 0) return null;
  // As recorded is without clean up, pitch correction and Real room too: each track plays its takes' own files.
  const schedule = scheduleOf(sound === 'mix' ? song : { ...song, tracks: song.tracks.map((t) => ({ ...t, ...(t.tune ? { tune: { ...t.tune, on: false } } : {}), ...(t.clean ? { clean: { ...t.clean, on: false } } : {}), ...(t.room ? { room: { ...t.room, on: false } } : {}), effects: undefined })) });
  // As long as the longest of the stems picked, with what rings on after it; tracks not picked add nothing.
  let length = 0;
  // Dips from the whole song: a track turned down under one that isn't a stem still is, so the stems add up to the mix.
  const lines = sound === 'mix' ? trackLines(song, recordedSchedule(song), levels) : {};
  const tailOf = (t: Track) => (sound === 'mix' ? effectsTail(t, t.volume, song.bpm, songReverbOf(song), songEchoOf(song)) : 0);
  const entryOf = (t: Track, into: string): MixEntry =>
    sound === 'mix'
      ? { trackId: t.id, gain: t.volume, pan: t.pan, volumeLine: lines[t.id] ?? [], send: sendOf(t), panLine: panLineOf(t), sendLine: sendLineOf(t), echoSend: echoSendOf(t), echoSendLine: echoSendLineOf(t), plugins: nativePlugins(t), order: effectOrderOf(t), into, ...nativeEffects(t.effects, song.bpm, song.beatsPerBar, barOneOf(song)), ...nativeEffectLines(t) }
      : { trackId: t.id, gain: 1, pan: 0, volumeLine: [], send: 0, panLine: [], sendLine: [], echoSend: 0, echoSendLine: [], plugins: [], order: [], into: '', ...nativeEffects(undefined, song.bpm, song.beatsPerBar, barOneOf(song)), ...NO_EFFECT_LINES };
  const stems = chosen.map((t, i): StemPlan => {
    const tracks = stemTracks(song, t);
    const group = t.isGroup ? t : groupOf(song.tracks, t);
    const ids = new Set(tracks.map((x) => x.id));
    const plays = schedule.filter((c) => ids.has(c.trackId));
    const last = plays.reduce((m, c) => Math.max(m, c.start + c.length), 0);
    // A track's effects, then its group's: their tails add up (`effectsTail`).
    const groupTail = sound === 'mix' && group ? tailOf(group) : 0;
    for (const x of tracks) length = Math.max(length, last + tailOf(x) + groupTail);
    const mix = tracks.map((x) => entryOf(x, sound === 'mix' && group ? group.id : ''));
    if (sound === 'mix' && group) mix.push(entryOf(group, ''));
    return { trackId: t.id, name: stemName(song.title, i + 1, t.name), schedule: plays, mix };
  });
  return { stems, length, songReverb: sound === 'mix' ? nativeSongReverb(song) : NO_SONG_REVERB, wholeMix: sound === 'mix' ? nativeWholeMix(song, 'stems') : NO_WHOLE_MIX };
}

/** The tracks a stem of `t` plays: a group's tracks, or the track; only those with clips, and never a reference. */
function stemTracks(song: Song, t: Track): Track[] {
  // A reference (a cover's original recording) never leaves the app (src/core/cover.ts).
  const playing = (x: Track) => x.clips.length > 0 && !x.reference;
  return t.isGroup ? membersOf(song.tracks, t.id).filter(playing) : playing(t) ? [t] : [];
}

/** What can be shared as a stem, in the order Layers shows it (src/core/groups.ts `layerRows`): each track with clips, and each group with a track that has some. */
export function stemChoices(song: Song): Track[] {
  return layerRows(song.tracks).filter((t) => stemTracks(song, t).length > 0);
}

/**
 * A stem's file name: the song, then the track numbered so they sort in order ("Porch Light - 01 Guitar").
 * A long title is cut (`sideBySideTitle`) so the number always fits: two stems with one name would
 * overwrite each other.
 */
export function stemName(title: string, n: number, trackName: string): string {
  return exportFileName(`${sideBySideTitle(title)} - ${String(n).padStart(2, '0')} ${trackName}`);
}

// ==== Merging tracks ====

/** What merging some tracks mixes: those tracks alone, from where their first clip starts. */
export interface MergePlan {
  schedule: ScheduledClip[];
  mix: MixEntry[];
  /** Where on the timeline the merged take begins. */
  start: number;
  /** How long the mix runs, with any reverb or echo ringing on at the end. */
  length: number;
  /** The song reverb, with only the merged tracks sending to it, so their share of it is in the merge. */
  songReverb: NativeSongReverb;
}

/**
 * The mix of just `trackIds`, each at its own volume, pan and effects whatever mute and solo say (they
 * were chosen to be merged), shifted so the first clip starts at 0. Null when they have no clips. Not
 * through a group they're in: the merge goes in that group (`addMerge`) and plays through it there.
 */
export function mergePlan(song: Song, trackIds: readonly string[], levels: Levels): MergePlan | null {
  const chosen = song.tracks.filter((t) => trackIds.includes(t.id) && t.clips.length > 0 && !t.reference);
  if (chosen.length === 0) return null;
  const start = Math.min(...chosen.flatMap((t) => t.clips.map((c) => c.start)));
  const alone: Song = {
    ...song,
    tracks: chosen.map((t) => ({ ...t, muted: false, solo: false, clips: t.clips.map((c) => ({ ...c, start: c.start - start })) })),
  };
  const length = mixLength(alone);
  if (length <= 0) return null;
  // Dips from the whole song, in song time like every volume line: the track it's turned down under may not be merged.
  const lines = trackLines(song, recordedSchedule(song), levels);
  const mix = mixOf(alone, levels).map((e) => ({ ...e, volumeLine: lines[e.trackId] ?? [] }));
  return { schedule: scheduleOf(alone), mix, start, length, songReverb: nativeSongReverb(alone) };
}

/** The name a merge of these tracks gets: their names joined, or a plain one past three. */
export function mergedName(tracks: readonly Pick<Track, 'name'>[]): string {
  return tracks.length > 0 && tracks.length <= 3 ? tracks.map((t) => t.name).join(' + ') : 'Merged tracks';
}

/**
 * The new track's volume for a merge mixed at `gain` (`mergeGain`): turned back up by what keeping the
 * file from clipping took off, so the merge plays as loud as the tracks it replaces, up to `MOST_VOLUME`.
 */
export function mergeVolume(gain: number): number {
  return gain > 0 && gain < 1 ? Math.min(MOST_VOLUME, 1 / gain) : 1;
}

/**
 * Puts a merge in the song: `take` (the mixed file, already moved in) on a new track after the last of
 * the merged ones, starting at `start`, with the merged tracks muted rather than removed, so going back
 * is a matter of unmuting. A soloed track's solo moves to the new one, which would otherwise be silent.
 * `gain` is what the file was mixed at (`mergeGain`), which the new track's volume makes up (`mergeVolume`).
 */
export function addMerge(song: Song, trackIds: readonly string[], take: Take, start: number, gain: number, now: Date): Song {
  const merged = song.tracks.filter((t) => trackIds.includes(t.id));
  if (merged.length === 0) return song;
  const track: Track = {
    id: newId(now),
    name: take.name,
    volume: mergeVolume(gain),
    pan: 0,
    muted: false,
    solo: merged.some((t) => t.solo),
    clips: [{ id: newId(now), takeId: take.id, start, offset: 0, length: take.duration }],
  };
  // The merge is made without any group (each track alone, `mergePlan`), so it plays through theirs
  // when they shared one, as they did.
  const groups = new Set(merged.map((t) => groupOf(song.tracks, t)?.id ?? ''));
  const [shared] = [...groups];
  if (groups.size === 1 && shared) track.group = shared;
  const last = Math.max(...merged.map((t) => song.tracks.indexOf(t)));
  const tracks = song.tracks.map((t) => (trackIds.includes(t.id) ? { ...t, muted: true, solo: false } : t));
  tracks.splice(last + 1, 0, track);
  return { ...song, takes: [...song.takes, take], tracks, updatedAt: now.toISOString() };
}
