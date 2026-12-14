import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio, type FinishedRecording, type NativeMix } from '../../modules/song-audio';
import { failureText, stoppedMessage } from '../core/failure';
import { landRecording } from '../core/comp';
import { newId } from '../core/id';
import { tooLoud } from '../core/levels';
import { addMark, marksInFile, marksInPasses, newMark } from '../core/marks';
import { chosenPass, loopClicks, loopLength, loopSegments, loopTime, passName, songSegments, splitPasses, withFades, type Loop } from '../core/loop';
import { addTake, addTrack, newTrack, nextTakeName, nextTrackName } from '../core/song';
import { carriesOn, placeOf, playbackOver, seekTarget, type Playing } from '../core/nowPlaying';
import { clicksFor, mixOf, placeRecording, practiceClicks, recordingDelay, scheduleOf, shouldMonitor, songLength, type ScheduledClip } from '../core/timeline';
import { drumsRunOn } from '../core/drums';
import { PUNCH_TAIL, prerollStart, punchSegments, punchedClip, type PunchRange } from '../core/punch';
import { AS_RECORDED, playbackSpeed, type Practice } from '../core/speed';
import { newScrap, type Scrap } from '../core/scraps';
import { NO_SONG_REVERB, nativeSongReverb, type NativeSongReverb } from '../core/songReverb';
import { NO_WHOLE_MIX, nativeWholeMix, type NativeWholeMix } from '../core/wholeMix';
import type { Comparing } from '../core/reference';
import { useLoudnessMatch, type LoudnessMatch } from './loudnessMatch';
import type { Section, Settings, Song, Take } from '../core/types';
import { duckLevels, useDuckLevels } from './levels';
import { carryOn, takeBack } from './carried';
import { letGoOfEngine, onEngineTaken, ownsEngine, takeEngine } from './engineOwner';
import { clearNowPlaying, nowPlayingOf, showNowPlaying, songSource, updateNowPlaying, type PlaybackControls } from './nowPlaying';
import { loadClips, setSpeedFor, soundOf as engineSound, startOne, startSong, type OneRecording } from './playback';
import { lateFor } from './plugins';
import type { Storage } from './storage';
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
 * stretch of a track (src/core/punch.ts).
 */
type Target =
  | { kind: 'take' }
  | { kind: 'layer'; trackId: string | null; from: number }
  | { kind: 'loop'; trackId: string | null; section: Section }
  | { kind: 'punch'; trackId: string; range: PunchRange };

/** How long Play click goes on for before stopping by itself. */
const PRACTICE_MINUTES = 10;

/**
 * Saves a finished recording as a scrap in the rummage bin. For a recording no screen claims (one
 * started elsewhere), so nothing that went through the microphone is dropped.
 */
export async function keepInScraps(storage: Storage, result: { path: string; duration: number }): Promise<void> {
  const scrap = newScrap('', [], new Date());
  const file = await storage.library.importScrapRecording(scrap.id, result.path);
  await storage.library.saveScrap({ ...scrap, audio: file, duration: result.duration });
}

export const NO_ENGINE = 'Recording and playback work in the iPhone and Mac app, not in this preview.';
/** What any screen that needs the microphone says when it's been refused. */
export const NO_MICROPHONE = "Tinpan can't use the microphone. Turn it on in the Settings app, under Tinpan.";

