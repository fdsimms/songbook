import { useStreamReference, type StreamTransport } from './useStreamReference';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio, type FinishedRecording, type NativeClick, type NativeMix, type NativeSegment } from '../../modules/song-audio';
import { recordingBoost } from './boost';
import { storedTakeDb } from '../core/boost';
import { failureText, stoppedMessage } from '../core/failure';
import { playsOnAfter } from './output';
import { landRecording } from '../core/comp';
import { newId } from '../core/id';
import { heardLevel, startLoudWatch } from '../core/levels';
import { addMark, markTime, marksInFile, marksInPasses, newMark } from '../core/marks';
import { chosenPass, loopClicks, loopLength, loopTime, passClip, passName, splitPasses, withFades, type Loop } from '../core/loop';
import { addTake, addTrack, newTrack, nextTakeName, nextTrackName } from '../core/song';
import { carriesOn, isSongsPlayback, latestTakeFile, placeOf, playbackOver, restartAt, type Playing } from '../core/nowPlaying';
import { startGate } from '../core/starting';
import { takeForEmptySong } from '../core/takeGroups';
import { countInBarsOf, takeClicks, takeCountInCut } from '../core/countIn';
import { heardPosition, outputLag } from '../core/heard';
import { clickGridOf } from '../core/grid';
import { cleanActive } from '../core/clean';
import { heardRaw } from '../core/hearRaw';
import { heardAlone, heardWithKeys } from '../core/volume';
import { clicksFor, mixOf, placeRecording, practiceClicks, recordingDelay, scheduleOf, shouldMonitor, songLength, type ScheduledClip } from '../core/timeline';
import { drumsRunOn } from '../core/drums';
import { gridOf, nextBeatboxName, type BeatboxRecording } from '../core/beatbox';
import { punchDb, punchRun, punchSegments, punchTail, punchedClip, type PunchRange } from '../core/punch';
import { layerSegments, loopLayerSegments } from '../core/recordOver';
import { boostable, eachInput, inputTakeName, trackForInput, type InputTarget } from '../core/recordingInput';
import { AS_RECORDED, playbackSpeed, type Practice } from '../core/speed';
import { newScrap, type Scrap } from '../core/scraps';
import { NO_SONG_REVERB, nativeSongReverb, type NativeSongReverb } from '../core/songReverb';
import { NO_WHOLE_MIX, nativeWholeMix, type NativeWholeMix } from '../core/wholeMix';
import type { Comparing } from '../core/reference';
import { useLoudnessMatch, type LoudnessMatch } from './loudnessMatch';
import type { Section, Settings, Song, Take } from '../core/types';
import { duckLevels, useDuckLevels } from './levels';
import { carryOn, takeBack } from './carried';
import { useScrubSound } from './useScrubSound';
import { EngineTakenError, letGoOfEngine, onEngineTaken, ownsEngine, stillOwned, takeEngine } from './engineOwner';
import { clearNowPlaying, nowPlayingOf, showNowPlaying, songSource, updateNowPlaying, type PlaybackControls } from './nowPlaying';
import { applyMaster } from './matchLoudness';
import { keepInScraps, loadClips, seekOne, seekSong, setClipGains, setSpeedFor, soundOf as engineSound, startingFresh, startOne, startSong, swapMadeTakes, type OneRecording } from './playback';
import { lateFor } from './plugins';
import type { Storage } from './storage';
import { noteRecording } from './recoveryNote';
import { inputsToRecord, startedInputs, type StartedRecording } from './recordInputs';
import { useInputMeters } from './useInputMeters';
import { useKeysTrack } from './usePlayKeys';
import type { SongClock } from '../core/keysRecording';
import type { Change } from './useSong';

/**
 * The transport for one song screen: playing the arrangement or one take, and recording a take or a
 * new layer. The engine (modules/song-audio) is one for the whole app; this decides what it plays and,
 * when a recording ends, turns it into a take (and a clip, for a layer) with src/core's functions.
 *
 * While it plays the song or a take, the lock screen shows it (src/state/nowPlaying.ts). Closing the
 * screen hands that playing on to src/state/carried.ts rather than stopping it (`carriesOn`), and
 * opening the song again takes it back.
 */

export type Mode = 'stopped' | 'playing' | 'recording';

/**
 * What is being recorded: a take on its own, a layer on a track (null makes a new track), pass after
 * pass over a looping section (src/core/loop.ts), each pass its own take, or a punch-in replacing one
 * stretch of a track (src/core/punch.ts), or a beatbox over a looping part, kept as one take for a
 * Drums track's beat to be made from (src/core/beatbox.ts). A take on its own keeps where the song's
 * playhead was (`from`), since the clock that runs while it records is the take's, not the song's, and
 * where the engine started (`startAt`, before 0 by its count-in, which is cut off the take).
 */
type Target =
  | { kind: 'take'; from: number; startAt: number }
  | { kind: 'layer'; trackId: string | null; from: number }
  | { kind: 'loop'; trackId: string | null; section: Section }
  | { kind: 'beatbox'; trackId: string; key: string; section: Section }
  | { kind: 'punch'; trackId: string; range: PunchRange; stopAt: number };

/** The take playing turned up by `db` (`Take.db`, kept to a tenth and left off at 0). */
function withDb(take: Take, db: number): Take {
  const { db: _db, ...rest } = take;
  const stored = storedTakeDb(db);
  return stored !== undefined ? { ...rest, db: stored } : rest;
}

/** Which input of a recording of several a file is, and the name the take for the whole recording would have. */
type NamedInput = { target: InputTarget; base: string };

/** `name` for a take of one input of several: "Take 4, Input 2". */
const named = (name: string, input?: NamedInput) => (input ? inputTakeName(name, input.target) : name);

/** How long Play click goes on for before stopping by itself. */
const PRACTICE_MINUTES = 10;

/** Kept here for the screens that already import it from the transport. */
export { keepInScraps };

export const NO_ENGINE = 'Recording and playback work in the iPhone and Mac app, not in this preview.';
/** What any screen that needs the microphone says when it's been refused. */
export const NO_MICROPHONE = "Tinpan can't use the microphone. Turn it on in the Settings app, under Tinpan.";

