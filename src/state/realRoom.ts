import { useEffect, useState } from 'react';
import { EXPORT_RATE, SongAudio, type FinishedRecording, type NativeClip, type StoppedEvent } from '../../modules/song-audio';
import { WINDOW_SECONDS } from '../core/boost';
import { stillCleaning } from '../core/clean';
import { errorDetail, failureText, stoppedBecause, type StoppedWhy } from '../core/failure';
import { songSegments, withFades } from '../core/loop';
import { PLAIN_MASTER } from '../core/mixdown';
import { fromDb, integratedLoudness, kWeightingList } from '../core/loudness';
import {
  LINE_UP_RATE,
  LINE_UP_SECONDS,
  MOST_TIMES,
  ROOM_EXTRA,
  ROOM_LEAD,
  addPass,
  addRoom,
  fileBoostDb,
  lineUpAt,
  newRoom,
  newRoomId,
  nextRoomName,
  peakBetween,
  playBoostDb,
  playedAgain,
  roomKeptText,
  roomLength,
  roomMatchDb,
  roomSchedule,
  roomStretches,
  setRoom,
  storedDb,
  tooLoud,
  type RoomPlay,
} from '../core/realRoom';
import { recordUnprocessed } from '../core/recordingInput';
import { LAG_SURE, LAG_WINDOW, findLag } from '../core/songRemoval';
import { NO_SONG_REVERB } from '../core/songReverb';
import { AS_RECORDED } from '../core/speed';
import { outputKindOf, type OutputKind } from '../core/output';
import { recordingDelay } from '../core/timeline';
import { stillTuning } from '../core/tune';
import type { RoomPart, RoomPass, Settings, Song } from '../core/types';
import { NO_WHOLE_MIX } from '../core/wholeMix';
import { engineLoaded } from './engineLoad';
import { letGoOfEngine, onEngineTaken, ownsEngine, takeEngine } from './engineOwner';
import { withoutGuitar } from './guitar';
import { beginJob, stopJob, type RunningJob } from './jobs';
import { ONE_MIX, keepInScraps, setSpeedFor, startingFresh } from './playback';
import { readMono, writeTurnedUp } from './samples';
import { statusStore } from './statusStore';
import type { Storage } from './storage';
import { inputOptionsNow } from './useInputOptions';
import type { Change } from './useSong';
import { NO_MICROPHONE } from './useTransport';

/**
 * Recording a room (src/core/realRoom.ts): what a track plays goes out loud and the microphone records it, and each
 * time after the first plays the recording before it. It takes as long as it takes to hear, so it's a job on Activity
 * and goes on with the track's panel shut. Every time through is saved as it's done, so stopping, a call or something
 * else in Tinpan playing only loses the one that was going.
 */

export type RoomStatus =
  | { kind: 'recording'; job: string; /** Which time through, from 1. */ n: number; of: number; /** 0 to 1, over all of them. */ done: number }
  /** What there is to say about the last one: why it stopped, or that it was too loud. */
  | { kind: 'said'; text: string };

const status = statusStore<RoomStatus>();

/** What recording a room for a track is doing, or said when it ended; null when there's nothing to say. */
export function useRoomStatus(trackId: string): RoomStatus | null {
  return status.use(trackId);
}

export function dismissRoomStatus(trackId: string): void {
  status.set(trackId, null);
}

/** Stops recording a room. What's been through it already is kept. */
export function stopRoom(job: string): void {
  stopJob(job);
}

/** Where the sound goes now, followed as it changes: a room is recorded from what comes out of there. The speaker in the web preview. */
export function useOutputKind(): OutputKind {
  const [output, setOutput] = useState<OutputKind>('speaker');
  useEffect(() => {
    if (!SongAudio) return;
    const engine = SongAudio;
    const read = () => setOutput(outputKindOf(engine.route().output));
    read();
    const sub = engine.addListener('onRoute', read);
    return () => sub.remove();
  }, []);
  return output;
}

/** Why recording a room can't go on, said as it is. */
class RoomRefusal extends Error {
  constructor(readonly said: string) {
    super(said);
  }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** How often a time through checks for Stop and says how far along it is (ms). */
const CHECK_MS = 200;

type Engine = NonNullable<typeof SongAudio>;

interface Heard {
  pass: RoomPass;
  /** How long it's to be played for the next one, in seconds. */
  length: number;
  /** How far to turn it up to play it again. */
  db: number;
  /** How long after it was played it was heard, past what the phone says and what's set for it. */
  late: number;
  loud: boolean;
}

interface RecordRoom {
  song: Song;
  trackId: string;
  name: string;
  times: number;
  storage: Storage;
  settings: Pick<Settings, 'extraDelay'>;
  change: Change;
}

export function recordRoom(args: RecordRoom): Promise<void> {
  // The room has to be heard by the microphone, not the guitar's input.
  return withoutGuitar(() => recordRoomNow(args));
}

async function recordRoomNow(args: RecordRoom): Promise<void> {
  const { song, trackId, storage, settings, change } = args;
  const engine = SongAudio;
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track) return;
  const say = (text: string) => status.set(trackId, { kind: 'said', text });
  if (!engine) return say('Recording a room works in the iPhone and Mac app.');
  const stretches = roomStretches(song, track);
  const refused = stretches.length === 0 ? `Nothing plays on ${track.name} yet, so there's nothing to play in the room.` : stillCleaning(song, [trackId]) ?? stillTuning(song, [trackId]);
  if (refused) return say(refused);
  if (!(await engine.requestMicrophone().catch(() => false))) return say(NO_MICROPHONE);