export interface Transport {
  mode: Mode;
  /** The playhead: where playback is now, or where it will start. */
  position: number;
  setPosition(t: number): void;
  /** The microphone's level, 0 to 1, while recording. */
  level: number;
  /** Whether the recording going now has been too loud anywhere (src/core/levels.ts). */
  tooLoud: boolean;
  /** The take (or rummage bin scrap) playing on its own, if one is, and how far into it. */
  playingTakeId: string | null;
  takePosition: number;
  /** Slower or in another key, for playing the song and takes (src/core/speed.ts). Not saved. */
  practice: Practice;
  setPractice(p: Practice): void;
  /** Hear in mono (the whole mix panel): the song plays summed to mono while it's on. Not saved, never in Share mix. */
  mono: boolean;
  setMono(on: boolean): void;
  /** Comparing the mix with a reference (src/core/reference.ts), null when not; not saved with the song. */
  comparing: Comparing | null;
  setComparing(fn: (c: Comparing | null) => Comparing | null): void;
  /** How Same loudness is getting on (src/state/loudnessMatch.ts). */
  loudnessMatch: LoudnessMatch;
  /**
   * Marks this moment: on the take playing, or (while recording) on the take being recorded, which
   * gets it when the recording is saved. Does nothing otherwise.
   */
  mark(): void;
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
  /** Plays from `from` (the playhead by default), or round and round `loop`. */
  playSong(from?: number, loop?: Section | null): Promise<void>;
  /** Plays a take on its own, from `from` seconds in (the start by default). */
  playTake(take: Take, from?: number): Promise<void>;
  /** Plays a recorded scrap from the rummage bin (src/core/scraps.ts). */
  playScrap(scrap: Scrap): Promise<void>;
  /** Plays the song's tempo on the metronome alone, for practicing, until stopped (or ten minutes). */
  playClick(): Promise<void>;
  recordTake(): Promise<void>;
  /** Records a layer from the playhead, or pass after pass over `loop`. */
  recordLayer(trackId: string | null, loop?: Section | null): Promise<void>;
  /** Records over `range` of a track to replace that stretch, starting a little before it and stopping just after. */
  recordPunch(trackId: string, range: PunchRange): Promise<void>;
  stop(): Promise<void>;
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
  const [position, setPosition] = useState(0);
  const [level, setLevel] = useState(0);
  const [loud, setLoud] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [playingTakeId, setPlayingTakeId] = useState<string | null>(null);
  const [recordingTrack, setRecordingTrack] = useState<string | 'new' | null>(null);
  const [looping, setLooping] = useState<Section | null>(null);
  const [pass, setPass] = useState(0);
  const [clicking, setClicking] = useState(false);
  const [takePosition, setTakePosition] = useState(0);
  const [practice, setPractice] = useState<Practice>(AS_RECORDED);
  const [mono, setMono] = useState(false);
  const [comparing, setComparing] = useState<Comparing | null>(null);
  const [marksMade, setMarksMade] = useState(0);
  // Run times of the moments marked while recording, for the take(s) the recording becomes.
  const pendingMarks = useRef<number[]>([]);

  // The latest of everything, for callbacks that outlive a render (the poll, engine events).
  // The levels a track turned down under another needs (src/core/duck.ts), read as the song changes.
  const levels = useDuckLevels(song, storage);
  const loudnessMatch = useLoudnessMatch(song, storage, levels, comparing, setComparing, mode === 'recording');
  const latest = useRef({ song, storage, settings, change, mode, practice, levels, mono, comparing });
  latest.current = { song, storage, settings, change, mode, practice, levels, mono, comparing };
  const target = useRef<Target | null>(null);
  /** The song as the engine plays it (src/state/playback.ts `soundOf`). */
  const soundOf = (s: Song): { mix: NativeMix[]; songReverb: NativeSongReverb; wholeMix: NativeWholeMix } =>
    engineSound(s, latest.current.levels, latest.current.storage, latest.current.comparing);
  const mixWithPaths = (s: Song): NativeMix[] => soundOf(s).mix;
  /** Waits for the levels the song's dips need, so a Play straight after turning one down under another isn't without them. */
  const readLevels = async (s: Song) => {
    latest.current.levels = await duckLevels(s, latest.current.storage);
  };
  const playing = useRef<Playing | null>(null);
  /** The recording `playing` is, while a take or a scrap plays on its own. */
  const playingOne = useRef<OneRecording | null>(null);
  const stopping = useRef(false);
  /** This screen, as src/state/engineOwner.ts and the lock screen know it. */
  const owner = useRef({}).current;
  /** What was paused from the lock screen, to go on from there. */
  const paused = useRef<{ what: Extract<Playing, { kind: 'song' | 'take' }>; one: OneRecording | null; at: number } | null>(null);
  /** Set while the lock screen's Pause stops the engine, so stopping leaves the lock screen showing it. */
  const pausing = useRef(false);

