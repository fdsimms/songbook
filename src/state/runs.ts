import type { NativeMix, SongAudio } from '../../modules/song-audio';
import { fadeInAt, loopEntry, loopLength, SEEK_FADE, withFades, type Loop, type Segment } from '../core/loop';
import { changeAt, clickChange, onward, rearranged, runClicks, runLoop, runSchedule, runSegments, shifted, sinceAfter, songRun, type Run } from '../core/run';
import { NO_SONG_REVERB } from '../core/songReverb';
import { playbackSpeed } from '../core/speed';
import { songLength, type Click, type ScheduledClip } from '../core/timeline';
import type { Song } from '../core/types';
import { NO_WHOLE_MIX } from '../core/wholeMix';
import { engineHolds, engineLoaded, engineRun, engineRuns, type EngineRun } from './engineLoad';
import { ownsEngine } from './engineOwner';
import { duckLevels } from './levels';
import { ensurePluginStates, lateFor } from './plugins';
import { loadKey, nativeClips, soundOf, type PlaybackSetup, type SongSound } from './songSound';

/**
 * A run of the song on the engine (src/core/run.ts): worked out to start it, moved when the playhead is, and
 * changed as the song is edited, its loop switched or its metronome turned on or off, all without stopping.
 */

type Engine = NonNullable<typeof SongAudio>;

/** A run worked out for the engine to load. */
export interface PlannedRun {
  run: Run;
  song: Song;
  schedule: ScheduledClip[];
  sound: SongSound;
}

/** What a loaded run plays, and from where. */
export interface RunQueue {
  startAt: number;
  clicks: Click[];
  segments: Segment[];
}

const NOTHING: SongSound = { mix: [], songReverb: NO_SONG_REVERB, wholeMix: NO_WHOLE_MIX };

export async function planRun(run: Run, setup: Pick<PlaybackSetup, 'song' | 'storage' | 'comparing'>): Promise<PlannedRun> {
  const { song, storage, comparing } = setup;
  // The levels are read now, so a Play straight after turning one track down under another isn't without its dips.
  const sound = run.kind === 'take' ? NOTHING : soundOf(song, await duckLevels(song, storage), storage, comparing);
  return { run, song, schedule: runSchedule(run, song), sound };
}

/** What `plan` plays, once it's loaded: how early each track starts for its plugins' delay is only known then (`lateFor`). */
export async function queueRun(plan: PlannedRun, metronome: boolean): Promise<RunQueue> {
  const { run, song, schedule, sound } = plan;
  const { startAt, clicks } = runClicks(run, song, metronome);
  return { startAt, clicks, segments: await lateFor(sound.mix, sound.wholeMix, withFades(runSegments(run, schedule), schedule), schedule) };
}

/** Notes what the engine was just started on, so it can be changed while it plays. `at` is the run time its players started at, any earlier than now when absent. */
export function noteRun(plan: PlannedRun, queue: Pick<RunQueue, 'clicks' | 'segments'>, storage: PlaybackSetup['storage'], at = -Infinity): void {
  if (!storage) return engineRuns(null);
  const { run, song, schedule, sound } = plan;
  engineRuns({
    run,
    schedule,
    clips: nativeClips(song, storage, schedule),
    segments: queue.segments,
    since: schedule.map(() => at),
    clicks: queue.clicks,
    tracks: sound.mix.map((m) => m.trackId),
  });
}

/** One change at a time: each is worked out from what the one before left queued. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = turn.then(work, work);
  turn = mine.catch(() => undefined);
  return mine;
}

/** Where the song starts playing straight through for `from`: from the top when `from` is at the end. */
export function songStart(s: Song, from: number): number {
  return from >= songLength(s) - 0.05 ? 0 : Math.max(0, from);
}

/** The part of a section the engine goes round, or null for none. */
export function loopOf(loop: Loop | null): Loop | null {
  return loop && loopLength(loop) > 0 ? { start: loop.start, end: loop.end } : null;
}

/**
 * The song as the engine holds it for `owner` while it runs, or null when the engine isn't running it or
 * holds something else than the song as it is now.
 */
