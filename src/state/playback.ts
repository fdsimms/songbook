import { SongAudio, type NativeClip, type NativeMix } from '../../modules/song-audio';
import { recordingBoost } from './boost';
import { storedTakeDb } from '../core/boost';
import { boostable, recordedInputs, type RecordedInput } from '../core/recordingInput';
import type { Levels } from '../core/duck';
import { retryOnNewEngine } from '../core/engineRetry';
import { untilNextStep } from '../core/drums';
import { fadeInAt, loopClicks, loopEntry, loopLength, loopSegments, loopTime, nextPassStart, songSegments, type Segment, withFades } from '../core/loop';
import { comparedSound, type Comparing } from '../core/reference';
import { NO_SONG_REVERB, nativeSongReverb, type NativeSongReverb } from '../core/songReverb';
import { playbackSpeed, type Practice } from '../core/speed';
import { clickGridOf } from '../core/grid';
import { clicksFor, clipGain, mixOf, scheduleOf, songLength, type ScheduledClip } from '../core/timeline';
import { newScrap } from '../core/scraps';
import type { Section, Settings, Song } from '../core/types';
import { NO_WHOLE_MIX, nativeWholeMix, type NativeWholeMix } from '../core/wholeMix';
import { engineHolds, engineLoaded } from './engineLoad';
import { ownsEngine, stillOwned, takeEngine } from './engineOwner';
import { duckLevels } from './levels';
import { applyMaster } from './matchLoudness';
import { engineMix, engineWholeMix, ensurePluginStates, lateFor } from './plugins';
import type { Storage } from './storage';

/**
 * Playing a song or one recording on the engine: the steps the song screen's transport
 * (src/state/useTransport.ts) takes to start playback, shared with the player that carries a song on
 * after its screen is closed (src/state/carried.ts), so both play a song the same way.
 */

type Engine = NonNullable<typeof SongAudio>;

/**
 * Runs `start`, which loads and plays or records, once more on a new engine if the engine wouldn't start.
 * Everything the engine is told goes in `start`: the new one has been told nothing. Every recording starts
 * through here too (tests/engineOwner.test.ts), or Record would go on failing after headphones or an
 * interface are plugged in, until the app is closed.
 */
export function startingFresh<T>(engine: Engine, owner: object, start: () => Promise<T>): Promise<T> {
  return retryOnNewEngine(start, {
    stillWanted: () => ownsEngine(owner),
    rebuild: async () => {
      engineLoaded(null);
      await engine.rebuildEngine();
    },
  });
}

/**
 * Saves a finished recording as a scrap in the rummage bin. For a recording no screen claims (one
 * started elsewhere), so nothing that went through the microphone is dropped.
 */
export async function keepInScraps(storage: Storage, result: { path: string; duration: number; inputs?: readonly RecordedInput[] }): Promise<void> {
  // A recording of several inputs of an interface is a scrap per file, each tried even if another fails.
  let failure: unknown = null;
  for (const input of recordedInputs(result)) {
    try {
      const scrap = newScrap('', [], new Date());
      // Turned up as it plays, the file kept as recorded (`recordingBoost`); an interface's inputs keep their level.
      const db = boostable({ path: input.path, inputs: [input] }) ? storedTakeDb(await recordingBoost(input.path)) : undefined;
      const file = await storage.library.importScrapRecording(scrap.id, input.path);
      await storage.library.saveScrap({ ...scrap, audio: file, duration: result.duration, ...(db !== undefined ? { db } : {}) }, null);
    } catch (e) {
      failure = failure ?? e;
    }
  }
  if (failure) throw failure;
}


/**
 * Takes the engine for `owner` and stops whatever it runs for someone else (a song playing on from a
 * closed screen), so what starts next starts clean. A recording it hands back is kept in Scraps.
 */
async function takeEngineClean(engine: Engine, owner: object, storage: Storage | null): Promise<void> {
  takeEngine(owner);
  if (!engine.isRunning()) return;
  const result = await engine.stop().catch(() => null);
  if (result && storage) await keepInScraps(storage, result).catch(() => undefined);
}

/** One recording played on its own: a take (in the song's folder), or a scrap (at its own `path`). */
export interface OneRecording {
  id: string;
  name: string;
  duration: number;
  file: string;
  path?: string;
  /** What the lock screen calls it: the take's name. */
  label: string;
  /** How far it plays turned up, in dB (`Take.db`, `Scrap.db`). Absent is 0. */
  db?: number;
}