  /** Loads clips into the engine unless they're what it already holds. */
  const load = useCallback(
    async (clips: (ScheduledClip & { path?: string })[], mix: NativeMix[], songReverb: NativeSongReverb, wholeMix: NativeWholeMix) => {
      if (!engine) return;
      await loadClips(engine, latest.current.song, latest.current.storage, clips, mix, songReverb, wholeMix);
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
  const finishLoop = useCallback(async (result: FinishedRecording, t: Extract<Target, { kind: 'loop' }>, marked: number[]) => {
    const { song: s, storage: st, settings: set, change: apply } = latest.current;
    if (!engine || !s || !st) return;
    const now = new Date();
    const loop: Loop = { start: t.section.start, end: t.section.end };
    const pieces = splitPasses({ firstSampleAt: result.firstSampleAt, duration: result.duration, delay: recordingDelay(result, set), loop });
    const loopId = newId(now);
    const takes: { take: Take; piece: (typeof pieces)[number] }[] = [];
    try {
      const paths: string[] = [];
      for (const piece of pieces) paths.push(pieces.length === 1 ? result.path : await engine.extract(result.path, piece.from, piece.length));
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        const take = await st.library.importRecording(s.id, paths[i], piece.length, passName(t.section.name, piece.pass), now);
        takes.push({ take: { ...take, loop: { id: loopId, pass: piece.pass, at: piece.at } }, piece });
      }
    } catch (e) {
      // Passes already moved into the song stay; the whole recording joins them as one more take.
      const imported = await st.library.importRecording(s.id, result.path, result.duration, `${t.section.name}, every pass`, now);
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
        // Over what's on the track already: the chosen pass plays, and the rest are kept to comp from.
        const clip = { takeId: onTrack.take.id, ...onTrack.piece.clip };
        return landRecording(next, trackId, { id: newId(now), ...clip }, clip, () => newId(now), now);
      },
      { now: true, history: false },
    );
  }, [engine]);