export interface Transport {
  mode: Mode;
  /**
   * Whether the transport is running or a recording that just stopped is still being saved. Leaving the
   * song waits for this, not for `mode`: a take is a file before it's in the song, and a song left in
   * between looks untouched.
   */
  busy: boolean;
  /** The playhead: where playback is now, or where it will start. */
  position: number;
  setPosition(t: number): void;
  /** The microphone's level, 0 to 1, while recording. */
  level: number;
  /** Whether the recording going now has been too loud anywhere (src/core/levels.ts). */
  tooLoud: boolean;
  /** A meter for each input while several inputs of an interface record at once; none otherwise. */
  inputMeters: { label: string; short: string; level: number }[];
  /** The take (or rummage bin scrap) playing on its own, if one is, and how far into it. */
  playingTakeId: string | null;
  takePosition: number;
  /** Slower or in another key, for playing the song and takes (src/core/speed.ts). Not saved. */
  practice: Practice;
  setPractice(p: Practice): void;
  /** Hear in mono (the whole mix panel): the song plays summed to mono while it's on. Not saved, never in Share mix. */
  mono: boolean;
  setMono(on: boolean): void;
  /** Hear raw (the mixer): the song plays with its processing off (src/core/hearRaw.ts). Not saved, never in Share mix. */
  raw: boolean;
  setRaw(on: boolean): void;
  /** Comparing the mix with a reference (src/core/reference.ts), null when not; not saved with the song. */
  comparing: Comparing | null;
  setComparing(fn: (c: Comparing | null) => Comparing | null): void;
  /** How Same loudness is getting on (src/state/loudnessMatch.ts). */
  loudnessMatch: LoudnessMatch;
  /** Taking turns with the song's reference on Apple Music (src/state/useStreamReference.ts). */
  stream: StreamTransport;
  /**
   * Marks this moment: on the take playing, or (while recording) on the take being recorded, which
   * gets it when the recording is saved. Does nothing otherwise.
   */
  mark(): void;
  /** While the song plays, the playhead being dragged along the ruler is at `at`: plays what's there when Scrub to hear is on (src/state/useScrubSound.ts). */
  scrubTo(at: number): void;
  /** The drag ended. */
  scrubEnd(): void;
  /** How many moments have been marked in the recording going now. */
  marksMade: number;
  /** The track a layer is being recorded onto ('new' for a new one), while recording one. */
  recordingTrack: string | 'new' | null;
  /** Whether the metronome is playing on its own (`playClick`). */
  clicking: boolean;
  /** The section going round while the transport runs a loop, and which pass it's on (0 during the count-in). */
  looping: Section | null;
  pass: number;
  /** Whether a recording is in its count-in: before the place it was started from, or the loop's first pass. */
  countingIn: boolean;
  /** The last thing that went wrong, for the screen to show. */
  message: string | null;
  clearMessage(): void;
  available: boolean;
  /**
   * Plays from `from` (the playhead by default), or round and round `loop`. `as` plays that version of
   * the song instead, unsaved: a beatboxed beat heard before it's kept. `alone` plays only that track
   * (`aloneTracks`), until it stops, without changing the song: a note's loop in the Notes editor.
   * `resume` is for switching a loop on while the song plays: it goes round `loop` from `from` when that is
   * inside it, instead of from the loop's start.
   */
  playSong(from?: number, loop?: Section | null, as?: Song, alone?: string | null, resume?: boolean, countIn?: boolean): Promise<void>;
  /**
   * The song's clock now, read from the engine at once, while the song plays (src/core/keysRecording.ts
   * `SongClock`); null when it isn't playing.
   */
  songClock(): SongClock | null;
  /**
   * Where the playhead is this moment while the song plays, read from the engine at once: what `position`
   * will show at its next update (what's heard, inside a loop's stretch), for a touch that has to land where
   * it was made (a drum pad). Null when the song isn't playing.
   */
  playheadNow(): number | null;
  /** The track heard on its own while the song plays, as `playSong`'s `alone` asked; null when every track is. */
  playingAlone: string | null;
  /** Plays a take on its own, from `from` seconds in (the start by default). */
  playTake(take: Take, from?: number): Promise<void>;
  /** Plays a recorded scrap from the rummage bin (src/core/scraps.ts). */
  playScrap(scrap: Scrap): Promise<void>;
  /** Plays the metronome alone, for practicing, until stopped (or ten minutes): at `bpm` when given (a tempo not yet in the song), else the song's tempo. */
  playClick(bpm?: number): Promise<void>;
  recordTake(): Promise<void>;
  /** Records a layer from the playhead, or pass after pass over `loop`. */
  recordLayer(trackId: string | null, loop?: Section | null): Promise<void>;
  /** Records beatboxing over `loop`, pass after pass, for the beat `key` of the Drums track `trackId` (src/core/beatbox.ts). */
  recordBeatbox(trackId: string, key: string, loop: Section): Promise<void>;
  /** The last beatbox recorded, once it's a take, until the Drums panel has used it or let it go. */
  beatboxed: BeatboxRecording | null;
  clearBeatboxed(): void;
  /** Records over `range` of a track to replace that stretch, starting a little before it and stopping just after. */
  recordPunch(trackId: string, range: PunchRange): Promise<void>;
  stop(): Promise<void>;
  /**
   * Stop, for leaving the song: a recording stops and is saved, but the song or a take playing (or
   * paused from the lock screen) is left to go on without the screen (src/state/carried.ts).
   */
  leave(): Promise<void>;
}