async function heldRun(engine: Engine, owner: object, run: Run, setup: PlaybackSetup): Promise<{ plan: PlannedRun; queue: RunQueue } | null> {
  const { song: s, storage } = setup;
  if (!storage || !ownsEngine(owner) || !engine.isRunning()) return null;
  const plan = await planRun(run, setup);
  if (!engineHolds(loadKey(nativeClips(s, storage, plan.schedule), plan.sound.mix))) return null;
  return { plan, queue: await queueRun(plan, setup.settings.metronome) };
}

/** The segments the song plays straight through as the engine holds it (`heldRun`), for scrubbing. */
export async function heldSegments(engine: Engine, owner: object, setup: PlaybackSetup): Promise<Segment[] | null> {
  return (await heldRun(engine, owner, { kind: 'song', from: 0, loop: null, countInBars: 0 }, setup))?.queue.segments ?? null;
}

/**
 * While the song plays for `owner` (nothing recording): moves the playhead to `from`, going on round `loop` or
 * straight through, without stopping (`engine.seek`), so it isn't heard to stop and start again and nothing on
 * screen goes to stopped and back. A `from` outside the loop goes to its start. Only when the engine still
 * holds the song as it is now. Resolves to where it moved, or null when it can't, and the caller plays again
 * from there. Match loudness stays as the last Play set it, like any other change made while playing.
 */
export function seekSong(engine: Engine, owner: object, setup: PlaybackSetup, from: number, loop: Loop | null, open = false): Promise<number | null> {
  return inTurn(async () => {
    const round = loopOf(loop);
    const at = round ? loopEntry(round, from, true) : open ? Math.max(0, from) : songStart(setup.song, from);
    const held = await heldRun(engine, owner, songRun(at, round, 0, open), setup);
    if (!held) return null;
    try {
      await engine.setSweepLoop(round?.start ?? 0, round ? loopLength(round) : 0);
      await engine.seek(at, held.queue.clicks, fadeInAt(held.queue.segments, at));
      noteRun(held.plan, held.queue, setup.storage, at);
      return at;
    } catch {
      return null;
    }
  });
}

/** The change waiting its turn for whatever the song is by then, so a drag's many edits don't queue up behind each other. */
let waiting: { owner: object; made: Promise<Changed> } | null = null;

/** How far ahead of the playhead a change is made, in seconds: time to open files and queue them, longer on the second try. */
const AHEAD = [0.3, 0.7];

/** How a change to what plays went: made, nothing to change, a place to play from instead (the loop's start), or couldn't be made. */
export type Changed = 'done' | 'none' | 'failed' | { jump: number };

/**
 * While the song plays for `owner`: turns what the engine has queued into the song as it is now, without
 * stopping. Clips that sound the same from here on play on untouched, the rest crossfade (src/core/run.ts
 * `rearranged`). A track added since has its effects made first. `setup` is read when the change is made.
 */
export function followEdits(engine: Engine, owner: object, setup: () => PlaybackSetup | null): Promise<Changed> {
  if (waiting?.owner === owner) return waiting.made;
  const mine = {
    owner,
    made: inTurn(() => {
      if (waiting === mine) waiting = null;
      return change(engine, owner, setup, (run) => run);
    }),
  };
  waiting = mine;
  return mine.made;
}

/** Turns what plays into another run of the song the way an edit is made: Loop switched while it plays, a recording begun over it. */
export function changeRun(engine: Engine, owner: object, setup: () => PlaybackSetup | null, to: (run: Run) => Run): Promise<Changed> {
  return inTurn(() => change(engine, owner, setup, to));
}

async function change(engine: Engine, owner: object, setup: () => PlaybackSetup | null, to: (run: Run) => Run): Promise<Changed> {
  for (const ahead of AHEAD) {
    const had = engineRun();
    const given = setup();
    if (!had || !given?.storage || !ownsEngine(owner) || !engine.isRunning()) return 'none';
    try {
      return await turnInto(engine, owner, had, given, to(had.run), ahead);
    } catch {
      // Too late for the moment it picked, or a file wouldn't open: once more, further ahead.
    }
  }
  return 'failed';
}