/** What playing a song depends on besides the song: none of it is saved with the song. */
export interface PlaybackSetup {
  song: Song;
  storage: Storage | null;
  settings: Settings;
  practice: Practice;
  mono: boolean;
  comparing: Comparing | null;
}

/**
 * The song as the engine plays it: its mix (plugin settings files made absolute), song reverb and whole
 * mix, with the mix or a reference silenced while comparing them (src/core/reference.ts).
 */
export function soundOf(
  s: Song,
  levels: Levels,
  storage: Storage | null,
  comparing: Comparing | null,
): { mix: NativeMix[]; songReverb: NativeSongReverb; wholeMix: NativeWholeMix } {
  const { mix, songReverb, wholeMix } = comparedSound(s, { mix: mixOf(s, levels), songReverb: nativeSongReverb(s), wholeMix: nativeWholeMix(s, 'mix') }, comparing);
  return { mix: storage ? engineMix(s, mix, storage) : mix, songReverb, wholeMix: storage ? engineWholeMix(s, wholeMix, storage) : wholeMix };
}

/** The clips with their files' paths: in the song's folder unless a clip gives its own absolute `path` (a scrap's recording). */
function nativeClips(s: Song | null, st: Storage, clips: readonly (ScheduledClip & { path?: string })[]): NativeClip[] {
  return clips.map((c) => ({ ...c, path: c.path ?? (s ? st.library.path(s.id, c.file) : c.file) }));
}

/**
 * What `engineHolds` knows a load by. The tracks too, not only the clips: the engine makes a track's
 * effects when it loads it, so a new track with no clips yet (armed to record onto, its reverb on)
 * needs a load of its own.
 */
function loadKey(native: readonly NativeClip[], mix: readonly NativeMix[]): string {
  // Not a clip's volume: `setClipGains` changes that on what is loaded, so it needs no new load.
  return JSON.stringify({ native: native.map(({ gain: _gain, ...clip }) => clip), tracks: mix.map((m) => m.trackId) });
}

/** Loads clips into the engine unless they're what it already holds. `check` throws when the engine is no longer the caller's to load (`stillOwned`): files can take a while to fetch. */
export async function loadClips(
  engine: Engine,
  check: () => void,
  s: Song | null,
  st: Storage | null,
  clips: (ScheduledClip & { path?: string })[],
  mix: NativeMix[],
  songReverb: NativeSongReverb,
  wholeMix: NativeWholeMix,
): Promise<void> {
  // A clip's file is in the song's folder unless it gives its own absolute `path` (a scrap's recording),
  // which needs no song.
  if (!st || (!s && clips.some((c) => !c.path))) return;
  const native = nativeClips(s, st, clips);
  const key = loadKey(native, mix);
  check();
  if (engineHolds(key) && !engine.loadIsStale()) {
    await engine.setClipGains(native);
    await engine.setMix(mix, songReverb, wholeMix);
    return;
  }
  for (const path of new Set(native.map((c) => c.path))) await st.ensureDownloaded(path);
  await ensurePluginStates([...mix, wholeMix], st);
  check();
  engineLoaded(null);
  await engine.load(native, mix, songReverb, wholeMix);
  engineLoaded(key);
}

/** A clip's own volume changed while the song plays: the engine's loaded clips take the new levels, with no reload. */
export async function setClipGains(engine: Engine, s: Song | null, st: Storage | null, clips: readonly (ScheduledClip & { path?: string })[]): Promise<void> {
  if (!st || (!s && clips.some((c) => !c.path))) return;
  await engine.setClipGains(nativeClips(s, st, clips));
}

/**
 * Sets the engine's speed for what is about to play (`playbackSpeed`), and Hear in mono, which only
 * the song played back hears: a take, the click and a recording stay as they are. Also forgets the section
 * looped last, whoever looped it: the engine is the whole app's, and it would wrap this song's volume and
 * effect lines round that loop. What loops sets its own after this.
 */
export async function setSpeedFor(engine: Engine, practice: Practice, mono: boolean, what: 'song' | 'take' | 'click' | 'record'): Promise<void> {
  const { rate, cents } = playbackSpeed(practice, what);
  await engine.setSpeed(rate, cents);
  await engine.setMono(what === 'song' && mono);
  await engine.setSweepLoop(0, 0);
}

/**
 * Plays the song from `from`, or round and round `loop`, for `owner` (src/state/engineOwner.ts).
 * Resolves to where it started: `from`, the start when `from` is at the end, or the loop's start.
 * `countInBars` of the click play first (recording the keys, src/ui/song/PlayKeys.tsx); Play has none.
 */
