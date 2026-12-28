import { useStreamReference, type StreamTransport } from './useStreamReference';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio, type FinishedRecording, type NativeClick, type NativeMix, type NativeSegment } from '../../modules/song-audio';
import { recordingBoost } from './boost';
import { storedTakeDb } from '../core/boost';
import { failureText, IN_SETTINGS_APP, stoppedMessage } from '../core/failure';
import { playsOnAfter } from './output';
import { newId } from '../core/id';
import { heardLevel, startLoudWatch } from '../core/levels';
import { addMark, markTime, marksInFile, marksInPasses, newMark } from '../core/marks';
import { chosenPass, loopAfterMove, loopLength, loopTime, passClip, passName, sameLoop, splitPasses, type Loop } from '../core/loop';
import { landed, newTracksFor, type Landing } from '../core/landing';
import { addTake, nextTakeName } from '../core/song';
import type { PlayedUnder } from '../core/speakerTakes';
import { carriesOn, isSongsPlayback, latestTakeFile, placeOf, playbackOver, restartAt, type Playing } from '../core/nowPlaying';
import { takeForEmptySong } from '../core/takeGroups';
import { countInBarsOf, takeCountInCut } from '../core/countIn';
import { listensTo } from '../core/listening';
import { heardPosition, outputLag } from '../core/heard';
import { clickGridOf } from '../core/grid';
import { heardRaw } from '../core/hearRaw';
import { heardAlone, heardWithKeys, recordingTracks } from '../core/volume';
import { mixOf, placeRecording, playbackEnd, songLength, practiceClicks, recordingDelay, scheduleOf, shouldMonitor } from '../core/timeline';
import { gridOf, nextBeatboxName, type BeatboxRecording } from '../core/beatbox';
import { punchDb, punchTail, punchedClip, type PunchRange } from '../core/punch';
import { runClicks, runLoop, type Run, songRun } from '../core/run';
import { boostable, eachInput, inputTakeName, type InputTarget } from '../core/recordingInput';
import { AS_RECORDED, playbackSpeed, type Practice } from '../core/speed';
import { newScrap, type Scrap } from '../core/scraps';
import { NO_SONG_REVERB, nativeSongReverb, type NativeSongReverb } from '../core/songReverb';
import { NO_WHOLE_MIX, nativeWholeMix, type NativeWholeMix } from '../core/wholeMix';
import type { Comparing } from '../core/reference';
import { useLoudnessMatch, type LoudnessMatch } from './loudnessMatch';
import type { Section, Settings, Song, Take, Track } from '../core/types';
import { engineRun, engineRuns } from './engineLoad';
import { useDuckLevels } from './levels';
import { carryOn, takeBack } from './carried';
import { useScrubSound } from './useScrubSound';
import { EngineTakenError, letGoOfEngine, onEngineTaken, ownsEngine, stillOwned, takeEngine } from './engineOwner';
import { clearNowPlaying, nowPlayingOf, showNowPlaying, songSource, updateNowPlaying, type PlaybackControls } from './nowPlaying';
import { applyMaster } from './matchLoudness';
import { keepInScraps, loadClips, seekOne, setClipGains, setSpeedFor, startingFresh, startOne, startSong, type OneRecording } from './playback';
import { newTrackStart } from './newTrackStart';
import { changeRun, loopOf, noteRun, planRun, queueRun, seekSong, wireNewTracks } from './runs';
import { soundOf as engineSound, type PlaybackSetup } from './songSound';
import { useLiveEdits } from './useLiveEdits';
import type { Storage } from './storage';
import { noteRecording } from './recoveryNote';
import { inputsToRecord, startedInputs, type StartedRecording } from './recordInputs';
import { keptUnder, takeSongOut, type RecordedTake } from './songRemoval';
import { useInputMeters } from './useInputMeters';
import { useListening, type Listening } from './useListening';
import { useKeysTrack } from './usePlayKeys';
import { useStartGate } from './useStartGate';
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

/** Play, or what `countIn` says is being recorded along: the keys go on past the song's end, drum hits stop at it. */
export type CountIn = boolean | 'hits';

/** One pass of tapping a beat in: hits before `from` (the count-in) aren't kept, and `group` makes it one Undo. */
export interface DrumTake {
  trackId: string;
  from: number;
  group: number;
}

/** What a Play or a Record was tapped for: a take or a scrap by its id, the song, the click alone, or a recording. */
type Starting = { kind: 'take'; id: string } | { kind: 'song' | 'click' | 'recording' };

/**
 * What is being recorded: a take on its own, a layer on a track (null makes a new track), pass after
 * pass over a looping section (src/core/loop.ts), each pass its own take, or a punch-in replacing one
 * stretch of a track (src/core/punch.ts), or a beatbox over a looping part, kept as one take for a
 * Drums track's beat to be made from (src/core/beatbox.ts). A take on its own keeps where the song's
 * playhead was (`from`), since the clock that runs while it records is the take's, not the song's, and
 * where the engine started (`startAt`, before 0 by its count-in, which is cut off the take). `start` is the new
 * track a recording with no `trackId` is making (`newTrackStart`).
 */