  const of = Math.min(MOST_TIMES, Math.max(1, Math.round(args.times)));
  const name = args.name.trim() || nextRoomName(track);
  const length = roomLength(stretches);
  const each = ROOM_LEAD + length + ROOM_EXTRA;
  const job = beginJob({ kind: 'room', songId: song.id, songTitle: song.title, takeId: null, target: track.name, tab: 'layers', stoppable: true });
  const report = (n: number, through: number) => {
    const done = (n - 1 + Math.min(1, through)) / of;
    job.progress(done);
    status.set(trackId, { kind: 'recording', job: job.id, n, of, done });
  };
  report(1, 0);

  const owner = {};
  const turn = new Turn(engine, owner);
  const roomId = newRoomId(new Date());
  let kept = 0;
  let loud = false;
  /** The room is the track's from its first time through, and plays once there's nothing more to record. */
  const playThroughIt = () => {
    if (kept > 0) change((s) => (s.tracks.some((t) => t.id === trackId && t.rooms?.some((r) => r.id === roomId)) ? setRoom(s, trackId, { on: true, roomId, times: kept }, new Date()) : s), { now: true });
  };
  try {
    const path = (file: string) => storage.library.path(song.id, file);
    const levels: Record<string, number[]> = {};
    for (const file of new Set(stretches.map((s) => s.file))) {
      await storage.ensureDownloaded(path(file));
      levels[file] = await engine.peaks(path(file), WINDOW_SECONDS);
    }
    const boosts = stretches.map((s) => playBoostDb(peakBetween(levels[s.file], WINDOW_SECONDS, s.offset, s.offset + s.to - s.from)));
    if (boosts.every((db) => db === null)) throw new RoomRefusal(`${track.name} is silent, so there's nothing to play in the room.`);
    const first: RoomPlay[] = stretches.map((s, i) => ({ ...s, db: storedDb(boosts[i] ?? 0) }));
    const parts: RoomPart[] = stretches.map(({ offset: _offset, ...s }, i) => ({ ...s, db: first[i].db }));
    const source = await heardOf(engine, first, path, length);

    await turn.begin(storage);
    let plays = first;
    let playsLevels = levels;
    let late: number | null = null;
    for (let n = 1; n <= of; n++) {
      const recording = await timeThrough({ engine, turn, plays, path, seconds: each, job, storage, onProgress: (through) => report(n, through) });
      if (recording === 'stopped') break;
      const heard = await listenBack({ engine, recording, plays, levels: playsLevels, path, length, source, settings, late, storage, track: track.name });
      const file = await keepRecording(storage, song.id, heard.path, recording, roomId, n);
      const pass: RoomPass = { ...heard.pass, file };
      const now = new Date();
      let placed = false;
      change(
        (s) => {
          const next = n === 1 ? addRoom(s, trackId, newRoom(name, parts, roomId, pass, now), now) : addPass(s, trackId, roomId, pass, now);
          placed = next !== s;
          return next;
        },
        { now: true, history: false },
      );
      if (!placed) throw new RoomRefusal(n === 1 ? `${track.name} was deleted while its room was being recorded.` : `${name} was deleted while it was being recorded.`);
      kept = n;
      loud = loud || heard.loud;
      late = heard.late;
      plays = [playedAgain(pass, heard.length, heard.db)];
      playsLevels = n < of ? { [file]: await engine.peaks(path(file), WINDOW_SECONDS) } : {};
    }
    playThroughIt();
    const over = loud ? `The room was too loud for the microphone in places. If it sounds rough, turn the volume down and record it again.` : null;
    if (kept === of) {
      job.finish();
      status.set(trackId, over ? { kind: 'said', text: over } : null);
    } else {
      job.cancel();
      say([`Stopped. ${roomKeptText(kept)}`, ...(over ? [over] : [])].join(' '));
    }
  } catch (e) {
    playThroughIt();
    const why = e instanceof EngineStopped ? `Recording the room stopped because ${stoppedBecause(e.why)}.` : e instanceof RoomRefusal ? e.said : failureText("Couldn't record the room.", e);
    const text = kept > 0 || e instanceof EngineStopped ? `${why} ${roomKeptText(kept)}` : why;
    job.fail(e instanceof RoomRefusal || e instanceof EngineStopped ? text : errorDetail(e));
    say(text);
  } finally {
    turn.end();
  }
}