  const finish = useCallback(async (result: FinishedRecording, t: Target, marked: number[]) => {
    const { song: s, storage: st, settings: set, change: apply } = latest.current;
    if (!s || !st) return;
    const now = new Date();
    if (t.kind === 'loop') return finishLoop(result, t, marked);
    const imported = await st.library.importRecording(s.id, result.path, result.duration, nextTakeName(s), now);
    // A mark is about what was being sung when it was tapped, which reached the file an input delay later.
    const marks = marksInFile(marked, result.firstSampleAt - result.inputLatency, result.duration).map((at) => newMark(at, now));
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
          let next = addTake(cur, take, now);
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

  const stop = useCallback(async () => {
    if (!engine || stopping.current) return;
    stopping.current = true;
    // Another screen started what the engine has now (src/state/engineOwner.ts): only forget ours.
    const mine = ownsEngine(owner);
    try {
      const result = mine ? await engine.stop() : null;
      // Whatever plays next isn't the loop.
      if (mine) await engine.setSweepLoop(0, 0);
      const t = target.current;
      const what = mine ? playing.current : null;
      const p = engine.position();
      const marked = pendingMarks.current;
      pendingMarks.current = [];
      target.current = null;
      playing.current = null;
      playingOne.current = null;
      if (!pausing.current) {
        paused.current = null;
        clearNowPlaying(owner);
      }
      setMarksMade(0);
      setMode('stopped');
      setLevel(0);
      setPlayingTakeId(null);
      setRecordingTrack(null);
      setLooping(null);
      setClicking(false);
      setPass(0);
      deactivateKeepAwake('recording');
      if (t?.kind === 'layer') setPosition(t.from);
      else if (t?.kind === 'punch') setPosition(t.range.start);
      else if (t?.kind === 'loop') setPosition(t.section.start);
      else if (what?.kind === 'song') setPosition(Math.max(0, what.loop ? loopTime(p, what.loop).time : p));
      if (result && t) await finish(result, t, marked);
      // A recording this screen didn't start: keep it in Scraps rather than drop it.
      else if (result && latest.current.storage) await keepInScraps(latest.current.storage, result);
    } catch (e) {
      setMessage(failureText("Couldn't save the recording.", e));
    } finally {
      stopping.current = false;
    }
  }, [engine, finish, owner]);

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

  const playSong = useCallback(
    async (from?: number, loop?: Section | null) => {
      const { song: s, storage: st, settings: set, practice: pr, mono: mo, comparing: cmp } = latest.current;
      if (!engine || !s) return setMessage(NO_ENGINE);
      try {
        if (latest.current.mode !== 'stopped') await stop();
        paused.current = null;
        const what: Extract<Playing, { kind: 'song' }> = { kind: 'song', loop: loop && loopLength(loop) > 0 ? loop : null };
        playing.current = what;
        const at = await startSong(engine, owner, { song: s, storage: st, settings: set, practice: pr, mono: mo, comparing: cmp }, from ?? position, what.loop);
        setPosition(at);
        if (what.loop) {
          setLooping(what.loop);
          setPass(1);
        }
        setMode('playing');
        showPlaying(what, null, at, true);
      } catch (e) {
        playing.current = null;
        setMessage(failureText("Couldn't play the song.", e));
      }
    },
    [engine, owner, position, stop],
  );

  /** Plays one recording on its own: a take (in the song's folder), or a scrap (at its own `path`). */
  const playOne = useCallback(
    async (what: OneRecording, from: number) => {
      const { song: s, storage: st, practice: pr } = latest.current;
      if (!engine) return setMessage(NO_ENGINE);
      try {
        if (latest.current.mode !== 'stopped') await stop();
        paused.current = null;
        const kind: Extract<Playing, { kind: 'take' }> = { kind: 'take', takeId: what.id, until: what.duration };
        playing.current = kind;
        playingOne.current = what;
        const at = await startOne(engine, owner, { song: s, storage: st, practice: pr }, what, from);
        setPlayingTakeId(what.id);
        setTakePosition(at);
        setMode('playing');
        showPlaying(kind, what, at, true);
      } catch (e) {
        playing.current = null;
        playingOne.current = null;
        setMessage(failureText(`Couldn't play ${what.name}.`, e));
      }
    },
    [engine, owner, stop],
  );

  const playTake = useCallback((take: Take, from = 0) => playOne({ ...take, label: take.name }, from), [playOne]);

  const playScrap = useCallback(
    async (scrap: Scrap) => {
      const st = latest.current.storage;
      if (!scrap.audio || !st) return;
      await playOne({ id: scrap.id, name: 'the recording', duration: scrap.duration, file: scrap.audio, path: st.library.scrapPath(scrap.audio), label: 'A recording from Scraps' }, 0);
    },
    [playOne],
  );

  const playClick = useCallback(async () => {
    const { song: s, settings: set } = latest.current;
    if (!engine || !s) return setMessage(NO_ENGINE);
    if (!s.bpm) return setMessage('Add a tempo to play the click.');
    try {
      if (latest.current.mode !== 'stopped') await stop();
      beginOther();
      await load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
      playing.current = { kind: 'click', until: PRACTICE_MINUTES * 60 };
      await engine.setClickVolume(set.clickVolume);
      await speedFor('click');
      await engine.play(0, practiceClicks(s.bpm, s.beatsPerBar, PRACTICE_MINUTES), []);
      setClicking(true);
      setMode('playing');
    } catch (e) {
      playing.current = null;
      setMessage(failureText("Couldn't play the click.", e));
    }
  }, [engine, load, speedFor, stop]);

  const recordTake = useCallback(async () => {
    if (!engine) return setMessage(NO_ENGINE);
    try {
      if (latest.current.mode !== 'stopped') await stop();
      if (!(await ensureMicrophone())) return;
      beginOther();
      await load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
      target.current = { kind: 'take' };
      pendingMarks.current = [];
      await speedFor('record');
      await engine.record(0, [], shouldMonitor(latest.current.settings.monitor, engine.route().output), [], '');
      void activateKeepAwakeAsync('recording');
      setLoud(false);
      setMode('recording');
    } catch (e) {
      target.current = null;
      setMessage(failureText("Couldn't start recording.", e));
    }
  }, [engine, ensureMicrophone, load, speedFor, stop]);

  const recordLayer = useCallback(
    async (trackId: string | null, loop?: Section | null) => {
      const { song: s, settings: set } = latest.current;
      if (!engine || !s) return setMessage(NO_ENGINE);
      try {
        if (latest.current.mode !== 'stopped') await stop();
        if (!(await ensureMicrophone())) return;
        beginOther();
        // Drums go on past the end of the song, so a layer that runs on still has a beat under it (src/core/drums.ts).
        const schedule = scheduleOf(loop ? s : drumsRunOn(s));
        await readLevels(s);
        const sound = soundOf(s);
        await load(schedule, sound.mix, sound.songReverb, sound.wholeMix);
        if (loop && loopLength(loop) > 0) {
          const { startAt, clicks } = loopClicks({ bpm: s.bpm, beatsPerBar: s.beatsPerBar, loop, countInBars: set.countInBars, metronome: set.metronome });
          target.current = { kind: 'loop', trackId, section: loop };
          playing.current = { kind: 'song', loop };
          pendingMarks.current = [];
          await engine.setClickVolume(set.clickVolume);
          await speedFor('record');
          await engine.setSweepLoop(loop.start, loopLength(loop));
          const segments = await lateFor(mixWithPaths(s), withFades(loopSegments(schedule, loop), schedule), schedule);
          await engine.record(startAt, clicks, shouldMonitor(set.monitor, engine.route().output), segments, trackId ?? '');
          void activateKeepAwakeAsync('recording');
          setRecordingTrack(trackId ?? 'new');
          setLooping(loop);
          setPass(0);
          setLoud(false);
        setMode('recording');
          return;
        }
        const from = position;
        const { startAt, clicks } = clicksFor({
          bpm: s.bpm,
          beatsPerBar: s.beatsPerBar,
          from,
          // Clicks for up to ten minutes past the end; a take longer than that goes on without them.
          until: Math.max(songLength(s), from) + 600,
          countInBars: set.countInBars,
          metronome: set.metronome,
        });
        target.current = { kind: 'layer', trackId, from };
        playing.current = { kind: 'song', loop: null };
        pendingMarks.current = [];
        await engine.setClickVolume(set.clickVolume);
        await speedFor('record');
        const segments = await lateFor(mixWithPaths(s), withFades(songSegments(schedule), schedule), schedule);
        await engine.record(startAt, clicks, shouldMonitor(set.monitor, engine.route().output), segments, trackId ?? '');
        void activateKeepAwakeAsync('recording');
        setRecordingTrack(trackId ?? 'new');
        setLoud(false);
        setMode('recording');
      } catch (e) {
        target.current = null;
        setMessage(failureText("Couldn't start recording.", e));
      }
    },
    [engine, ensureMicrophone, load, position, speedFor, stop],
  );

  const recordPunch = useCallback(
    async (trackId: string, range: PunchRange) => {
      const { song: s, settings: set } = latest.current;
      if (!engine || !s) return setMessage(NO_ENGINE);
      try {
        if (latest.current.mode !== 'stopped') await stop();
        if (!(await ensureMicrophone())) return;
        beginOther();
        const schedule = scheduleOf(s);
        await readLevels(s);
        const sound = soundOf(s);
        await load(schedule, sound.mix, sound.songReverb, sound.wholeMix);
        const from = prerollStart(range, s.bpm, s.beatsPerBar);
        // The run-up before the stretch stands in for a count-in.
        const { startAt, clicks } = clicksFor({ bpm: s.bpm, beatsPerBar: s.beatsPerBar, from, until: range.end + PUNCH_TAIL + 1, countInBars: 0, metronome: set.metronome });
        target.current = { kind: 'punch', trackId, range };
        playing.current = { kind: 'song', loop: null };
        pendingMarks.current = [];
        await engine.setClickVolume(set.clickVolume);
        await speedFor('record');
        const segments = await lateFor(mixWithPaths(s), withFades(punchSegments(schedule, trackId, range), schedule), schedule);
        await engine.record(startAt, clicks, shouldMonitor(set.monitor, engine.route().output), segments, trackId);
        void activateKeepAwakeAsync('recording');
        setRecordingTrack(trackId);
        setLoud(false);
        setMode('recording');
      } catch (e) {
        target.current = null;
        setMessage(failureText("Couldn't start recording.", e));
      }
    },
    [engine, ensureMicrophone, load, speedFor, stop],
  );

  const mark = useCallback(() => {
    if (!engine) return;
    const what = playing.current;
    if (latest.current.mode === 'recording') {
      pendingMarks.current = [...pendingMarks.current, engine.position()];
      setMarksMade(pendingMarks.current.length);
      return;
    }
    if (latest.current.mode === 'playing' && what?.kind === 'take') {
      const now = new Date();
      const at = engine.position();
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
        const at = loopTime(p, loop);
        setPosition(at.time);
        setPass(at.pass);
        // The engine was handed `loopPasses` passes; stop once they've all played.
        if (what && playbackOver(what, p, 0)) void stop();
        return;
      }
      if (mode === 'recording' || what?.kind === 'song') setPosition(p);
      const t = target.current;
      if (mode === 'recording' && t?.kind === 'punch' && p > t.range.end + PUNCH_TAIL) void stop();
      if (what?.kind === 'take') setTakePosition(p);
      const { song: s } = latest.current;
      if (mode === 'playing' && what && (what.kind !== 'song' || s) && playbackOver(what, p, s ? songLength(s) : 0)) void stop();
    }, 50);
    return () => clearInterval(id);
  }, [engine, mode, stop]);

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