/**
 * Has the engine make the effects of the tracks in `mix` it hasn't got, for a recording about to go on one while the
 * song plays. Not waited for: a track can be recorded through as soon as this is called, and its plugins join in as
 * they open, so nothing sung meanwhile is missed.
 */
export function wireNewTracks(engine: Engine, mix: NativeMix[]): void {
  const had = engineRun();
  const added = mix.filter((m) => had && !had.tracks.includes(m.trackId));
  if (!had || added.length === 0) return;
  void engine.addTracks(mix).catch(() => {});
  engineRuns({ ...had, tracks: [...had.tracks, ...added.map((m) => m.trackId)] });
}

/** While a recording runs for `owner`: only its clicks follow the metronome and the song's tempo, since what plays under a recording stays put. */
export function followClicks(engine: Engine, owner: object, setup: () => Pick<PlaybackSetup, 'song' | 'settings'> | null): Promise<void> {
  return inTurn(async () => {
    const had = engineRun();
    const given = setup();
    if (!had || !given || !ownsEngine(owner) || !engine.isRunning()) return;
    await turnClicks(engine, had, runClicks(had.run, given.song, given.settings.metronome).clicks, AHEAD[0]);
  });
}

/** Has `clicks` played in place of the ones `had` has to come, from the first moment `lead` seconds ahead that cuts none short. */
async function turnClicks(engine: Engine, had: EngineRun, clicks: Click[], lead: number): Promise<void> {
  const from = clickChange(had.clicks, clicks, engine.position() + lead);
  if (from === null) return;
  await engine.setClicks(clicks.filter((c) => c.time >= from), from);
  if (engineRun() === had) engineRuns({ ...had, clicks });
}

async function turnInto(engine: Engine, owner: object, had: EngineRun, setup: PlaybackSetup, run: Run, ahead: number): Promise<Changed> {
  const { song: s, storage, settings } = setup;
  const st = storage!;
  const plan = await planRun(run, setup);
  const { schedule, sound } = plan;
  const clips = nativeClips(s, st, schedule);
  const has = new Set(had.clips.map((c) => c.path));
  for (const path of new Set(clips.map((c) => c.path))) if (!has.has(path)) await st.ensureDownloaded(path);
  const added = sound.mix.filter((m) => !had.tracks.includes(m.trackId));
  if (added.length > 0) {
    await ensurePluginStates(added, st);
    await engine.addTracks(sound.mix);
    // Tracks put in a group that has just been made go through it from here.
    await engine.setMix(sound.mix, sound.songReverb, sound.wholeMix);
  }
  const tracks = [...had.tracks, ...added.map((m) => m.trackId)];
  const { segments, clicks } = await queueRun(plan, settings.metronome);
  // Stopped, started on something else or taken while those were fetched: there's nothing left to change.
  if (engineRun() !== had || !ownsEngine(owner) || !engine.isRunning()) return 'none';

  const rate = playbackSpeed(setup.practice, run.kind === 'song' ? 'song' : 'record').rate;
  const loop = runLoop(run);
  const next = onward(runLoop(had.run), loop, engine.position() + ahead * rate, run.kind !== had.run.kind);
  if ('jump' in next) return next;
  const { shift } = next;
  const was = { clips: had.clips, segments: shifted(had.segments, shift), since: had.since.map((t) => t + shift) };
  const { at, fade } = shift === 0 && run === had.run ? changeAt(s, had.schedule, schedule, next.at, loop) : { at: next.at, fade: true };
  const { kept, segments: fresh, same } = rearranged(was, { clips, segments }, at, fade);
  if (!same || shift !== 0) {
    await engine.rearrange({ clips, kept, segments: fresh, at, shift, fade: fade ? SEEK_FADE : 0 });
    if (runLoop(had.run) !== loop) await engine.setSweepLoop(loop?.start ?? 0, loop ? loopLength(loop) : 0);
  }
  const clicked = had.clicks.map((c) => ({ ...c, time: c.time + shift }));
  const left: EngineRun = { run, schedule, clips, segments, since: sinceAfter(was.since, kept, at), clicks: clicked, tracks };
  engineLoaded(loadKey(clips, sound.mix));
  engineRuns(left);

  await turnClicks(engine, left, clicks, ahead * rate);
  return 'done';
}