// ==== One time through ====

/** The engine stopped by itself, or went to something else. */
class EngineStopped extends Error {
  constructor(readonly why: StoppedWhy) {
    super(stoppedBecause(why));
  }
}

/** This recording's hold on the engine: who took it, or why it stopped by itself. */
class Turn {
  private over: StoppedWhy | null = null;
  private recording = false;
  private cut: ReturnType<Engine['stop']> | null = null;
  private ended!: () => void;
  /** Settles when the engine is lost or stops by itself. */
  readonly lost = new Promise<void>((resolve) => (this.ended = resolve));
  private readonly off: (() => void)[] = [];

  constructor(
    private readonly engine: Engine,
    readonly owner: object,
  ) {}

  async begin(storage: Storage): Promise<void> {
    const { engine, owner } = this;
    takeEngine(owner);
    // Stopped there and then, as measuring the delay does (src/state/measure.ts), so what the stop hands back is never the new owner's recording.
    this.off.push(
      onEngineTaken(owner, () => {
        if (this.recording) this.cut = engine.stop().catch(() => null);
        this.finish('taken');
      }),
    );
    const stopped = engine.addListener('onStopped', (e: StoppedEvent) => this.recording && this.finish(e.reason));
    this.off.push(() => stopped.remove());
    // A song playing on from a screen that's shut stops for it; a recording it hands back is kept.
    if (!engine.isRunning()) return;
    const result = await engine.stop().catch(() => null);
    if (result) await keepInScraps(storage, result).catch(() => undefined);
  }

  private finish(why: StoppedWhy): void {
    this.over = this.over ?? why;
    this.ended();
  }

  check(): void {
    if (this.over) throw new EngineStopped(this.over);
  }

  start(): void {
    this.recording = true;
  }

  /** Ends the recording and gives it back. */
  async stop(): Promise<FinishedRecording | null> {
    this.recording = false;
    return this.cut ?? (ownsEngine(this.owner) ? this.engine.stop() : null);
  }

  end(): void {
    for (const off of this.off) off();
    letGoOfEngine(this.owner);
  }
}

/** Plays `plays` out loud and records the room, start to end. What was recorded is thrown away when it's stopped or cut off part way: it's of something the song still has. */
async function timeThrough(args: { engine: Engine; turn: Turn; plays: RoomPlay[]; path: (file: string) => string; seconds: number; job: RunningJob; storage: Storage; onProgress: (through: number) => void }): Promise<FinishedRecording | 'stopped'> {
  const { engine, turn, plays, path, seconds, job, storage, onProgress } = args;
  const { owner } = turn;
  if (job.stopped()) return 'stopped';
  turn.check();
  const { clips, segments } = laidOut(plays, path);
  await startingFresh(engine, owner, async () => {
    engineLoaded(null);
    await engine.load(clips, ONE_MIX, NO_SONG_REVERB, NO_WHOLE_MIX);
    await setSpeedFor(engine, AS_RECORDED, false, 'record');
    turn.check();
    turn.start();
    // Never monitored: the microphone is to hear the room, not itself.
    await recordUnprocessed(engine, inputOptionsNow(), () => engine.record(0, [], false, segments, '', false));
  });
  const began = Date.now();
  const passed = () => (Date.now() - began) / 1000 / seconds;
  let over = false;
  void turn.lost.then(() => (over = true));
  while (passed() < 1 && !job.stopped() && !over) {
    await Promise.race([wait(CHECK_MS), turn.lost]);
    onProgress(passed());
  }
  const whole = passed() >= 1;
  const result = await turn.stop();
  const drop = async () => {
    if (result) await storage.files.remove(result.path).catch(() => undefined);
  };
  try {
    turn.check();
  } catch (e) {
    await drop();
    throw e;
  }
  if (!whole) {
    await drop();
    return 'stopped';
  }
  if (!result) throw new RoomRefusal('Nothing was recorded. Try again.');
  return result;
}

/** What's played, as the engine takes it. */
function laidOut(plays: readonly RoomPlay[], path: (file: string) => string): { clips: NativeClip[]; segments: ReturnType<typeof withFades> } {
  const schedule = roomSchedule(plays);
  return { clips: schedule.map(({ trackId, file, start, offset, length, gain }) => ({ trackId, path: path(file), start, offset, length, gain })), segments: withFades(songSegments(schedule), schedule) };
}

// ==== What was recorded ====