type Target =
  | { kind: 'take'; from: number; startAt: number }
  | { kind: 'layer'; trackId: string | null; from: number; start?: Track }
  | { kind: 'loop'; trackId: string | null; section: Section; start?: Track }
  | { kind: 'beatbox'; trackId: string; key: string; section: Section }
  | { kind: 'punch'; trackId: string; range: PunchRange; stopAt: number };

/** `s` as it's heard while `t` is recorded (`recordingTracks`), or as it is when that goes on no track. */
function heardRecording(s: Song, t: Target | null): Song {
  if (t?.kind !== 'layer' && t?.kind !== 'loop' && t?.kind !== 'punch') return s;
  return { ...s, tracks: recordingTracks(s.tracks, t.trackId, 'start' in t ? (t.start ?? null) : null) };
}

/** Where in its run what a recording headed for `t` keeps begins, after any count-in: a take on its own starts on the first beat. */
function keptFrom(t: Target): number {
  return t.kind === 'take' ? 0 : t.kind === 'layer' ? t.from : t.kind === 'punch' ? t.range.start : t.section.start;
}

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
/** The track an interface's second input and on goes on, by its name; null for the track recorded on. */
const trackNameOf = (input?: NamedInput) => (input?.target.track.kind === 'named' ? input.target.track.name : null);

/** How long Play click goes on for before stopping by itself. */
const PRACTICE_MINUTES = 10;

/** Kept here for the screens that already import it from the transport. */
export { keepInScraps };

export const NO_ENGINE = 'Recording and playback work in the iPhone and Mac app, not in this preview.';
/** What any screen that needs the microphone says when it's been refused. */
export const NO_MICROPHONE = `Tinpan can't use the microphone. ${IN_SETTINGS_APP}`;

export interface Transport {
  mode: Mode;
  /**
   * Whether the transport is running or a recording that just stopped is still being saved. Leaving the
   * song waits for this, not for `mode`: a take is a file before it's in the song, and a song left in
   * between looks untouched.
   */
  busy: boolean;
  /** Whether a recording that just stopped is still being saved. */
  saving: boolean;
  /**
   * What was tapped and hasn't started yet, null when nothing is waiting: a file can be coming from iCloud, a whole song
   * measured to match loudness, or iOS asking about the microphone, and until it starts `mode` still says stopped.
   */
  starting: 'song' | 'click' | 'recording' | null;
  /** The take (or scrap) that was tapped and isn't heard yet. */
  startingTakeId: string | null;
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
  /** What was just played without Record pressed, to keep or put away (src/state/useListening.ts). */
  listening: Listening;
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
  playSong(from?: number, loop?: Section | null, as?: Song, alone?: string | null, resume?: boolean, countIn?: CountIn): Promise<void>;
  /** The take being tapped in on a Drums track's pads, while the song plays; null when there's none. */
  drumTake: DrumTake | null;
  /** Records what's tapped on a Drums track's pads, from the playhead after the count-in, or from here when the song plays. */
  recordHits(trackId: string, loop: Section | null): void;
  /** The Drums track whose pads were last asked for, by its record button. */
  padsFor: { trackId: string } | null;
  showPads(trackId: string | null): void;
  /**
   * The song's clock now, read from the engine at once, while the song plays (src/core/keysRecording.ts
   * `SongClock`); null when it isn't playing.
   */
  songClock(): SongClock | null;
  /**
   * Whether the song playing goes on past its end until it's stopped (the keyboard recording along), or stops
   * there again, at once when the playhead is already past it.
   */
  runOn(open: boolean): void;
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
  const [drumTake, setDrumTake] = useState<DrumTake | null>(null);
  const [padsFor, setPadsFor] = useState<{ trackId: string } | null>(null);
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
  // The version of the song `playSong` was given to play in place of the one on screen, until the next stop.
  const version = useRef<Song | null>(null);
  // The track an open keyboard plays (src/ui/song/PlayKeys.tsx), heard muted or not so its keys always sound.
  const keysTrack = useKeysTrack();
  const keysOpen = useRef(keysTrack);
  keysOpen.current = keysTrack;
  /** The song as it's heard: with only `alone`'s track when one plays on its own, with an open keyboard's track, with the track being recorded (`t`), and without its processing while Hear raw is on. */
  const heard = (s: Song, t = target.current): Song => heardRaw(heardRecording(heardAlone(heardWithKeys(s, keysOpen.current), alone.current), t), latest.current.raw);
  /** `s` as it plays, with everything besides the song that says how. */
  const setupOf = (s: Song, t = target.current): PlaybackSetup => {
    const { storage: st, settings: set, practice: pr, mono: mo, comparing: cmp } = latest.current;
    return { song: heard(s, t), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp };
  };
  /** What the engine plays or records over now, as it is this moment, or null when that isn't the song. */
  const setupNow = (): PlaybackSetup | null => {
    const s = version.current ?? latest.current.song;
    return s && (playing.current?.kind === 'song' || target.current?.kind === 'take') ? setupOf(s) : null;
  };
  const playing = useRef<Playing | null>(null);
  /** The recording `playing` is, while a take or a scrap plays on its own. */
  const playingOne = useRef<OneRecording | null>(null);
  /** This screen, as src/state/engineOwner.ts and the lock screen know it. */
  const owner = useRef({}).current;
  /** What was paused from the lock screen, to go on from there. */
  const paused = useRef<{ what: Extract<Playing, { kind: 'song' | 'take' }>; one: OneRecording | null; at: number; /** Played to its end, rather than paused partway. */ ended: boolean } | null>(null);
  /** Set while the lock screen's Pause stops the engine, so stopping leaves the lock screen showing it. */
  const pausing = useRef(false);
  /** Set when playback reached its end by itself, so `halt` holds it paused at the start instead of clearing the lock screen. */
  const ended = useRef(false);
  /** The stop in flight, if one is: everything that stops waits for the same one. */
  const stopOp = useRef<Promise<void> | null>(null);
  /** One Play or Record starting at a time, which Stop calls off (src/core/starting.ts). */
  const { gate, begin, starting } = useStartGate<Starting>();
  // Hearing the song under a finger dragged along the ruler while it plays; nothing unless Scrub to hear is on.
  const scrub = useScrubSound(engine, owner, () => (latest.current.settings.scrubToHear ? setupNow() : null));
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