export function useTransport(args: {
  song: Song | null;
  change: Change;
  storage: Storage | null;
  settings: Settings;
}): Transport {
  const engine = SongAudio;
  const { song, change, storage, settings } = args;
  const [mode, setMode] = useState<Mode>('stopped');
  const [position, setPositionState] = useState(0);
  // The playhead as it is now, for a start that follows a stop without a render in between.
  const positionNow = useRef(0);
  const setPosition = useCallback((t: number) => {
    positionNow.current = t;
    setPositionState(t);
  }, []);
  // How far what's heard trails the engine while playing, and where that playing started (src/core/heard.ts).
  // Read as playback starts: a change of output stops the engine, and the old output's lag is the one that applied.
  const lag = useRef({ seconds: 0, from: 0 });
  const listenFrom = useCallback((from: number) => {
    lag.current = { seconds: engine ? outputLag(engine.route(), latest.current.settings) : 0, from };
  }, [engine]);
  const heardNow = useCallback((p: number) => {
    const what = playing.current;
    if (target.current || (what?.kind !== 'song' && what?.kind !== 'take')) return p;
    return heardPosition(p, lag.current.from, lag.current.seconds, playbackSpeed(latest.current.practice, what.kind).rate);
  }, []);
  const [saving, setSaving] = useState(false);
  const [level, setLevel] = useState(0);
  const [loud, setLoudState] = useState(false);
  // What this recording has heard, for the warning (src/core/levels.ts `heardLevel`).
  const loudWatch = useRef(startLoudWatch(0));
  const startLoud = useCallback(() => {
    loudWatch.current = startLoudWatch(Date.now() / 1000);
    setLoudState(false);
  }, []);
  const inputs = useInputMeters(engine);
  const [message, setMessage] = useState<string | null>(null);
  const [playingTakeId, setPlayingTakeId] = useState<string | null>(null);
  const [recordingTrack, setRecordingTrack] = useState<string | 'new' | null>(null);
  const [looping, setLooping] = useState<Section | null>(null);
  const [pass, setPass] = useState(0);
  const [clicking, setClicking] = useState(false);
  const [takePosition, setTakePosition] = useState(0);
  const [practice, setPractice] = useState<Practice>(AS_RECORDED);
  const [mono, setMono] = useState(false);
  const [raw, setRaw] = useState(false);
  const [comparing, setComparing] = useState<Comparing | null>(null);
  const [marksMade, setMarksMade] = useState(0);
  const [beatboxed, setBeatboxed] = useState<BeatboxRecording | null>(null);
  // Run times of the moments marked while recording, for the take(s) the recording becomes.
  const pendingMarks = useRef<number[]>([]);

  // The latest of everything, for callbacks that outlive a render (the poll, engine events).
  // The levels a track turned down under another needs (src/core/duck.ts), read as the song changes.
  const levels = useDuckLevels(song, storage);
  const loudnessMatch = useLoudnessMatch(song, storage, levels, comparing, setComparing, mode === 'recording');
  const latest = useRef({ song, storage, settings, change, mode, practice, levels, mono, comparing, raw });
  latest.current = { song, storage, settings, change, mode, practice, levels, mono, comparing, raw };
  const target = useRef<Target | null>(null);
  /** The song as the engine plays it (src/state/playback.ts `soundOf`). */
  const soundOf = (s: Song): { mix: NativeMix[]; songReverb: NativeSongReverb; wholeMix: NativeWholeMix } =>
    engineSound(s, latest.current.levels, latest.current.storage, latest.current.comparing);
  // The track `playSong` was asked to play on its own, until the next stop.
  const alone = useRef<string | null>(null);
  const [playingAlone, setPlayingAlone] = useState<string | null>(null);
  // The track an open keyboard plays (src/ui/song/PlayKeys.tsx), heard muted or not so its keys always sound.
  const keysTrack = useKeysTrack();
  const keysOpen = useRef(keysTrack);
  keysOpen.current = keysTrack;
  /** The song as it's heard: with only `alone`'s track when one plays on its own, with an open keyboard's track, and without its processing while Hear raw is on. */
  const heardWith = (s: Song, rawOn: boolean): Song => heardRaw(heardAlone(heardWithKeys(s, keysOpen.current), alone.current), rawOn);
  const heard = (s: Song): Song => heardWith(s, latest.current.raw);
  const mixWithPaths = (s: Song): NativeMix[] => soundOf(s).mix;
  const wholeWithPaths = (s: Song): NativeWholeMix => soundOf(s).wholeMix;
  /** Waits for the levels the song's dips need, so a Play straight after turning one down under another isn't without them. */
  const readLevels = async (s: Song) => {
    latest.current.levels = await duckLevels(s, latest.current.storage);
  };
  const playing = useRef<Playing | null>(null);
  /** The recording `playing` is, while a take or a scrap plays on its own. */
  const playingOne = useRef<OneRecording | null>(null);
  /** This screen, as src/state/engineOwner.ts and the lock screen know it. */
  const owner = useRef({}).current;
  /** What was paused from the lock screen, to go on from there. */
  const paused = useRef<{ what: Extract<Playing, { kind: 'song' | 'take' }>; one: OneRecording | null; at: number } | null>(null);
  /** Set while the lock screen's Pause stops the engine, so stopping leaves the lock screen showing it. */
  const pausing = useRef(false);
  /** Set when playback reached its end by itself, so `halt` holds it paused at the start instead of clearing the lock screen. */
  const ended = useRef(false);
  /** The stop in flight, if one is: everything that stops waits for the same one. */
  const stopOp = useRef<Promise<void> | null>(null);
  /** One Play or Record starting at a time, which Stop calls off (src/core/starting.ts). */
  const gate = useRef(startGate()).current;
  const begin = gate.begin;
  // Hearing the song under a finger dragged along the ruler while it plays; nothing unless Scrub to hear is on.
  const scrub = useScrubSound(engine, owner, () => {
    const { song: s, storage: st, settings: set, practice: pr, mono: mo, comparing: cmp } = latest.current;
    return s && set.scrubToHear ? { song: heard(s), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp } : null;
  });
  /**
   * The song as it is this moment, ahead of the next render: a recording saved by the stop just before
   * is already in it. (`change` hands over the song as it is, and a change that returns it is none.)
   */
  const songNow = (): Song | null => {
    let now = latest.current.song;
    latest.current.change((s) => {
      now = s;
      return s;
    });
    return now;
  };

  /** Starts recording on the engine: the inputs armed for the interface in use, one file each, or the one input the phone gives. */
  const startRecord = async (set: Settings, startAt: number, clicks: NativeClick[], monitor: boolean, segments: NativeSegment[], monitorTrack: string): Promise<StartedRecording> => {
    if (!engine) throw new Error(NO_ENGINE);
    const asked = await inputsToRecord(engine, set);
    stillOwned(owner);
    if (asked.length === 0) return { path: await engine.record(startAt, clicks, monitor, segments, monitorTrack), labels: [], notice: null };
    return startedInputs(asked, await engine.recordInputs(startAt, clicks, monitor, segments, monitorTrack, asked));
  };

  /** A recording just started: a note of where it is headed beside its file, the meter of each input, and what to say about inputs the interface didn't send. */
  const begun = (r: StartedRecording, songId: string) => {
    void noteRecording(latest.current.storage, r.path, { kind: 'song', songId });
    inputs.begin(r.labels);
    if (r.notice) setMessage(r.notice);
  };

  /** `t` aimed at the track named `name`, which is made when the song has none (an interface's second input and on). */
  const onInputTrack = (t: Target, name: string): Target => {
    if (t.kind === 'take') return t;
    const now = new Date();
    let trackId = '';
    latest.current.change(
      (cur) => {
        const found = trackForInput(cur.tracks, name);
        if (found) {
          trackId = found;
          return cur;
        }
        const track = newTrack(name, now);
        trackId = track.id;
        return addTrack(cur, track, now);
      },
      { now: true, history: false },
    );
    return { ...t, trackId };
  };

  /** Says why a start failed, unless something else took the engine while it waited, which isn't a failure. */
  const sayFailed = (what: string, e: unknown) => {
    if (!(e instanceof EngineTakenError)) setMessage(failureText(what, e));
  };

  /** Loads clips into the engine unless they're what it already holds. */
  const load = useCallback(
    async (clips: (ScheduledClip & { path?: string })[], mix: NativeMix[], songReverb: NativeSongReverb, wholeMix: NativeWholeMix) => {
      if (!engine) return;
      await loadClips(engine, () => stillOwned(owner), latest.current.song, latest.current.storage, clips, mix, songReverb, wholeMix);
    },
    [engine],
  );

  /** Shows what is playing (or paused) on the lock screen, with this screen answering its buttons. */
  const showPlaying = (what: Extract<Playing, { kind: 'song' | 'take' }>, one: OneRecording | null, at: number, on: boolean) => {
    const s = latest.current.song;
    if (!s) return;
    const length = what.kind === 'song' ? songLength(s) : what.until;
    const speed = playbackSpeed(latest.current.practice, what.kind).rate;
    showNowPlaying(owner, controls.current, nowPlayingOf({ source: songSource(s), what, label: one?.label, at, length, speed, playing: on, carried: false }));
  };

  /**
   * Turns a loop recording into one take per pass (`splitPasses`), each cut out of the recording by
   * the engine, and puts the chosen pass on the track. If cutting fails the whole recording becomes
   * one take instead, so nothing the microphone heard is lost.
   */
  const finishLoop = useCallback(async (result: FinishedRecording, t: Extract<Target, { kind: 'loop' }>, marked: number[], input?: NamedInput) => {
    const { storage: st, settings: set, change: apply } = latest.current;
    const s = songNow();
    if (!engine || !s || !st) throw new Error('The song is closed.');
    const now = new Date();
    const loop: Loop = { start: t.section.start, end: t.section.end };
    const pieces = splitPasses({ firstSampleAt: result.firstSampleAt, duration: result.duration, delay: recordingDelay(result, set), loop });
    // One level for every pass, worked out over the whole recording, so the passes play alike and a punch
    // into one matches the rest; an interface's inputs keep the level set on it (`boostable`).
    const db = boostable(result) ? await recordingBoost(result.path) : 0;
    const loopId = newId(now);
    const takes: { take: Take; piece: (typeof pieces)[number] }[] = [];
    try {
      const paths: string[] = [];
      for (const piece of pieces) paths.push(pieces.length === 1 ? result.path : await engine.extract(result.path, piece.from, piece.length));
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        const take = await st.library.importRecording(s.id, paths[i], piece.length, named(passName(t.section.name, piece.pass), input), now);
        takes.push({ take: withDb({ ...take, loop: { id: loopId, pass: piece.pass, at: piece.at } }, db), piece });
      }
    } catch (e) {
      // Passes already moved into the song stay; the whole recording joins them as one more take.
      const imported = withDb(await st.library.importRecording(s.id, result.path, result.duration, named(`${t.section.name}, every pass`, input), now), db);
      const wholeMarks = marksInFile(marked, result.firstSampleAt - result.inputLatency, result.duration).map((at) => newMark(at, now));
      const whole: Take = wholeMarks.length > 0 ? { ...imported, marks: wholeMarks } : imported;
      apply((cur) => [...takes.map((x) => x.take), whole].reduce((acc, tk) => addTake(acc, tk, now), cur), { now: true, history: false });
      setMessage(failureText(`Couldn't cut the recording into passes, so it's saved as one take, "${whole.name}".`, e));
      return;
    }
    if (pieces.length > 1) void st.files.remove(result.path).catch(() => {});
    const chosen = chosenPass(pieces);
    const onTrack = takes.find((x) => x.piece === chosen);
    const marks = marksInPasses(marksInFile(marked, result.firstSampleAt - result.inputLatency, result.duration), pieces);
    apply(
      (cur) => {
        let next = takes.reduce((acc, x) => addTake(acc, x.take, now), cur);
        for (const m of marks) if (takes[m.piece]) next = addMark(next, takes[m.piece].take.id, newMark(m.at, now), now);
        if (!onTrack?.piece.clip) return next;
        let trackId = t.trackId && next.tracks.some((tr) => tr.id === t.trackId) ? t.trackId : null;
        if (!trackId) {
          const track = newTrack(nextTrackName(next), now);
          next = addTrack(next, track, now);
          trackId = track.id;
        }
        // Over what's on the track already: the chosen pass plays, and the rest are kept to comp from. Its
        // edges fade, or crossfade where the track plays on across them (`passClip`, `landRecording`).
        const clip = { takeId: onTrack.take.id, ...passClip(onTrack.piece.clip) };
        return landRecording(next, trackId, { id: newId(now), ...clip }, clip, () => newId(now), now);
      },
      { now: true, history: false },
    );
  }, [engine]);

  const finish = useCallback(async (result: FinishedRecording, t: Target, marked: number[], input?: NamedInput) => {
    const { storage: st, settings: set, change: apply } = latest.current;
    const s = songNow();
    if (!s || !st) throw new Error('The song is closed.');
    const now = new Date();
    if (t.kind === 'loop') return finishLoop(result, t, marked, input);
    if (t.kind === 'beatbox') {
      // The whole recording is one take: what's heard in it is worked out from where the loop's first pass starts in it.
      const take = await st.library.importRecording(s.id, result.path, result.duration, nextBeatboxName(s), now);
      apply((cur) => addTake(cur, take, now), { now: true, history: false });
      const performedAt = result.firstSampleAt - recordingDelay(result, set);
      const bars = Math.max(1, Math.round(loopLength(t.section) / gridOf(s).bar));
      setBeatboxed({ takeId: take.id, trackId: t.trackId, key: t.key, origin: t.section.start - performedAt, duration: result.duration, bars });
      return;
    }
    // A take on its own starts on the first beat: the count-in before it is cut off (`takeCountInCut`), and if
    // cutting fails the whole recording is kept, count-in and all.
    let file = result.path;
    let duration = result.duration;
    let countIn = t.kind === 'take' ? takeCountInCut({ startAt: t.startAt, firstSampleAt: result.firstSampleAt, delay: recordingDelay(result, set), duration }) : 0;
    if (countIn > 0) {
      try {
        if (!engine) throw new Error(NO_ENGINE);
        file = await engine.extract(result.path, countIn, duration - countIn);
        duration -= countIn;
      } catch {
        countIn = 0;
      }
    }
    // Played turned up, the file kept exactly as recorded (`recordingBoost`). An interface's inputs keep the
    // level set on it, so the inputs of one take stay in balance (`boostable`).
    const own = boostable(result) ? await recordingBoost(file) : 0;
    const imported = withDb(await st.library.importRecording(s.id, file, duration, input ? named(input.base, input) : nextTakeName(s), now), own);
    if (countIn > 0) void st.files.remove(result.path).catch(() => {});
    // A mark is about what was being sung when it was tapped, which reached the file an input delay later.
    const marks = marksInFile(marked, result.firstSampleAt - result.inputLatency + countIn, duration).map((at) => newMark(at, now));
    const take: Take = marks.length > 0 ? { ...imported, marks } : imported;
    if (t.kind === 'take') {
      apply((cur) => addTake(cur, take, now), { now: true, history: false });
      return;
    }
    if (t.kind === 'punch') {
      const placed = placeRecording({ firstSampleAt: result.firstSampleAt, duration: result.duration, from: t.range.start, delay: recordingDelay(result, set) });
      const cut = placed ? punchedClip(placed, t.range) : null;
      apply(
        (cur) => {
          // As loud as the take it punches into, so the new line doesn't jump in level against the rest (`punchDb`).
          let next = addTake(cur, boostable(result) ? withDb(take, punchDb(cur, t.trackId, t.range, own)) : take, now);
          if (!cut || !placed) return next;
          let trackId = t.trackId;
          if (!next.tracks.some((tr) => tr.id === trackId)) {
            const track = newTrack(nextTrackName(next), now);
            next = addTrack(next, track, now);
            trackId = track.id;
          }
          // The stretch plays; what it replaced and the whole recording, run-up included, are kept to comp from.
          return landRecording(next, trackId, { id: newId(now), takeId: take.id, ...cut }, { takeId: take.id, ...placed }, () => newId(now), now);
        },
        { now: true, history: false },
      );
      return;
    }
    const placed = placeRecording({
      firstSampleAt: result.firstSampleAt,
      duration: result.duration,
      from: t.from,
      delay: recordingDelay(result, set),
    });
    apply(
      (cur) => {
        let next = addTake(cur, take, now);
        // Stopped during the count-in: the take is kept, but there's no clip, so no new track for one.
        if (!placed) return next;
        let trackId = t.trackId && next.tracks.some((tr) => tr.id === t.trackId) ? t.trackId : null;
        if (!trackId) {
          const track = newTrack(nextTrackName(next), now);
          next = addTrack(next, track, now);
          trackId = track.id;
        }
        // Recorded over audio on the track: the new one plays there, and what it covered is kept to comp from.
        return landRecording(next, trackId, { id: newId(now), takeId: take.id, ...placed }, { takeId: take.id, ...placed }, () => newId(now), now);
      },
      { now: true, history: false },
    );
  }, [finishLoop]);

  /**
   * Puts a finished recording where it belongs. One the song can't take (the song was deleted on the
   * other device, the file wouldn't move) or that this screen didn't start goes to Scraps instead, so
   * nothing that went through the microphone is dropped. Throws only when Scraps can't take it either.
   */
  const settleOne = useCallback(
    async (result: FinishedRecording, t: Target, marked: number[], input?: NamedInput) => {
      const st = latest.current.storage;
      try {
        await finish(result, t, marked, input);
      } catch (e) {
        if (!st) throw e;
        try {
          await keepInScraps(st, result);
        } catch {
          throw e;
        }
        setMessage(failureText("Couldn't add the recording to the song, so it's in Scraps.", e));
      }
    },
    [finish],
  );

  /**
   * `settleOne` for a whole recording. Several inputs of an interface are one file each on the same
   * clock (src/core/recordingInput.ts `eachInput`), settled in turn: the first onto the track recorded
   * on, the others each onto the track named for its input, made if the song has none. A file that can't
   * be added goes to Scraps without holding up the rest.
   */
  const settle = useCallback(
    async (whole: FinishedRecording, t: Target | null, marked: number[]) => {
      const st = latest.current.storage;
      if (!t) {
        if (st) await keepInScraps(st, whole);
        return;
      }
      const song = songNow();
      const base = song ? nextTakeName(song) : '';
      for (const { result, target } of eachInput(whole)) {
        const where = target.track.kind === 'named' ? onInputTrack(t, target.track.name) : t;
        await settleOne(result, where, marked, target.label ? { target, base } : undefined);
      }
    },
    [settleOne],
  );

  /** Stops the engine and saves a recording in progress. What ends by itself (the end of the song, a punch) stops through here. */
  const halt = useCallback((taken = false): Promise<void> => {
    if (!engine) return Promise.resolve();
    if (stopOp.current) return stopOp.current;
    const op = (async () => {
      try {
        // Another screen started what the engine has now (src/state/engineOwner.ts): only forget ours. As it
        // takes the engine (`taken`), what's there is still this screen's recording, which is stopped and saved.
        const mine = ownsEngine(owner);
        const result = mine || taken ? await engine.stop() : null;
        // Whatever plays next isn't the loop, and isn't in mono: the engine is the whole app's.
        if (mine) {
          await engine.setSweepLoop(0, 0);
          await engine.setMono(false);
        }
        const t = target.current;
        const what = mine ? playing.current : null;
        const one = playingOne.current;
        const atEnd = ended.current;
        const ran = !!(t || playing.current);
        const p = atEnd ? engine.position() : heardNow(engine.position());
        const marked = pendingMarks.current;
        pendingMarks.current = [];
        target.current = null;
        playing.current = null;
        playingOne.current = null;
        alone.current = null;
        setPlayingAlone(null);
        // The lock screen's Pause stops through here, and goes on showing what it paused; so does a
        // start from there, which stops first with nothing running. So does the end of the song or a
        // take, held paused at the start for Play to start it again.
        if (ran && atEnd && !t && what && what.kind !== 'click') {
          const at = restartAt(what);
          paused.current = { what, one, at };
          showPlaying(what, one, at, false);
        } else if (ran && !pausing.current) {
          paused.current = null;
          clearNowPlaying(owner);
        }
        if (result) setSaving(true);
        setMarksMade(0);
        setMode('stopped');
        setLevel(0);
        inputs.end();
        setPlayingTakeId(null);
        setRecordingTrack(null);
        setLooping(null);
        setClicking(false);
        setPass(0);
        deactivateKeepAwake('recording');
        if (t?.kind === 'layer' || t?.kind === 'take') setPosition(t.from);
        else if (t?.kind === 'punch') setPosition(t.range.start);
        else if (t?.kind === 'loop' || t?.kind === 'beatbox') setPosition(t.section.start);
        else if (what?.kind === 'song') setPosition(Math.max(0, what.loop ? loopTime(p, what.loop).time : p));
        if (result) await settle(result, t, marked);
      } catch (e) {
        setMessage(failureText("Couldn't save the recording.", e));
      } finally {
        setSaving(false);
      }
    })().finally(() => {
      ended.current = false;
      stopOp.current = null;
    });
    stopOp.current = op;
    return op;
  }, [engine, heardNow, owner, settle, setPosition]);

  /**
   * Stop, as the screen asks for it. A Play or Record still starting (waiting on a file from iCloud,
   * say) is called off first: it would otherwise start the engine after the stop, on a screen that
   * shows nothing running.
   */
  const stop = useCallback(async () => {
    await gate.cancel();
    await halt();
  }, [gate, halt]);

  /** Sets the engine's speed and Hear in mono for what is about to play (src/state/playback.ts `setSpeedFor`). */
  const speedFor = useCallback(
    async (what: 'song' | 'take' | 'click' | 'record') => {
      if (!engine) return;
      await setSpeedFor(engine, latest.current.practice, latest.current.mono, what);
    },
    [engine],
  );

  /**
   * Readies the engine for a recording or the click, which the lock screen doesn't show: a song paused
   * there is let go of, so its Play can't stop the recording.
   */
  const beginOther = () => {
    paused.current = null;
    clearNowPlaying(owner);
    takeEngine(owner);
  };

  const ensureMicrophone = useCallback(async (): Promise<boolean> => {
    if (!engine) return false;
    const ok = await engine.requestMicrophone();
    if (!ok) setMessage(NO_MICROPHONE);
    return ok;
  }, [engine]);

  const startSong_ = useCallback(
    (from?: number, loop?: Section | null, as?: Song, only?: string | null, resume?: boolean, countIn?: boolean) => begin(async (gone) => {
      const { storage: st, settings: set, practice: pr, mono: mo, comparing: cmp } = latest.current;
      if (!engine || !latest.current.song) return setMessage(NO_ENGINE);
      try {
        // Only moving the playhead of the song playing straight through: it goes on from there without a
        // stop (`seekSong`), so it isn't heard to stop and nothing here goes to stopped and back.
        const now = playing.current;
        if (from !== undefined && !as && !resume && !(loop && loopLength(loop) > 0) && latest.current.mode === 'playing' && now?.kind === 'song' && !now.loop && (only ?? null) === now.alone) {
          const s = songNow();
          const at = s && (await seekSong(engine, owner, { song: heard(s), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp }, from));
          if (gone()) return;
          if (at != null && playing.current === now) {
            listenFrom(at);
            setPosition(at);
            updateNowPlaying(owner, { at }, true);
            return;
          }
        }
        await halt();
        // Read after the stop: a recording it saved is in the song now, and the playhead is back where it started.
        const saved = songNow();
        const s = as && saved ? as : saved;
        if (!s || gone()) return;
        paused.current = null;
        alone.current = only && s.tracks.some((t) => t.id === only) ? only : null;
        setPlayingAlone(alone.current);
        const what: Extract<Playing, { kind: 'song' }> = { kind: 'song', loop: loop && loopLength(loop) > 0 ? loop : null, alone: alone.current };
        playing.current = what;
        const at = await startSong(engine, owner, { song: heard(s), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp }, from ?? positionNow.current, what.loop, resume, countIn ? countInBarsOf(s, set) : 0);
        if (gone()) return void (await halt());
        listenFrom(at);
        setPosition(at);
        if (what.loop) {
          setLooping(what.loop);
          setPass(1);
        }
        setMode('playing');
        showPlaying(what, null, at, true);
      } catch (e) {
        playing.current = null;
        sayFailed("Couldn't play the song.", e);
      }
    }),
    [begin, engine, halt, listenFrom, owner, setPosition],
  );

  // The latest place the playhead was moved to while an earlier move was still going (see `playSong`).
  const queuedSeek = useRef<number | null>(null);
  /**
   * `startSong_`, except that moving the playhead of the song playing straight through while an earlier
   * move is still going isn't dropped: the gate answers a second call with the one in flight, so a second
   * drag, step or tap landed on nothing and the playhead stuck at the first. The latest one is played once
   * the first finishes, if the song is still playing.
   */
  const playSong = useCallback(
    (from?: number, loop?: Section | null, as?: Song, only?: string | null, resume?: boolean, countIn?: boolean): Promise<void> => {
      // No track has a clip: the plain Play plays the latest take instead of an empty song (see `takeForEmptySong`).
      const current = latest.current.song;
      const bare = current && from === undefined && !as && !only && !(loop && loopLength(loop) > 0) ? takeForEmptySong(current) : null;
      if (bare) return api.current.playOne({ ...bare, label: bare.name }, from ?? 0);
      const moving = from !== undefined && !as && !resume && !countIn && !(loop && loopLength(loop) > 0) && latest.current.mode === 'playing';
      const busy = gate.starting();
      const op = startSong_(from, loop, as, only, resume, countIn);
      if (!moving || !busy) return op;
      queuedSeek.current = from;
      return op.then(() => {
        const at = queuedSeek.current;
        if (at !== from) return; // a later move is queued, and plays it
        queuedSeek.current = null;
        if (latest.current.mode === 'playing') return startSong_(at, loop, as, only, resume, countIn);
      });
    },
    [gate, startSong_],
  );

  /** Plays one recording on its own: a take (in the song's folder), or a scrap (at its own `path`). */
  const playOne = useCallback(
    (what: OneRecording, from: number) => begin(async (gone) => {
      const { storage: st, practice: pr } = latest.current;
      if (!engine) return setMessage(NO_ENGINE);
      try {
        // Only moving the playhead of this same recording while it plays: on from there without a stop, as `playSong` does.
        const now = playing.current;
        if (latest.current.mode === 'playing' && now?.kind === 'take' && now.takeId === what.id && playingOne.current?.id === what.id) {
          const at = await seekOne(engine, owner, { song: latest.current.song, storage: st }, what, from);
          if (gone()) return;
          if (at != null && playing.current === now) {
            listenFrom(at);
            setTakePosition(at);
            updateNowPlaying(owner, { at }, true);
            return;
          }
        }
        await halt();
        if (gone()) return;
        paused.current = null;
        const kind: Extract<Playing, { kind: 'take' }> = { kind: 'take', takeId: what.id, until: what.duration };
        playing.current = kind;
        playingOne.current = what;
        const at = await startOne(engine, owner, { song: latest.current.song, storage: st, practice: pr }, what, from);
        if (gone()) return void (await halt());
        listenFrom(at);
        setPlayingTakeId(what.id);
        setTakePosition(at);
        setMode('playing');
        showPlaying(kind, what, at, true);
      } catch (e) {
        playing.current = null;
        playingOne.current = null;
        sayFailed(`Couldn't play ${what.name}.`, e);
      }
    }),
    [begin, engine, halt, listenFrom, owner],
  );

  const playTake = useCallback((take: Take, from = 0) => playOne({ ...take, label: take.name }, from), [playOne]);

  const playScrap = useCallback(
    async (scrap: Scrap) => {
      const st = latest.current.storage;
      if (!scrap.audio || !st) return;
      await playOne({ id: scrap.id, name: 'the recording', duration: scrap.duration, file: scrap.audio, path: st.library.scrapPath(scrap.audio), label: 'A recording from Scraps', db: scrap.db }, 0);
    },
    [playOne],
  );

  const playClick = useCallback((tempo?: number) => begin(async (gone) => {
    const { song: s, settings: set } = latest.current;
    if (!engine || !s) return setMessage(NO_ENGINE);
    const bpm = tempo ?? s.bpm;
    if (!bpm) return setMessage('Add a tempo to play the click.');
    try {
      await halt();
      if (gone()) return;
      beginOther();
      await load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
      if (gone()) return;
      playing.current = { kind: 'click', until: PRACTICE_MINUTES * 60 };
      await engine.setClickVolume(set.clickVolume);
      await speedFor('click');
      await engine.play(0, practiceClicks(clickGridOf(s, bpm), PRACTICE_MINUTES), []);
      if (gone()) return void (await halt());
      setClicking(true);
      setMode('playing');
    } catch (e) {
      playing.current = null;
      sayFailed("Couldn't play the click.", e);
    }
  }), [begin, engine, halt, load, speedFor]);

  const recordTake = useCallback(() => begin(async (gone) => {
    if (!engine) return setMessage(NO_ENGINE);
    try {
      await halt();
      if (gone() || !(await ensureMicrophone()) || gone()) return;
      beginOther();
      const temp = await startingFresh(engine, owner, async () => {
        await load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
        if (gone()) return null;
        const set = latest.current.settings;
        const s = songNow();
        // The song's count-in and the metronome, as a layer gets them (none for a song with no tempo).
        const { startAt, clicks } = s ? takeClicks(s, set) : { startAt: 0, clicks: [] };
        target.current = { kind: 'take', from: positionNow.current, startAt };
        pendingMarks.current = [];
        await engine.setClickVolume(set.clickVolume);
        await speedFor('record');
        stillOwned(owner);
        return engine.record(startAt, clicks, shouldMonitor(set.monitor, engine.route().output), [], '');
      });
      if (temp === null) return;
      void noteRecording(latest.current.storage, temp, { kind: 'song', songId: latest.current.song?.id ?? '' });
      if (gone()) return void (await halt());
      void activateKeepAwakeAsync('recording');
      startLoud();
      setMode('recording');
    } catch (e) {
      target.current = null;
      sayFailed("Couldn't start recording.", e);
    }
  }), [begin, engine, ensureMicrophone, halt, load, speedFor]);

  /** A layer from the playhead, pass after pass over `loop`, or a beatbox (`beatbox`, with `loop`) for a Drums track's beat. */
  const recordOver = useCallback(
    (trackId: string | null, loop: Section | null, beatbox: { trackId: string; key: string } | null) => begin(async (gone) => {
      const { settings: set } = latest.current;
      if (!engine || !latest.current.song) return setMessage(NO_ENGINE);
      try {
        await halt();
        if (gone() || !(await ensureMicrophone()) || gone()) return;
        // Read after the stop: a layer it just saved plays under this one, and the playhead is back where that one started.
        const s = songNow();
        if (!s) return;
        beginOther();
        // Drums go on past the end of the song, so a layer that runs on still has a beat under it (src/core/drums.ts).
        const schedule = scheduleOf(loop ? s : drumsRunOn(s));
        await readLevels(s);
        const sound = soundOf(s);
        const loadSong = () => load(schedule, sound.mix, sound.songReverb, sound.wholeMix);
        if (beatbox && !(loop && loopLength(loop) > 0)) return;
        if (loop && loopLength(loop) > 0) {
          const { startAt, clicks } = loopClicks({ grid: clickGridOf(s), loop, countInBars: countInBarsOf(s, set), metronome: set.metronome });
          const started = await startingFresh(engine, owner, async () => {
            await loadSong();
            if (gone()) return null;
            target.current = beatbox ? { kind: 'beatbox', ...beatbox, section: loop } : { kind: 'loop', trackId, section: loop };
            if (beatbox) setBeatboxed(null);
            playing.current = { kind: 'song', loop };
            pendingMarks.current = [];
            await engine.setClickVolume(set.clickVolume);
            await speedFor('record');
            await engine.setSweepLoop(loop.start, loopLength(loop));
            const segments = await lateFor(mixWithPaths(s), wholeWithPaths(s), withFades(loopLayerSegments(schedule, trackId, loop), schedule), schedule);
            // A beatbox is one take from one input, whatever is armed for an interface.
            return startRecord(beatbox ? { ...set, armedInputs: {} } : set, startAt, clicks, shouldMonitor(set.monitor, engine.route().output), segments, trackId ?? '');
          });
          if (!started) return;
          begun(started, s.id);
          if (gone()) return void (await halt());
          void activateKeepAwakeAsync('recording');
          // A beatbox goes on no track: it's a take the Drums track's beat is made from.
          setRecordingTrack(beatbox ? null : (trackId ?? 'new'));
          setLooping(loop);
          setPass(0);
          startLoud();
          setMode('recording');
          return;
        }
        const from = positionNow.current;
        const { startAt, clicks } = clicksFor({
          grid: clickGridOf(s),
          from,
          // Clicks for up to ten minutes past the end; a take longer than that goes on without them.
          until: Math.max(songLength(s), from) + 600,
          countInBars: countInBarsOf(s, set),
          metronome: set.metronome,
        });
        const started = await startingFresh(engine, owner, async () => {
          await loadSong();
          if (gone()) return null;
          target.current = { kind: 'layer', trackId, from };
          playing.current = { kind: 'song', loop: null };
          pendingMarks.current = [];
          await engine.setClickVolume(set.clickVolume);
          await speedFor('record');
          const segments = await lateFor(mixWithPaths(s), wholeWithPaths(s), withFades(layerSegments(schedule, trackId, from), schedule), schedule);
          return startRecord(set, startAt, clicks, shouldMonitor(set.monitor, engine.route().output), segments, trackId ?? '');
        });
        if (!started) return;
        begun(started, s.id);
        if (gone()) return void (await halt());
        void activateKeepAwakeAsync('recording');
        setRecordingTrack(trackId ?? 'new');
        startLoud();
        setMode('recording');
      } catch (e) {
        target.current = null;
        playing.current = null;
        sayFailed("Couldn't start recording.", e);
      }
    }),
    [begin, engine, ensureMicrophone, halt, load, speedFor],
  );
  const recordLayer = useCallback((trackId: string | null, loop?: Section | null) => recordOver(trackId, loop ?? null, null), [recordOver]);
  const recordBeatbox = useCallback((trackId: string, key: string, loop: Section) => recordOver(null, loop, { trackId, key }), [recordOver]);

  const recordPunch = useCallback(
    (trackId: string, range: PunchRange) => begin(async (gone) => {
      const { settings: set } = latest.current;
      if (!engine || !latest.current.song) return setMessage(NO_ENGINE);
      try {
        await halt();
        if (gone() || !(await ensureMicrophone()) || gone()) return;
        const s = songNow();
        if (!s) return;
        beginOther();
        const schedule = scheduleOf(s);
        await readLevels(s);
        const sound = soundOf(s);
        // The run-up before the stretch is the count-in's bars, at least one; it plays on a bar past the end.
        const stopAt = range.end + punchTail(s);
        const { startAt, clicks } = punchRun(range, clickGridOf(s), countInBarsOf(s, set), set.metronome, stopAt + 1);
        const started = await startingFresh(engine, owner, async () => {
          await load(schedule, sound.mix, sound.songReverb, sound.wholeMix);
          if (gone()) return null;
          target.current = { kind: 'punch', trackId, range, stopAt };
          playing.current = { kind: 'song', loop: null };
          pendingMarks.current = [];
          await engine.setClickVolume(set.clickVolume);
          await speedFor('record');
          const segments = await lateFor(mixWithPaths(s), wholeWithPaths(s), withFades(punchSegments(schedule, trackId, range), schedule), schedule);
          return startRecord(set, startAt, clicks, shouldMonitor(set.monitor, engine.route().output), segments, trackId);
        });
        if (!started) return;
        begun(started, s.id);
        if (gone()) return void (await halt());
        void activateKeepAwakeAsync('recording');
        setRecordingTrack(trackId);
        startLoud();
        setMode('recording');
      } catch (e) {
        target.current = null;
        playing.current = null;
        sayFailed("Couldn't start recording.", e);
      }
    }),
    [begin, engine, ensureMicrophone, halt, load, speedFor],
  );

  const mark = useCallback(() => {
    if (!engine) return;
    const what = playing.current;
    if (latest.current.mode === 'recording') {
      pendingMarks.current = [...pendingMarks.current, markTime(engine.position(), latest.current.settings.markBackUp)];
      setMarksMade(pendingMarks.current.length);
      return;
    }
    if (latest.current.mode === 'playing' && what?.kind === 'take') {
      const now = new Date();
      const at = heardNow(engine.position());
      latest.current.change((s) => addMark(s, what.takeId, newMark(at, now), now), { now: true });
    }
  }, [engine]);

  // The playhead follows the engine while it runs; playback stops by itself at the end.
  useEffect(() => {
    if (!engine || mode === 'stopped') return;
    const id = setInterval(() => {
      const p = engine.position();
      const what = playing.current;
      const loop = what?.kind === 'song' ? what.loop : null;
      if (loop) {
        const at = loopTime(heardNow(p), loop);
        setPosition(at.time);
        setPass(at.pass);
        // The engine was handed `loopPasses` passes; stop once they've all played.
        if (what && playbackOver(what, p, 0)) {
          ended.current = true;
          void halt();
        }
        return;
      }
      // While a take records on its own this is the take's clock (the Takes tab shows it, and the lyrics
      // follow it); the stop puts the song's playhead back where it was.
      if (mode === 'recording' || what?.kind === 'song') setPosition(mode === 'recording' ? p : heardNow(p));
      const t = target.current;
      if (mode === 'recording' && t?.kind === 'punch' && p > t.stopAt) void halt();
      if (what?.kind === 'take') setTakePosition(heardNow(p));
      const { song: s } = latest.current;
      if (mode === 'playing' && what && (what.kind !== 'song' || s) && playbackOver(what, p, s ? songLength(s) : 0)) {
        ended.current = true;
        void halt();
      }
    }, 50);
    return () => clearInterval(id);
  }, [engine, mode, halt, setPosition]);

  // A speed or key change reaches the engine while the song or a take plays (never while recording).
  useEffect(() => {
    const what = playing.current;
    if (!engine || mode !== 'playing' || (what?.kind !== 'song' && what?.kind !== 'take')) return;
    const { rate, cents } = playbackSpeed(practice, what.kind);
    void engine.setSpeed(rate, cents);
    // The lock screen's clock runs at the new speed from here.
    updateNowPlaying(owner, { rate, at: placeOf(what, engine.position()) }, true);
  }, [engine, mode, owner, practice]);

  // Hear in mono reaches the engine while the song plays, and is let go once it stops, since the engine
  // is the whole app's and nothing else that plays sets it.
  useEffect(() => {
    if (!engine) return;
    // Not over a song still playing from a screen that was closed (src/state/carried.ts).
    if (mode === 'stopped' && ownsEngine(owner)) void engine.setMono(false).catch(() => {});
    else if (mode === 'playing' && playing.current?.kind === 'song') void engine.setMono(mono).catch(() => {});
  }, [engine, mode, mono, owner]);

  // Match loudness turned on or off while the song plays (the whole mix panel). The song list's own play always matches, so it is left alone.
  const matching = settings.matchLoudness;
  useEffect(() => {
    const s = latest.current.song;
    if (!engine || !s || mode !== 'playing' || playing.current?.kind !== 'song') return;
    void applyMaster(engine, { song: heard(s), storage: latest.current.storage, comparing: latest.current.comparing, sound: soundOf(heard(s)) }, matching);
    // Only when the setting changes: the song's own mix changing while playing is left to the next Play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, matching]);

  // A click volume change reaches the engine while it plays.
  useEffect(() => {
    if (!engine || mode === 'stopped') return;
    void engine.setClickVolume(settings.clickVolume);
  }, [engine, mode, settings.clickVolume]);

  // Mute, solo and volume changes reach the engine while it plays, and so do switching between the
  // mix and a reference and a keyboard opened or closed.
  const mixKey = song ? JSON.stringify([mixOf(song, levels), nativeSongReverb(song), nativeWholeMix(song, 'mix'), comparing, playingAlone, keysTrack, raw]) : '';
  useEffect(() => {
    if (!engine || !song || mode === 'stopped' || playing.current?.kind !== 'song') return;
    const sound = soundOf(heard(song));
    void engine.setMix(sound.mix, sound.songReverb, sound.wholeMix);
    // Only the mix matters here, not the rest of the song.
  }, [engine, mixKey, mode]);

  // A clip's own volume changed (Clip volume, under a track on the Tracks tab) reaches the engine while the song plays.
  const clipGainsKey = song ? JSON.stringify(scheduleOf(heard(song)).map((c) => [c.trackId, c.file, c.start, c.offset, c.gain ?? 1])) : '';
  useEffect(() => {
    const s = latest.current.song;
    if (!engine || !s || mode === 'stopped' || playing.current?.kind !== 'song') return;
    void setClipGains(engine, s, latest.current.storage, scheduleOf(heard(s))).catch(() => {});
    // Only the clips' volumes matter here, not the rest of the song.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, clipGainsKey, mode]);

  // New drums on a Drums track, new sound on a note track (the beats or notes were edited, and `useDrums` or `useNoteSound` has made them)
  // or a take tuned again (`useTune`, after a note was changed in the Notes editor) are swapped in while
  // the song plays (`swapMadeTakes`), or else reach the engine by loading again, so a song that is playing
  // goes on from where it is, or from the top of the loop it is going round. Hear raw is one of these when a
  // track plays a tuned or cleaned copy, which it turns off (`heardRaw`).
  const madeNow = song
    ? song.tracks.map((t) => (t.drums || t.notes ? (t.clips.map((c) => c.takeId).join('+') || '-') : t.tune?.on ? Object.values(t.tuned ?? {}).map((m) => m.file).join('+') : '')).join(',') +
      (raw && song.tracks.some((t) => t.tune?.on || cleanActive(t)) ? '|raw' : '')
    : '';
  const madeWas = useRef(madeNow);
  // The song as the last render had it: what the engine was playing when the drums changed.
  const songWas = useRef(song);
  // Whether Hear raw was on for it, so the song as it was loaded is heard as it was.
  const rawWas = useRef(raw);
  useEffect(() => {
    const was = madeWas.current;
    madeWas.current = madeNow;
    const what = playing.current;
    if (!engine || was === madeNow || mode !== 'playing' || what?.kind !== 'song') return;
    const { song: s, storage: st, settings: set, practice: pr, mono: mo, comparing: cmp } = latest.current;
    const before = songWas.current;
    // Swapped in at the next step with no gap; when the engine can't, it plays on from here instead.
    void (async () => {
      if (s && before && (await swapMadeTakes(engine, { song: heard(s), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp }, heardWith(before, rawWas.current), what.loop))) return;
      if (playing.current === what && latest.current.mode === 'playing') await api.current.playSong(placeOf(what, engine.position()), what.loop, undefined, alone.current);
    })();
    // Only the drums and tuned takes matter here, not the rest of the song.
  }, [engine, madeNow, mode]);
  useEffect(() => {
    songWas.current = song;
    rawWas.current = raw;
  });

  useEffect(() => {
    if (!engine) return;
    const a = engine.addListener('onLevel', (e) => {
      setLevel(e.level);
      const heard = heardLevel(loudWatch.current, e.level, Date.now() / 1000);
      loudWatch.current = heard.watch;
      setLoudState(heard.warn);
    });
    const b = engine.addListener('onStopped', (e) => {
      // Every screen holding the engine hears this. Only the one that started what stopped collects
      // it: Scraps can be recording over a song screen that's stopped, and that screen's stop() would
      // take the scrap's recording and, with nowhere to put it, drop it.
      if (latest.current.mode === 'stopped') return;
      // Read before stopping: it says whether there was a recording to save.
      const recording = latest.current.mode === 'recording';
      // The song or a take moved to a speaker that was picked or plugged in goes on there, from where
      // the engine stopped (as the lock screen's pause and play would, with the loop kept).
      const what = playing.current;
      if (engine && what && carriesOn(latest.current.mode, what) && playsOnAfter(e)) {
        const at = placeOf(what, heardNow(engine.position()));
        if (what.kind === 'take' && playingOne.current) void api.current.playOne(playingOne.current, at);
        else if (what.kind === 'song') void api.current.playSong(at, what.loop);
        return;
      }
      // Said before stopping, so that a recording that then fails to save says so instead.
      setMessage(stoppedMessage(e.reason, recording));
      // The song or a take is held paused, to go on from the lock screen once the call is over.
      if (carriesOn(latest.current.mode, playing.current)) void controls.current.pause();
      else void halt();
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, [engine, halt]);

  // ==== The lock screen, and leaving the song ====

  // What the lock screen's buttons do while this screen plays, or holds what it paused.
  const controls = useRef<PlaybackControls>(null!);
  const api = useRef({ playSong, playOne, stop });
  api.current = { playSong, playOne, stop };
  controls.current ??= {
    at: () => {
      const what = playing.current;
      if (latest.current.mode === 'playing' && what && engine) return placeOf(what, engine.position());
      return paused.current?.at ?? 0;
    },
    pause: async () => {
      const what = playing.current;
      if (!engine || latest.current.mode !== 'playing' || !what || what.kind === 'click') return;
      const one = playingOne.current;
      const at = placeOf(what, heardNow(engine.position()));
      pausing.current = true;
      try {
        await api.current.stop();
      } finally {
        pausing.current = false;
      }
      paused.current = { what, one, at };
      showPlaying(what, one, at, false);
    },
    play: async () => {
      const p = paused.current;
      if (!p || latest.current.mode !== 'stopped') return;
      if (p.what.kind === 'take' && p.one) await api.current.playOne(p.one, p.at);
      else if (p.what.kind === 'song') await api.current.playSong(p.at, p.what.loop, undefined, p.what.alone);
    },
    seek: async (to: number) => {
      const what = playing.current;
      if (latest.current.mode === 'playing' && what?.kind === 'song') return api.current.playSong(to, null, undefined, what.alone);
      if (latest.current.mode === 'playing' && what?.kind === 'take' && playingOne.current) return api.current.playOne(playingOne.current, to);
      const p = paused.current;
      if (!p || latest.current.mode !== 'stopped') return;
      paused.current = { ...p, at: to };
      if (p.what.kind === 'song') setPosition(to);
      showPlaying(p.what, p.one, to, false);
    },
    stop: async () => {
      paused.current = null;
      clearNowPlaying(owner);
      if (latest.current.mode !== 'stopped') await api.current.stop();
    },
  };

  // Another screen started something (src/state/engineOwner.ts): this one stops showing what it had.
  useEffect(
    () =>
      onEngineTaken(owner, () => {
        paused.current = null;
        clearNowPlaying(owner);
        // A recording is stopped here and now: the other screen's next step is to stop the engine itself,
        // and it would be handed the recording, to keep in Scraps with nothing said here.
        if (target.current && !gate.starting()) {
          setMessage(stoppedMessage('taken', true));
          void halt(true);
        } else void api.current.stop();
      }),
    [gate, halt, owner],
  );

  const stream = useStreamReference(song?.streamReference, {
    recording: mode === 'recording',
    where: () => {
      const what = playing.current;
      if (engine && latest.current.mode === 'playing' && what?.kind === 'song') {
        const p = engine.position();
        return { at: Math.max(0, what.loop ? loopTime(p, what.loop).time : p), loop: what.loop };
      }
      return { at: positionNow.current, loop: null };
    },
    stop,
    play: (from, loop) => playSong(from, loop, undefined, null, !!loop),
    showAt: setPosition,
    fail: setMessage,
  });
  // Anything the engine starts, from here or the lock screen, takes over from the reference.
  const pauseStream = stream.pause;
  useEffect(() => {
    if (mode !== 'stopped') pauseStream();
  }, [mode, pauseStream]);
  /** The reference is paused before anything else starts, so the two never play together and a microphone never hears it. */
  const first = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A): R => {
    pauseStream();
    return fn(...args);
  };

  // Opening a song still playing from when its screen was closed takes it back, playing or paused.
  const songId = song?.id;
  useEffect(() => {
    if (!engine || !songId) return;
    const h = takeBack((key) => isSongsPlayback(songId, key));
    if (!h) return;
    // The song list's latest take is a take of this song under another name: found by its file, so the screen shows it playing.
    const file = latestTakeFile(songId, h.source.key);
    if (file && h.what.kind === 'take') {
      const take = latest.current.song?.takes.find((t) => t.file === file);
      if (!take) {
        // Deleted since: nothing here to show it by, so it stops rather than playing on unseen.
        void engine.stop().catch(() => null);
        return;
      }
      h.what = { ...h.what, takeId: take.id };
      h.one = { ...take, label: take.name, path: h.one?.path };
    }
    takeEngine(owner);
    setPractice(h.practice);
    setMono(h.mono);
    setComparing(h.comparing);
    latest.current = { ...latest.current, practice: h.practice, mono: h.mono, comparing: h.comparing };
    if (!h.playing) {
      paused.current = { what: h.what, one: h.one, at: h.at };
      if (h.what.kind === 'song') setPosition(h.at);
      showPlaying(h.what, h.one, h.at, false);
      return;
    }
    playing.current = h.what;
    playingOne.current = h.one;
    listenFrom(h.what.kind === 'song' && h.what.loop ? h.what.loop.start : 0);
    if (h.what.kind === 'take') {
      setPlayingTakeId(h.what.takeId);
      setTakePosition(h.at);
    } else {
      setPosition(h.at);
      // Still with only the track it was playing alone, as the engine's mix already has it.
      alone.current = h.what.alone ?? null;
      setPlayingAlone(alone.current);
      if (h.what.loop) {
        setLooping(h.what.loop);
        setPass(Math.max(1, loopTime(engine.position(), h.what.loop).pass));
      }
    }
    setMode('playing');
    showPlaying(h.what, h.one, h.at, true);
    // Once per song opened; the rest of what it reads is the handoff's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, songId]);

  // Leaving the song: the song or a take playing (or paused from the lock screen) goes on without this
  // screen (src/state/carried.ts); anything else stops, and a recording in progress is saved.
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(
    () => () => {
      const { song: s, storage: st, settings: set, practice: pr, mono: mo, comparing: cmp, mode: m, raw: rw } = latest.current;
      const what = playing.current;
      const held = paused.current;
      if (!ownsEngine(owner)) return clearNowPlaying(owner);
      if (s && what && what.kind !== 'click' && carriesOn(m, what)) {
        const at = placeOf(what, SongAudio?.position() ?? 0);
        clearNowPlaying(owner);
        carryOn({ source: songSource(s), song: heardRaw(s, rw), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp, what, one: playingOne.current, playing: true, at });
        return;
      }
      if (s && held && m === 'stopped') {
        clearNowPlaying(owner);
        carryOn({ source: songSource(s), song: heardRaw(s, rw), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp, what: held.what, one: held.one, playing: false, at: held.at });
        return;
      }
      void stopRef.current().then(() => letGoOfEngine(owner));
    },
    [owner],
  );

  return {
    mode,
    busy: mode !== 'stopped' || saving,
    position,
    setPosition: (t: number) => {
      // A tap whose position couldn't be read (NaN) leaves the playhead where it was.
      if (mode === 'stopped' && Number.isFinite(t)) setPosition(Math.max(0, t));
    },
    level,
    tooLoud: loud,
    inputMeters: inputs.meters,
    playingTakeId,
    takePosition,
    practice,
    setPractice,
    mono,
    setMono,
    raw,
    setRaw,
    comparing,
    setComparing,
    loudnessMatch,
    stream,
    mark,
    scrubTo: scrub.feed,
    scrubEnd: scrub.end,
    marksMade,
    recordingTrack,
    clicking,
    looping,
    pass,
    playingAlone,
    countingIn:
      mode === 'recording' &&
      (looping ? pass === 0 : target.current?.kind === 'layer' ? position < target.current.from - 1e-3 : position < 0),
    message,
    clearMessage: () => setMessage(null),
    available: !!engine,
    playSong: first(playSong),
    songClock: () => {
      const what = playing.current;
      if (!engine || latest.current.mode !== 'playing' || what?.kind !== 'song') return null;
      return { at: engine.position(), loop: what.loop };
    },
    playheadNow: () => {
      const what = playing.current;
      if (!engine || latest.current.mode !== 'playing' || what?.kind !== 'song') return null;
      const p = heardNow(engine.position());
      return what.loop ? loopTime(p, what.loop).time : p;
    },
    playTake: first(playTake),
    playScrap: first(playScrap),
    playClick: first(playClick),
    recordTake: first(recordTake),
    recordLayer: first(recordLayer),
    recordBeatbox: first(recordBeatbox),
    beatboxed,
    clearBeatboxed: () => setBeatboxed(null),
    recordPunch: first(recordPunch),
    stop: first(stop),
    leave: async () => {
      if (carriesOn(latest.current.mode, playing.current) || (latest.current.mode === 'stopped' && paused.current)) return;
      await stop();
    },
  };
}