/** How loud `plays` is, played one after another: its loudness (LUFS) and its loudest sample. */
async function heardOf(engine: Engine, plays: readonly RoomPlay[], path: (file: string) => string, length: number): Promise<{ lufs: number; peak: number }> {
  const { clips, segments } = laidOut(plays, path);
  const measured = await engine.measure(clips, ONE_MIX, segments, PLAIN_MASTER, NO_SONG_REVERB, NO_WHOLE_MIX, { length: ROOM_LEAD + length, from: 0, kWeights: kWeightingList(EXPORT_RATE), truePeak: [] });
  return { lufs: integratedLoudness(measured.blocks), peak: measured.peak };
}

/**
 * Finds what was played in what the microphone recorded (`findLag`) and how loud it came back. A recording it can't be
 * heard in is refused the first time; later the room hasn't moved, so it's as late as the time before (`late`).
 */
async function listenBack(args: {
  engine: Engine;
  recording: FinishedRecording;
  plays: readonly RoomPlay[];
  levels: Readonly<Record<string, readonly number[]>>;
  path: (file: string) => string;
  length: number;
  source: { lufs: number; peak: number };
  settings: Pick<Settings, 'extraDelay'>;
  late: number | null;
  storage: Storage;
  track: string;
}): Promise<Omit<Heard, 'pass'> & { pass: Omit<RoomPass, 'file'>; path: string }> {
  const { engine, recording, plays, levels, path, length, source, settings, storage, track } = args;
  try {
    // Where the phone's own figures put it; the room, and anything they miss, is the rest.
    const expected = ROOM_LEAD - recording.firstSampleAt + recordingDelay(recording, settings);
    const windows: { heard: Float32Array; played: Float32Array }[] = [];
    for (const at of lineUpAt(plays, levels, WINDOW_SECONDS)) {
      if (expected + at < 0) continue;
      windows.push({ heard: await readMono(recording.path, LINE_UP_RATE, expected + at, LINE_UP_SECONDS), played: await playedFrom(plays, path, at) });
    }
    const lag = findLag(windows, LINE_UP_RATE);
    const late = lag && lag.sure >= LAG_SURE ? lag.lag / LINE_UP_RATE : args.late;
    if (late === null) throw new RoomRefusal(`Couldn't hear ${track} clearly in the recording. Turn the volume up, or move the phone closer to where the sound comes out, and try again.`);
    const start = Math.max(0, expected + late);
    const lasts = Math.max(0, Math.min(length, recording.duration - start));
    const peak = Math.max(0, ...(await engine.peaks(recording.path, WINDOW_SECONDS)));
    const match = roomMatchDb(source, await heardOf(engine, [{ at: 0, from: 0, to: lasts, file: recording.path, offset: start, db: 0 }], (file) => file, length));
    // A phone's microphone records quietly. The file itself is turned up, since a clip can only be turned up so far.
    const boost = fileBoostDb(match, peak);
    const louder = boost > 0 ? await writeTurnedUp(recording.path, fromDb(boost)).catch(() => null) : null;
    if (louder) await storage.files.remove(recording.path).catch(() => undefined);
    const db = storedDb(match - (louder ? boost : 0));
    return { pass: { start, db }, path: louder ?? recording.path, length: lasts, db: playBoostDb(louder ? peak * fromDb(boost) : peak) ?? 0, late, loud: tooLoud(peak) };
  } catch (e) {
    await storage.files.remove(recording.path).catch(() => undefined);
    throw e;
  }
}

/** The samples playing `at` seconds into `plays`, `LAG_WINDOW` of them, as loud as they were played. */
async function playedFrom(plays: readonly RoomPlay[], path: (file: string) => string, at: number): Promise<Float32Array> {
  const out = new Float32Array(LAG_WINDOW);
  const play = plays.find((p) => at >= p.at - 1e-6 && at < p.at + p.to - p.from);
  if (!play) return out;
  const into = at - play.at;
  const read = await readMono(path(play.file), LINE_UP_RATE, play.offset + into, Math.min(LINE_UP_SECONDS, play.to - play.from - into));
  const gain = fromDb(play.db);
  for (let i = 0; i < Math.min(read.length, LAG_WINDOW); i++) out[i] = read[i] * gain;
  return out;
}

/** Moves a time through the room into the song. One that can't go there is kept in Scraps, where a recording with nowhere to go waits. */
async function keepRecording(storage: Storage, songId: string, path: string, recording: FinishedRecording, roomId: string, n: number): Promise<string> {
  try {
    return await storage.library.importRoom(songId, path, roomId, n);
  } catch (e) {
    const inScraps = await keepInScraps(storage, { path, duration: recording.duration }).then(
      () => true,
      () => false,
    );
    throw new RoomRefusal(failureText(`Couldn't save the room with the song.${inScraps ? ' The recording is in Scraps.' : ''}`, e));
  }
}