export async function startSong(engine: Engine, owner: object, setup: PlaybackSetup, from: number, loop: Section | null, resume = false, countInBars = 0): Promise<number> {
  await takeEngineClean(engine, owner, setup.storage);
  return startingFresh(engine, owner, () => loadAndPlaySong(engine, owner, setup, from, loop, resume, countInBars));
}

async function loadAndPlaySong(engine: Engine, owner: object, setup: PlaybackSetup, from: number, loop: Section | null, resume: boolean, countInBars: number): Promise<number> {
  const { song: s, storage, settings: set } = setup;
  const schedule = scheduleOf(s);
  // Read now, so a Play straight after turning one track down under another isn't without its dips.
  const sound = soundOf(s, await duckLevels(s, storage), storage, setup.comparing);
  await loadClips(engine, () => stillOwned(owner), s, storage, schedule, sound.mix, sound.songReverb, sound.wholeMix);
  await engine.setClickVolume(set.clickVolume);
  await setSpeedFor(engine, setup.practice, setup.mono, 'song');
  await applyMaster(engine, { song: s, storage, comparing: setup.comparing, sound }, set.matchLoudness);
  if (loop && loopLength(loop) > 0) {
    const { startAt, clicks } = loopClicks({ grid: clickGridOf(s), loop, countInBars, metronome: set.metronome });
    const at = loopEntry(loop, from, resume);
    const segments = await lateFor(sound.mix, sound.wholeMix, withFades(loopSegments(schedule, loop), schedule), schedule);
    stillOwned(owner);
    await engine.setSweepLoop(loop.start, loopLength(loop));
    stillOwned(owner);
    await engine.play(at === loop.start ? startAt : at, clicks, segments);
    return at;
  }
  const at = songStart(s, from);
  const { startAt, clicks } = clicksFor({ grid: clickGridOf(s), from: at, until: songLength(s), countInBars, metronome: set.metronome });
  const segments = await lateFor(sound.mix, sound.wholeMix, withFades(songSegments(schedule), schedule), schedule);
  stillOwned(owner);
  await engine.play(startAt, clicks, segments);
  return at;
}

/** Plays one recording on its own from `from` seconds in, for `owner`. Resolves to where it started. */
export async function startOne(
  engine: Engine,
  owner: object,
  setup: { song: Song | null; storage: Storage | null; practice: Practice },
  what: OneRecording,
  from: number,
  /** What to play of it (`previewSegments` for round and round); the whole recording once when absent. */
  segments?: Segment[],
): Promise<number> {
  await takeEngineClean(engine, owner, setup.storage);
  return startingFresh(engine, owner, async () => {
    await loadClips(engine, () => stillOwned(owner), setup.song, setup.storage, oneClip(what), ONE_MIX, NO_SONG_REVERB, NO_WHOLE_MIX);
    const at = oneStart(what, from);
    await setSpeedFor(engine, setup.practice, false, 'take');
    stillOwned(owner);
    await engine.play(at, [], segments ?? [{ clip: 0, at: 0, offset: 0, length: what.duration }]);
    return at;
  });
}

/** One recording as the engine loads it to play on its own (`startOne`). */
function oneClip(what: OneRecording): (ScheduledClip & { path?: string })[] {
  // At the level it plays in the song: a recording turned up when it was made plays turned up on its own too.
  const gain = clipGain({}, what);
  return [{ trackId: 'take', file: what.file, path: what.path, start: 0, offset: 0, length: what.duration, fadeIn: 0, fadeOut: 0, ...(gain !== 1 ? { gain } : {}) }];
}
const ONE_MIX: NativeMix[] = [{ trackId: 'take', gain: 1, pan: 0 }];

/** Where one recording starts playing for `from`: never past its last moment. */
function oneStart(what: OneRecording, from: number): number {
  return Math.min(Math.max(0, from), Math.max(0, what.duration - 0.05));
}

/** Where the song starts playing straight through for `from`: from the top when `from` is at the end. */
function songStart(s: Song, from: number): number {
  return from >= songLength(s) - 0.05 ? 0 : Math.max(0, from);
}

/**
 * The song as the engine holds it for `owner` while it runs, with the segments it plays (fades and plugin
 * delay included), or null when the engine isn't running it or holds something else than the song as it is now.
 */
export async function heldSong(engine: Engine, owner: object, setup: PlaybackSetup): Promise<{ song: Song; segments: Segment[] } | null> {
  const { song: s, storage } = setup;
  if (!storage || !ownsEngine(owner) || !engine.isRunning()) return null;
  const schedule = scheduleOf(s);
  const sound = soundOf(s, await duckLevels(s, storage), storage, setup.comparing);
  if (!engineHolds(loadKey(nativeClips(s, storage, schedule), sound.mix))) return null;
  return { song: s, segments: await lateFor(sound.mix, sound.wholeMix, withFades(songSegments(schedule), schedule), schedule) };
}