  /** What plays under the recording being made is kept, to take it out of it after (src/state/songRemoval.ts); null when it isn't. */
  const bleed = useRef<PlayedUnder | null>(null);

  /** Starts recording on the engine: the inputs armed for the interface in use, one file each, or the one input the phone gives. */
  const startRecord = async (set: Settings, startAt: number, clicks: NativeClick[], monitor: boolean, segments: NativeSegment[], monitorTrack: string): Promise<StartedRecording> => {
    if (!engine) throw new Error(NO_ENGINE);
    const asked = await inputsToRecord(engine, set);
    stillOwned(owner);
    // An interface's inputs hear instruments, not the room.
    if (asked.length === 0) return { path: await engine.record(startAt, clicks, monitor, segments, monitorTrack, bleed.current !== null), labels: [], notice: null };
    return startedInputs(asked, await engine.recordInputs(startAt, clicks, monitor, segments, monitorTrack, asked, false));
  };

  /** A recording just started: a note of where it is headed beside its file, the meter of each input, and what to say about inputs the interface didn't send. */
  const begun = (r: StartedRecording, songId: string) => {
    void noteRecording(latest.current.storage, r.path, { kind: 'song', songId });
    inputs.begin(r.labels);
    if (r.notice) setMessage(r.notice);
  };

  /** Says why a start failed, unless something else took the engine while it waited, which isn't a failure. */
  const sayFailed = (what: string, e: unknown) => {
    if (!(e instanceof EngineTakenError)) setMessage(failureText(what, e));
  };

  /** Shows what is playing (or paused) on the lock screen, with this screen answering its buttons. */
  const showPlaying = (what: Extract<Playing, { kind: 'song' | 'take' }>, one: OneRecording | null, at: number, on: boolean) => {
    const s = latest.current.song;
    if (!s) return;
    const length = what.kind === 'song' ? playbackEnd(s) : what.until;
    const speed = playbackSpeed(latest.current.practice, what.kind).rate;
    showNowPlaying(owner, controls.current, nowPlayingOf({ source: songSource(s), what, label: one?.label, at, length, speed, playing: on, bar: false }));
  };

