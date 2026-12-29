import { SongAudio, type NativeClip, type NativeMix } from '../../modules/song-audio';
import { recordingBoost } from './boost';
import { storedTakeDb } from '../core/boost';
import { boostable, recordedInputs, type RecordedInput } from '../core/recordingInput';
import { retryOnNewEngine } from '../core/engineRetry';
import { fadeInAt, loopEntry, loopLength, type Segment } from '../core/loop';
import { songRun, type Run } from '../core/run';
import { NO_SONG_REVERB, type NativeSongReverb } from '../core/songReverb';
import { playbackSpeed, type Practice } from '../core/speed';
import { clipGain, type ScheduledClip } from '../core/timeline';
import { newScrap } from '../core/scraps';
import type { Section, Song } from '../core/types';
import { NO_WHOLE_MIX, type NativeWholeMix } from '../core/wholeMix';
import { engineHolds, engineLoaded, engineRuns } from './engineLoad';
import { ownsEngine, stillOwned, takeEngine } from './engineOwner';
import { withGuitarSound } from './guitar';
import { applyMaster } from './matchLoudness';
import { ensurePluginStates } from './plugins';
import { loopOf, noteRun, planRun, queueRun, songStart } from './runs';
import { loadKey, nativeClips, type PlaybackSetup } from './songSound';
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
export async function keepInScraps(storage: Storage, result: { path: string; duration: number; inputs?: readonly RecordedInput[]; guitar?: boolean }): Promise<void> {
  // A recording of several inputs of an interface is a scrap per file, each tried even if another fails.
  let failure: unknown = null;
  for (const input of recordedInputs(result)) {
    try {
      const scrap = await withGuitarSound(newScrap('', [], new Date()), result);
      // Turned up as it plays, the file kept as recorded (`recordingBoost`); an interface's inputs keep their level.
      const db = boostable({ path: input.path, inputs: [input], guitar: result.guitar }) ? storedTakeDb(await recordingBoost(input.path)) : undefined;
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
export async function takeEngineClean(engine: Engine, owner: object, storage: Storage | null): Promise<void> {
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
  /** The effects it plays through, for a scrap with a sound of its own (`scrapMix`, src/state/useScraps.ts). Absent is none. */
  mix?: NativeMix;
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

/** A recording the song plays along for: its count-in, and whether it goes on past the song's end. */
type RecordAlong = { countInBars: number; open: boolean };

/**
 * Plays the song from `from`, or round and round `loop`, for `owner` (src/state/engineOwner.ts).
 * Resolves to where it started: `from`, the start when `from` is at the end, or the loop's start.
 * `record` is for recording the keys (src/ui/song/PlayKeys.tsx), and Play has none: `countInBars` of the
 * click play first, and with `open` it goes on past the song's end, from `from` even when that's there.
 */
export async function startSong(engine: Engine, owner: object, setup: PlaybackSetup, from: number, loop: Section | null, resume = false, record: RecordAlong | null = null): Promise<number> {
  await takeEngineClean(engine, owner, setup.storage);
  return startingFresh(engine, owner, () => loadAndPlaySong(engine, owner, setup, from, loop, resume, record));
}

async function loadAndPlaySong(engine: Engine, owner: object, setup: PlaybackSetup, from: number, loop: Section | null, resume: boolean, record: RecordAlong | null): Promise<number> {
  const { song: s, storage, settings: set } = setup;
  const round = loopOf(loop);
  const at = round ? loopEntry(round, from, resume) : record?.open ? Math.max(0, from) : songStart(s, from);
  const countInBars = record?.countInBars ?? 0;
  const run = songRun(at, round, countInBars, !!record?.open);
  const plan = await planRun(run, setup);
  const { sound } = plan;
  await loadClips(engine, () => stillOwned(owner), s, storage, plan.schedule, sound.mix, sound.songReverb, sound.wholeMix);
  await engine.setClickVolume(set.clickVolume);
  await setSpeedFor(engine, setup.practice, setup.mono, 'song');
  await applyMaster(engine, { song: s, storage, comparing: setup.comparing, sound }, set.matchLoudness);
  const queue = await queueRun(plan, set.metronome);
  if (round) {
    stillOwned(owner);
    await engine.setSweepLoop(round.start, loopLength(round));
  }
  // Loop switched on part way round starts at the playhead, with no count-in.
  const startAt = round && at !== round.start ? at : queue.startAt;
  stillOwned(owner);
  await engine.play(startAt, queue.clicks, queue.segments);
  noteRun(plan, queue, storage);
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
    await loadClips(engine, () => stillOwned(owner), setup.song, setup.storage, oneClip(what), mixOfOne(what), NO_SONG_REVERB, NO_WHOLE_MIX);
    const at = oneStart(what, from);
    engineRuns(null);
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
  return [{ trackId: ONE_TRACK, file: what.file, path: what.path, start: 0, offset: 0, length: what.duration, fadeIn: 0, fadeOut: 0, ...(gain !== 1 ? { gain } : {}) }];
}
/** The track one recording plays on. */
export const ONE_TRACK = 'take';
export const ONE_MIX: NativeMix[] = [{ trackId: ONE_TRACK, gain: 1, pan: 0 }];
const mixOfOne = (what: OneRecording): NativeMix[] => (what.mix ? [what.mix] : ONE_MIX);

/** Where one recording starts playing for `from`: never past its last moment. */
function oneStart(what: OneRecording, from: number): number {
  return Math.min(Math.max(0, from), Math.max(0, what.duration - 0.05));
}

/** `seekSong` (src/state/runs.ts) for one recording playing on its own, as `startOne` started it with no `segments` of its own. */
export async function seekOne(engine: Engine, owner: object, setup: { song: Song | null; storage: Storage | null }, what: OneRecording, from: number): Promise<number | null> {
  const { song: s, storage } = setup;
  if (!storage || !ownsEngine(owner) || !engine.isRunning() || (!s && !what.path)) return null;
  if (!engineHolds(loadKey(nativeClips(s, storage, oneClip(what)), mixOfOne(what)))) return null;
  const at = oneStart(what, from);
  try {
    await engine.seek(at, [], fadeInAt([{ clip: 0, at: 0, offset: 0, length: what.duration }], at));
    return at;
  } catch {
    return null;
  }
}