/**
 * While the song plays straight through for `owner` (no loop, nothing recording): moves the playhead to
 * `from` without stopping (`engine.seek`), so it isn't heard to stop and start again and nothing on screen
 * goes to stopped and back. Only when the engine still holds the song as it is now. Resolves to where it
 * moved, or null when it can't, and the caller plays again from there. Match loudness stays as the last
 * Play set it, like any other change made while playing.
 */
export async function seekSong(engine: Engine, owner: object, setup: PlaybackSetup, from: number): Promise<number | null> {
  const { settings: set } = setup;
  const held = await heldSong(engine, owner, setup);
  if (!held) return null;
  const { song: s, segments } = held;
  const at = songStart(s, from);
  const { clicks } = clicksFor({ grid: clickGridOf(s), from: at, until: songLength(s), countInBars: 0, metronome: set.metronome });
  try {
    await engine.seek(at, clicks, fadeInAt(segments, at));
    return at;
  } catch {
    return null;
  }
}

/** `seekSong` for one recording playing on its own, as `startOne` started it with no `segments` of its own. */
export async function seekOne(engine: Engine, owner: object, setup: { song: Song | null; storage: Storage | null }, what: OneRecording, from: number): Promise<number | null> {
  const { song: s, storage } = setup;
  if (!storage || !ownsEngine(owner) || !engine.isRunning() || (!s && !what.path)) return null;
  if (!engineHolds(loadKey(nativeClips(s, storage, oneClip(what)), ONE_MIX))) return null;
  const at = oneStart(what, from);
  try {
    await engine.seek(at, [], fadeInAt([{ clip: 0, at: 0, offset: 0, length: what.duration }], at));
    return at;
  } catch {
    return null;
  }
}

/** How far ahead of the playhead, in timeline seconds, a new clip starts: time to connect it and queue it. */
const SWAP_AHEAD = 0.35;

/**
 * While the song plays: puts new clips in place of the ones playing without stopping (`replaceClip`):
 * new drums on a Drums track or new sound on a note track from the next step of the grid, and a take
 * tuned again (a note changed in the Notes editor) from the top of the loop's next pass, or the next
 * step when there's no loop. Only when nothing else differs from `before`, the song as it was loaded;
 * otherwise, or when the engine can't, it resolves false and the caller plays again instead.
 * Afterwards the engine holds an arrangement no key describes, so the next Play loads.
 */
export async function swapMadeTakes(engine: Engine, setup: PlaybackSetup, before: Song, loop: Section | null): Promise<boolean> {
  const { song: s, storage } = setup;
  if (!storage) return false;
  const was = scheduleOf(before);
  const now = scheduleOf(s);
  if (was.length !== now.length) return false;
  const swapped: number[] = [];
  let retuned = false;
  for (let i = 0; i < now.length; i++) {
    if (JSON.stringify(was[i]) === JSON.stringify(now[i])) continue;
    const track = s.tracks.find((t) => t.id === now[i].trackId);
    if (track?.drums || track?.notes) swapped.push(i);
    // A tuned take is the same clip playing another file: anything else changed on it needs a reload.
    else if (track?.tune?.on && JSON.stringify({ ...was[i], file: '' }) === JSON.stringify({ ...now[i], file: '' })) {
      swapped.push(i);
      retuned = true;
    } else return false;
  }
  if (swapped.length === 0) return true;
  try {
    const ahead = engine.position() + SWAP_AHEAD;
    const looped = loop && loopLength(loop) > 0 ? loop : null;
    // A voice swapped mid-note can be heard: in a loop it changes over where every pass starts again anyway.
    const at = retuned && looped ? nextPassStart(ahead, looped) : ahead + untilNextStep(s, looped ? loopTime(ahead, looped).time : ahead);
    const sound = soundOf(s, await duckLevels(s, storage), storage, setup.comparing);
    const segments = await lateFor(sound.mix, sound.wholeMix, withFades(looped ? loopSegments(now, looped) : songSegments(now), now), now);
    for (const i of swapped) {
      const path = storage.library.path(s.id, now[i].file);
      await storage.ensureDownloaded(path);
      await engine.replaceClip(i, { ...now[i], path }, segments, at);
    }
    engineLoaded(null);
    return true;
  } catch {
    return false;
  }
}