  /**
   * Turns a loop recording into one take per pass (`splitPasses`), each cut out of the recording by
   * the engine, and puts the chosen pass on the track. If cutting fails the whole recording becomes
   * one take instead, so nothing the microphone heard is lost.
   */
  const finishLoop = useCallback(async (result: FinishedRecording, t: Extract<Target, { kind: 'loop' }>, marked: number[], made: RecordedTake[], input?: NamedInput): Promise<Landing | null> => {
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
      return null;
    }
    if (pieces.length > 1) void st.files.remove(result.path).catch(() => {});
    made.push(...takes.map((x) => ({ take: x.take, from: pieces.length > 1 ? x.piece.from : 0 })));
    const chosen = chosenPass(pieces);
    const onTrack = takes.find((x) => x.piece === chosen);
    const marks = marksInPasses(marksInFile(marked, result.firstSampleAt - result.inputLatency, result.duration), pieces);
    apply(
      (cur) => {
        let next = takes.reduce((acc, x) => addTake(acc, x.take, now), cur);
        for (const m of marks) if (takes[m.piece]) next = addMark(next, takes[m.piece].take.id, newMark(m.at, now), now);
        return next;
      },
      { now: true, history: false },
    );
    if (!onTrack?.piece.clip) return null;
    // Over what's on the track already: the chosen pass plays, and the rest are kept to comp from. Its
    // edges fade, or crossfade where the track plays on across them (`passClip`, `landRecording`).
    const clip = { takeId: onTrack.take.id, ...passClip(onTrack.piece.clip) };
    return { trackId: t.trackId, input: trackNameOf(input), playing: clip, whole: clip };
  }, [engine]);

  /** Moves a finished recording into the song as a take, added to `made`, and says where on the timeline it goes: null for a take on its own, or one with nothing to play. */
  const finish = useCallback(async (result: FinishedRecording, t: Target, marked: number[], made: RecordedTake[], input?: NamedInput): Promise<Landing | null> => {
    const { storage: st, settings: set, change: apply } = latest.current;
    const s = songNow();
    if (!s || !st) throw new Error('The song is closed.');
    const now = new Date();
    if (t.kind === 'loop') return finishLoop(result, t, marked, made, input);
    if (t.kind === 'beatbox') {
      // The whole recording is one take: what's heard in it is worked out from where the loop's first pass starts in it.
      const take = await st.library.importRecording(s.id, result.path, result.duration, nextBeatboxName(s), now);
      apply((cur) => addTake(cur, take, now), { now: true, history: false });
      const performedAt = result.firstSampleAt - recordingDelay(result, set);
      const bars = Math.max(1, Math.round(loopLength(t.section) / gridOf(s).bar));
      setBeatboxed({ takeId: take.id, trackId: t.trackId, key: t.key, origin: t.section.start - performedAt, duration: result.duration, bars });
      return null;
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
    made.push({ take, from: countIn });
    if (t.kind === 'take') {
      apply((cur) => addTake(cur, take, now), { now: true, history: false });
      return null;
    }
    if (t.kind === 'punch') {
      const placed = placeRecording({ firstSampleAt: result.firstSampleAt, duration: result.duration, from: t.range.start, delay: recordingDelay(result, set) });
      const cut = placed ? punchedClip(placed, t.range) : null;
      // As loud as the take it punches into, so the new line doesn't jump in level against the rest (`punchDb`).
      apply((cur) => addTake(cur, boostable(result) ? withDb(take, punchDb(cur, t.trackId, t.range, own)) : take, now), { now: true, history: false });
      // The stretch plays; what it replaced and the whole recording, run-up included, are kept to comp from.
      return cut && placed ? { trackId: t.trackId, input: trackNameOf(input), playing: { takeId: take.id, ...cut }, whole: { takeId: take.id, ...placed } } : null;
    }
    const placed = placeRecording({
      firstSampleAt: result.firstSampleAt,
      duration: result.duration,
      from: t.from,
      delay: recordingDelay(result, set),
    });
    apply((cur) => addTake(cur, take, now), { now: true, history: false });
    // Stopped during the count-in: the take is kept, but there's no clip, so no new track for one.
    if (!placed) return null;
    // Recorded over audio on the track: the new one plays there, and what it covered is kept to comp from.
    const clip = { takeId: take.id, ...placed };
    return { trackId: t.trackId, input: trackNameOf(input), playing: clip, whole: clip };
  }, [finishLoop]);

  /**
   * Puts a finished recording where it belongs. One the song can't take (the song was deleted on the
   * other device, the file wouldn't move) or that this screen didn't start goes to Scraps instead, so
   * nothing that went through the microphone is dropped. Throws only when Scraps can't take it either.
   */
  const settleOne = useCallback(
    async (result: FinishedRecording, t: Target, marked: number[], made: RecordedTake[], input?: NamedInput): Promise<Landing | null> => {
      const st = latest.current.storage;
      try {
        return await finish(result, t, marked, made, input);
      } catch (e) {
        if (!st) throw e;
        try {
          await keepInScraps(st, result);
        } catch {
          throw e;
        }
        setMessage(failureText("Couldn't add the recording to the song, so it's in Scraps.", e));
        return null;
      }
    },
    [finish],
  );

  /**
   * `settleOne` for a whole recording. Several inputs of an interface are one file each on the same
   * clock (src/core/recordingInput.ts `eachInput`), settled in turn: the first onto the track recorded
   * on, the others each onto the track named for its input, made if the song has none. A file that can't
   * be added goes to Scraps without holding up the rest.
   *
   * The takes are added first, outside undo; what goes on the timeline is one step after them, so Undo takes
   * the recording off the track, puts back what it covered, and leaves it in Takes (`landed`). One made over the speaker
   * then has the song taken out of it, which nothing here waits for.
   */
  const settle = useCallback(
    async (whole: FinishedRecording, t: Target | null, marked: number[], under: PlayedUnder): Promise<{ takes: RecordedTake[]; landed: boolean }> => {
      const st = latest.current.storage;
      const { played } = whole;
      if (!t) {
        if (st && played) void st.files.remove(played.path).catch(() => {});
        if (st) await keepInScraps(st, whole);
        return { takes: [], landed: false };
      }
      const song = songNow();
      const base = song ? nextTakeName(song) : '';
      const landings: Landing[] = [];
      const takes: RecordedTake[] = [];
      try {
        for (const { result, target } of eachInput(whole)) {
          const landing = await settleOne(result, t, marked, takes, target.label ? { target, base } : undefined);
          if (landing) landings.push(landing);
        }
      } finally {
        const now = new Date();
        const starts = t.kind === 'layer' || t.kind === 'loop' ? (t.start ? [t.start] : []) : [];
        // An interface's inputs can each make a track: every one gets the sound, with plugin settings of its own.
        const made = song && starts.length > 0 ? newTracksFor(song, landings) : 0;
        while (song && starts.length < made) starts.push((await newTrackStart(latest.current.settings.newTrackSound, song, st)).track);
        if (landings.length > 0) latest.current.change((cur) => landed(cur, landings, starts, () => newId(now), now), { now: true });
        if (song && st && played) {
          void takeSongOut({ song, recording: whole, played, takes, under, onTrack: landings.length > 0, keepLevel: t.kind === 'punch', storage: st, change: latest.current.change });
        }
      }
      return { takes, landed: landings.length > 0 };
    },
    [settleOne],
  );

  // Hearing what's played along while the song plays, to keep it after (Settings, Listen while the song plays).
  const listening = useListening({
    engine,
    latest,
    on: listensTo({
      on: settings.listen,
      asItIs: mode === 'playing' && playing.current?.kind === 'song' && !version.current && playingAlone === null && comparing === null,
      speed: playbackSpeed(practice, 'song'),
    }),
    playing: () => ({ from: lag.current.from, loop: playing.current?.kind === 'song' ? playing.current.loop : null }),
    save: async (recording, { trackId, from, loop }, under) => {
      const s = songNow();
      if (!s) throw new Error('The song is closed.');
      setSaving(true);
      try {
        const onto = s.tracks.find((t) => t.id === trackId) ?? null;
        const { target: t, problem } = await withStart(loop ? { kind: 'loop', trackId: onto?.id ?? null, section: loop } : { kind: 'layer', trackId: onto?.id ?? null, from }, s, latest.current.settings);
        if (problem) setMessage(problem);
        const { takes, landed: placed } = await settle(recording, t, [], under ?? 'song');
        return { names: takes.map((x) => x.take.name), track: placed ? (onto?.name ?? null) : undefined };
      } finally {
        setSaving(false);
      }
    },
    say: setMessage,
    noMicrophone: NO_MICROPHONE,
  });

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
        version.current = null;
        setPlayingAlone(null);
        // The lock screen's Pause stops through here, and goes on showing what it paused; so does a
        // start from there, which stops first with nothing running. So does the end of the song or a
        // take, held paused at the start for Play to start it again.
        if (ran && atEnd && !t && what && what.kind !== 'click') {
          const at = restartAt(what);
          paused.current = { what, one, at, ended: true };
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
        setDrumTake(null);
        setClicking(false);
        setPass(0);
        deactivateKeepAwake('recording');
        if (t?.kind === 'layer' || t?.kind === 'take') setPosition(t.from);
        else if (t?.kind === 'punch') setPosition(t.range.start);
        else if (t?.kind === 'loop' || t?.kind === 'beatbox') setPosition(t.section.start);
        else if (what?.kind === 'song') setPosition(Math.max(0, what.loop ? loopTime(p, what.loop).time : p));
        if (result) await settle(result, t, marked, bleed.current ?? 'song');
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

  /**
   * While the song plays: puts the playhead at `from`, going round `loop` or straight on, without stopping
   * (`seekSong`). With `resume` (Loop switched) it goes round, or on, from where it is, and only jumps when that's
   * outside the loop. False when it can't, for the caller to play again from there.
   */
  const movePlaying = async (from: number, loop: Section | null, resume: boolean, gone: () => boolean): Promise<boolean> => {
    const now = playing.current;
    const s = songNow();
    if (!engine || !s || latest.current.mode !== 'playing' || now?.kind !== 'song' || version.current) return false;
    let to = resume || !loop ? from : loop.start;
    let at: number | null = null;
    if (resume && !sameLoop(loop, now.loop)) {
      const made = await changeRun(engine, owner, setupNow, () => songRun(from, loopOf(loop), 0, !!now.open));
      if (made === 'done') at = engine.position();
      else if (typeof made === 'object') to = made.jump;
    }
    const carriedOn = at !== null;
    if (at === null) at = await seekSong(engine, owner, setupOf(s), to, loop, now.open);
    if (gone()) return true;
    if (at === null || playing.current !== now) return false;
    const what = { ...now, loop };
    playing.current = what;
    // Carrying on, what's heard goes on trailing the engine from before; a jump starts from there.
    if (carriedOn) lag.current = { ...lag.current, from: 0 };
    else {
      listenFrom(at);
      setPosition(at);
    }
    setLooping(loop);
    setPass(loop ? 1 : 0);
    listening.again();
    showPlaying(what, null, carriedOn ? heardNow(at) : at, true);
    return true;
  };

  const startSong_ = useCallback(
    (from?: number, loop?: Section | null, as?: Song, only?: string | null, resume?: boolean, countIn?: CountIn) => begin({ kind: 'song' }, async (gone) => {
      if (!engine || !latest.current.song) return setMessage(NO_ENGINE);
      const wanted = loop && loopLength(loop) > 0 ? loop : null;
      try {
        // Only moving the playhead of the song playing, or switching what it goes round: it goes on without a
        // stop (`movePlaying`), so it isn't heard to stop and nothing here goes to stopped and back.
        if (from !== undefined && !as && !countIn && (only ?? null) === alone.current && (await movePlaying(from, wanted, !!resume, gone))) return;
        await halt();
        // Read after the stop: a recording it saved is in the song now, and the playhead is back where it started.
        const saved = songNow();
        const s = as && saved ? as : saved;
        if (!s || gone()) return;
        paused.current = null;
        alone.current = only && s.tracks.some((t) => t.id === only) ? only : null;
        setPlayingAlone(alone.current);
        version.current = s === as ? s : null;
        const what: Extract<Playing, { kind: 'song' }> = { kind: 'song', loop: wanted, alone: alone.current, open: countIn === true };
        playing.current = what;
        const setup = setupOf(s);
        const at = await startSong(engine, owner, setup, from ?? positionNow.current, what.loop, resume, countIn ? { countInBars: countInBarsOf(s, setup.settings), open: countIn === true } : null);
        if (gone()) return void (await halt());
        listenFrom(at);
        setPosition(at);
        if (what.loop) {
          setLooping(what.loop);
          setPass(1);
        }
        listening.again();
        setMode('playing');
        showPlaying(what, null, at, true);
      } catch (e) {
        playing.current = null;
        sayFailed("Couldn't play the song.", e);
      }
    }),
    [begin, engine, halt, listenFrom, owner, setPosition],
  );

  // Counts the moves of the playhead made while an earlier one was still going (see `playSong`).
  const moves = useRef(0);
  /**
   * `startSong_`, except that moving the playhead of the song playing while an earlier move is still going
   * isn't dropped: the gate answers a second call with the one in flight, so a second drag, step or tap landed
   * on nothing and the playhead stuck at the first. The latest one is played once the first finishes, if the
   * song is still playing.
   */
  const playSong = useCallback(
    (from?: number, loop?: Section | null, as?: Song, only?: string | null, resume?: boolean, countIn?: CountIn): Promise<void> => {
      // No track has a clip: the plain Play plays the latest take instead of an empty song (see `takeForEmptySong`).
      const current = latest.current.song;
      const bare = current && from === undefined && !countIn && !as && !only && !(loop && loopLength(loop) > 0) ? takeForEmptySong(current) : null;
      if (bare) return api.current.playOne({ ...bare, label: bare.name }, from ?? 0);
      const moving = from !== undefined && !as && !countIn && latest.current.mode === 'playing';
      const busy = gate.starting();
      const op = startSong_(from, loop, as, only, resume, countIn);
      if (!moving || !busy) return op;
      const mine = ++moves.current;
      return op.then(() => {
        // A later move is queued, and plays instead.
        if (moves.current === mine && latest.current.mode === 'playing') return startSong_(from, loop, as, only, resume, countIn);
      });
    },
    [gate, startSong_],
  );

  /** Plays one recording on its own: a take (in the song's folder), or a scrap (at its own `path`). */
  const playOne = useCallback(
    (what: OneRecording, from: number) => begin({ kind: 'take', id: what.id }, async (gone) => {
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

  const playClick = useCallback((tempo?: number) => begin({ kind: 'click' }, async (gone) => {
    const { song: s, settings: set } = latest.current;
    if (!engine || !s) return setMessage(NO_ENGINE);
    const bpm = tempo ?? s.bpm;
    if (!bpm) return setMessage('Add a tempo to play the click.');
    try {
      await halt();
      if (gone()) return;
      beginOther();
      await loadClips(engine, () => stillOwned(owner), s, latest.current.storage, [], [], NO_SONG_REVERB, NO_WHOLE_MIX);
      if (gone()) return;
      engineRuns(null);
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
  }), [begin, engine, halt, speedFor]);

  /** `t` with the new track it's making, when it goes on one, and what went wrong with the sound picked for it. */
  const withStart = async (t: Target, s: Song, set: Settings): Promise<{ target: Target; problem: string | null }> => {
    if ((t.kind !== 'layer' && t.kind !== 'loop') || t.trackId !== null) return { target: t, problem: null };
    const { track, problem } = await newTrackStart(set.newTrackSound, s, latest.current.storage);
    return { target: { ...t, start: track }, problem };
  };

  /** The track whose effects the microphone is heard through while `t` is recorded; none for a take on its own or a beatbox. */
  const monitorTrackOf = (t: Target): string => (t.kind === 'take' || t.kind === 'beatbox' ? '' : (t.trackId ?? ('start' in t ? t.start?.id : undefined) ?? ''));

  /**
   * Starts recording over `run` of the song, headed for `t`, once anything running has stopped: `plan` is given
   * the song as the stop left it, since a layer it just saved plays under this one, and the playhead is back
   * where that one started. A take on its own, and a beatbox, are one take from one input whatever is armed for an interface.
   */
  const recordOver = async (gone: () => boolean, plan: (s: Song, set: Settings) => { run: Run; target: Target; loop?: Section | null } | null): Promise<void> => {
    if (!engine) return;
    await halt();
    if (gone() || !(await ensureMicrophone()) || gone()) return;
    const s = songNow();
    const set = latest.current.settings;
    const planned = s && plan(s, set);
    if (!s || !planned) return;
    const { run, target: aimed, loop = null } = planned;
    const { target: t, problem } = await withStart(aimed, s, set);
    if (gone()) return;
    beginOther();
    const { song: heardSong, storage: st, comparing: cmp } = setupOf(s, t);
    const under = await planRun(run, { song: heardSong, storage: st, comparing: cmp });
    const started = await startingFresh(engine, owner, async () => {
      await loadClips(engine, () => stillOwned(owner), s, st, under.schedule, under.sound.mix, under.sound.songReverb, under.sound.wholeMix);
      if (gone()) return null;
      target.current = t;
      if (t.kind === 'beatbox') setBeatboxed(null);
      if (t.kind !== 'take') playing.current = { kind: 'song', loop };
      pendingMarks.current = [];
      await engine.setClickVolume(set.clickVolume);
      await speedFor('record');
      if (loop) await engine.setSweepLoop(loop.start, loopLength(loop));
      const queue = await queueRun(under, set.metronome);
      const inputsSet = t.kind === 'take' || t.kind === 'beatbox' ? { ...set, armedInputs: {} } : set;
      // A beatbox is listened to for its hits as soon as it stops, not played.
      bleed.current = t.kind === 'beatbox' ? null : keptUnder(engine, set, { ...queue, schedule: under.schedule }, heardSong.tracks, keptFrom(t));
      const recording = await startRecord(inputsSet, queue.startAt, queue.clicks, shouldMonitor(set.monitor, engine.route().output), queue.segments, monitorTrackOf(t));
      noteRun(under, queue, st);
      return recording;
    });
    if (!started) return;
    begun(started, s.id);
    if (problem) setMessage(problem);
    if (gone()) return void (await halt());
    showRecording(t, loop, 0);
  };

  /** The screen as it records `t`, from `pass` of `loop` (0 for its count-in). */
  const showRecording = (t: Target, loop: Section | null, pass: number) => {
    void activateKeepAwakeAsync('recording');
    // A take on its own goes on no track, and nor does a beatbox: it's a take the Drums track's beat is made from.
    setRecordingTrack(t.kind === 'take' || t.kind === 'beatbox' ? null : (t.trackId ?? 'new'));
    setLooping(loop);
    setPass(pass);
    startLoud();
    setMode('recording');
  };

  /** One recording starting at a time (`begin`); what goes wrong is said, and nothing is left headed anywhere. */
  const startRecording = (start: (gone: () => boolean) => Promise<void>): Promise<void> =>
    begin({ kind: 'recording' }, async (gone) => {
      if (!engine || !latest.current.song) return setMessage(NO_ENGINE);
      try {
        await start(gone);
      } catch (e) {
        target.current = null;
        playing.current = null;
        sayFailed("Couldn't start recording.", e);
      }
    });

  /**
   * Record pressed while the song plays: the microphone starts and the song goes on (`engine.recordLive`), with
   * what the track being recorded has from here falling silent under it. Round a loop, the pass playing counts as
   * the first and each is a take. False when it can't be done without stopping (one track playing on its own, a changed
   * speed or key, comparing with a reference, a microphone that won't start): the caller stops, and records
   * from the same place.
   */
  const recordWhilePlaying = async (trackId: string | null, gone: () => boolean): Promise<boolean> => {
    const what = playing.current;
    const { mode: m, practice: pr, comparing: cmp, settings: set } = latest.current;
    const { rate, cents } = playbackSpeed(pr, 'song');
    if (!engine || m !== 'playing' || what?.kind !== 'song' || version.current || alone.current || cmp || rate !== 1 || cents !== 0) return false;
    // Turned down, or stopped while iOS asked: said already, and nothing to record.
    if (!(await ensureMicrophone()) || gone()) return true;
    const s = songNow();
    if (!s) return false;
    const onto = await withStart(what.loop ? { kind: 'loop', trackId, section: what.loop } : { kind: 'layer', trackId, from: 0 }, s, set);
    if (gone()) return true;
    // Reached its end meanwhile: recorded from the same place, like any song that isn't playing.
    if (playing.current !== what) return false;
    const from = Math.max(0, placeOf(what, heardNow(engine.position())));
    const t: Target = onto.target.kind === 'layer' ? { ...onto.target, from } : onto.target;
    let started: StartedRecording;
    try {
      const asked = await inputsToRecord(engine, set);
      stillOwned(owner);
      // Before it starts, so a call that stops the engine from here on finds where the recording goes.
      target.current = t;
      pendingMarks.current = [];
      if (trackId === null) wireNewTracks(engine, soundOf(heard(s)).mix);
      const run = engineRun();
      bleed.current = run && asked.length === 0 ? keptUnder(engine, set, run, s.tracks, engine.position(), trackId) : null;
      started = startedInputs(asked, await engine.recordLive(shouldMonitor(set.monitor, engine.route().output), monitorTrackOf(t), asked, bleed.current !== null));
    } catch (e) {
      if (e instanceof EngineTakenError) throw e;
      if (playing.current === what) target.current = null;
      return gone();
    }
    paused.current = null;
    clearNowPlaying(owner);
    begun(started, s.id);
    if (onto.problem) setMessage(onto.problem);
    // If this fails the recording goes on all the same, over what the track had.
    if (!gone()) await changeRun(engine, owner, setupNow, (run) => ({ kind: 'layer', trackId, from, loop: runLoop(run), countInBars: 0 }));
    if (gone()) {
      await halt();
      return true;
    }
    await engine.setMono(false);
    playing.current = { kind: 'song', loop: what.loop };
    showRecording(t, what.loop, what.loop ? 1 : 0);
    return true;
  };

  const recordTake = useCallback(
    () =>
      startRecording((gone) =>
        recordOver(gone, (s, set) => {
          // The song's count-in and the metronome, as a layer gets them (none for a song with no tempo).
          const run: Run = { kind: 'take', countInBars: countInBarsOf(s, set) };
          return { run, target: { kind: 'take', from: positionNow.current, startAt: runClicks(run, s, set.metronome).startAt } };
        }),
      ),
    [begin, engine, ensureMicrophone, halt, speedFor],
  );

  /** A layer from the playhead, or pass after pass over `loop`. While the song plays it carries on, from where it is and round what it's going round. */
  const recordLayer = useCallback(
    (trackId: string | null, loop?: Section | null) =>
      startRecording(async (gone) => {
        if (await recordWhilePlaying(trackId, gone)) return;
        await recordOver(gone, (s, set) => {
          const round = loop && loopLength(loop) > 0 ? loop : null;
          const from = positionNow.current;
          return { run: { kind: 'layer', trackId, from, loop: loopOf(round), countInBars: countInBarsOf(s, set) }, target: round ? { kind: 'loop', trackId, section: round } : { kind: 'layer', trackId, from }, loop: round };
        });
      }),
    [begin, engine, ensureMicrophone, halt, speedFor],
  );

  /** A beatbox over `loop`, for a Drums track's beat. */
  const recordBeatbox = useCallback(
    (trackId: string, key: string, loop: Section) =>
      startRecording((gone) =>
        recordOver(gone, (s, set) =>
          loopLength(loop) > 0
            ? { run: { kind: 'layer', trackId: null, from: loop.start, loop: loopOf(loop), countInBars: countInBarsOf(s, set) }, target: { kind: 'beatbox', trackId, key, section: loop }, loop }
            : null,
        ),
      ),
    [begin, engine, ensureMicrophone, halt, speedFor],
  );

  const recordPunch = useCallback(
    (trackId: string, range: PunchRange) =>
      startRecording((gone) =>
        recordOver(gone, (s, set) => {
          // The run-up before the stretch is the count-in's bars, at least one; it plays on a bar past the end.
          const stopAt = range.end + punchTail(s);
          return { run: { kind: 'punch', trackId, range, stopAt, countInBars: countInBarsOf(s, set) }, target: { kind: 'punch', trackId, range, stopAt } };
        }),
      ),
    [begin, engine, ensureMicrophone, halt, speedFor],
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
      if (mode === 'playing' && what && (what.kind !== 'song' || s) && playbackOver(what, p, s ? playbackEnd(s) : 0)) {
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

  // Everything else about the song that is heard follows it as it's edited, without stopping.
  useLiveEdits({
    engine,
    owner,
    mode,
    song: song && heard(song),
    metronome: settings.metronome,
    setup: setupNow,
    playAgain: () => {
      const what = playing.current;
      if (engine && what?.kind === 'song' && latest.current.mode === 'playing') void api.current.playSong(placeOf(what, engine.position()), what.loop, undefined, alone.current, true);
    },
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
      paused.current = { what, one, at, ended: false };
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
      if (latest.current.mode === 'playing' && what?.kind === 'song') return api.current.playSong(to, loopAfterMove(what.loop, to), undefined, what.alone, true);
      if (latest.current.mode === 'playing' && what?.kind === 'take' && playingOne.current) return api.current.playOne(playingOne.current, to);
      const p = paused.current;
      if (!p || latest.current.mode !== 'stopped') return;
      paused.current = { ...p, at: to, ended: false };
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
      paused.current = { what: h.what, one: h.one, at: h.at, ended: h.ended };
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
        carryOn({ source: songSource(s), song: heardRaw(s, rw), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp, what: what.kind === 'song' ? { ...what, open: false } : what, one: playingOne.current, playing: true, at, ended: false });
        return;
      }
      if (s && held && m === 'stopped') {
        clearNowPlaying(owner);
        carryOn({ source: songSource(s), song: heardRaw(s, rw), storage: st, settings: set, practice: pr, mono: mo, comparing: cmp, what: held.what, one: held.one, playing: false, at: held.at, ended: held.ended });
        return;
      }
      void stopRef.current().then(() => letGoOfEngine(owner));
    },
    [owner],
  );

  return {
    mode,
    busy: mode !== 'stopped' || saving,
    saving,
    starting: starting && starting.kind !== 'take' ? starting.kind : null,
    startingTakeId: starting?.kind === 'take' ? starting.id : null,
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
    listening,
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
    runOn: (open: boolean) => {
      const what = playing.current;
      if (!engine || latest.current.mode !== 'playing' || what?.kind !== 'song') return;
      playing.current = { ...what, open };
      if (open && !what.loop) void changeRun(engine, owner, setupNow, (run) => (run.kind === 'song' ? songRun(run.from, run.loop, run.countInBars, true) : run));
    },
    drumTake,
    recordHits: (trackId: string, loop: Section | null) => {
      const take = (from: number): DrumTake => ({ trackId, from, group: -Date.now() });
      if (engine && latest.current.mode === 'playing' && playing.current?.kind === 'song') return setDrumTake(take(heardNow(engine.position())));
      const from = loop && loopLength(loop) > 0 ? loop.start : positionNow.current >= (latest.current.song ? songLength(latest.current.song) : 0) - 0.05 ? 0 : positionNow.current;
      // Set once it plays: the stop before it would clear one set now.
      void playSong(from, loop, undefined, null, false, 'hits').then(() => playing.current?.kind === 'song' && setDrumTake(take(from)));
    },
    padsFor,
    showPads: (trackId: string | null) => setPadsFor(trackId === null ? null : { trackId }),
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