  // A click volume change reaches the engine while it plays.
  useEffect(() => {
    if (!engine || mode === 'stopped') return;
    void engine.setClickVolume(settings.clickVolume);
  }, [engine, mode, settings.clickVolume]);

  // Mute, solo and volume changes reach the engine while it plays, and so does switching between the
  // mix and a reference.
  const mixKey = song ? JSON.stringify([mixOf(song, levels), nativeSongReverb(song), nativeWholeMix(song, 'mix'), comparing]) : '';
  useEffect(() => {
    if (!engine || !song || mode === 'stopped' || playing.current?.kind !== 'song') return;
    const sound = soundOf(song);
    void engine.setMix(sound.mix, sound.songReverb, sound.wholeMix);
    // Only the mix matters here, not the rest of the song.
  }, [engine, mixKey, mode]);

  useEffect(() => {
    if (!engine) return;
    const a = engine.addListener('onLevel', (e) => {
      setLevel(e.level);
      if (tooLoud(e.level)) setLoud(true);
    });
    const b = engine.addListener('onStopped', (e) => {
      // Every screen holding the engine hears this. Only the one that started what stopped collects
      // it: Scraps can be recording over a song screen that's stopped, and that screen's stop() would
      // take the scrap's recording and, with nowhere to put it, drop it.
      if (latest.current.mode === 'stopped') return;
      // Read before stopping: it says whether there was a recording to save.
      const recording = latest.current.mode === 'recording';
      // Said before stopping, so that a recording that then fails to save says so instead.
      setMessage(stoppedMessage(e.reason, recording));
      // The song or a take is held paused, to go on from the lock screen once the call is over.
      if (carriesOn(latest.current.mode, playing.current)) void controls.current.pause();
      else void stop();
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, [engine, stop]);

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
      const at = placeOf(what, engine.position());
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
      else if (p.what.kind === 'song') await api.current.playSong(p.at, p.what.loop);
    },
    seek: async (to: number) => {
      const what = playing.current;
      if (latest.current.mode === 'playing' && what?.kind === 'song') return api.current.playSong(to);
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
  useEffect(() => onEngineTaken(owner, () => void api.current.stop()), [owner]);

  // Opening a song still playing from when its screen was closed takes it back, playing or paused.
  const songId = song?.id;
  useEffect(() => {
    if (!engine || !songId) return;
    const h = takeBack((key) => key === `song:${songId}`);
    if (!h) return;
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
    if (h.what.kind === 'take') {
      setPlayingTakeId(h.what.takeId);
      setTakePosition(h.at);
    } else {
      setPosition(h.at);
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
      const { song: s, storage: st, settings: set, practice: pr, mono: mo, comparing: cmp, mode: m } = latest.current;
      const what = playing.current;
      const held = paused.current;
      if (!ownsEngine(owner)) return clearNowPlaying(owner);
      if (s && what && what.kind !== 'click' && carriesOn(m, what)) {
        const at = placeOf(what, SongAudio?.position() ?? 0);
        clearNowPlaying(owner);
        carryOn({ source: songSource(s), song: s, storage: st, settings: set, practice: pr, mono: mo, comparing: cmp, what, one: playingOne.current, playing: true, at });
        return;
      }
      if (s && held && m === 'stopped') {
        clearNowPlaying(owner);
        carryOn({ source: songSource(s), song: s, storage: st, settings: set, practice: pr, mono: mo, comparing: cmp, what: held.what, one: held.one, playing: false, at: held.at });
        return;
      }
      void stopRef.current().then(() => letGoOfEngine(owner));
    },
    [owner],
  );

  return {
    mode,
    position,
    setPosition: (t: number) => {
      // A tap whose position couldn't be read (NaN) leaves the playhead where it was.
      if (mode === 'stopped' && Number.isFinite(t)) setPosition(Math.max(0, t));
    },
    level,
    tooLoud: loud,
    playingTakeId,
    takePosition,
    practice,
    setPractice,
    mono,
    setMono,
    comparing,
    setComparing,
    loudnessMatch,
    mark,
    marksMade,
    recordingTrack,
    clicking,
    looping,
    pass,
    countingIn:
      mode === 'recording' &&
      (looping ? pass === 0 : target.current?.kind === 'layer' ? position < target.current.from - 1e-3 : position < 0),
    message,
    clearMessage: () => setMessage(null),
    available: !!engine,
    playSong,
    playTake,
    playScrap,
    playClick,
    recordTake,
    recordLayer,
    recordPunch,
    stop,
  };
}
