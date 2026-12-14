import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio, type FinishedRecording, type NativeClip, type NativeMix } from '../../modules/song-audio';
import { failureText, stoppedMessage } from '../core/failure';
import { landRecording } from '../core/comp';
import { newId } from '../core/id';
import { tooLoud } from '../core/levels';
import { addMark, marksInFile, marksInPasses, newMark } from '../core/marks';
import { chosenPass, loopClicks, loopLength, loopPasses, loopSegments, loopTime, passName, songSegments, splitPasses, withFades, type Loop } from '../core/loop';
import { addTake, addTrack, newTrack, nextTakeName, nextTrackName } from '../core/song';
import { startGate } from '../core/starting';
import { clicksFor, mixOf, placeRecording, practiceClicks, recordingDelay, scheduleOf, shouldMonitor, songLength, type ScheduledClip } from '../core/timeline';
import { drumsRunOn } from '../core/drums';
import { PUNCH_TAIL, prerollStart, punchSegments, punchedClip, type PunchRange } from '../core/punch';
import { AS_RECORDED, playbackSpeed, type Practice } from '../core/speed';
import { newScrap, type Scrap } from '../core/scraps';
import { NO_SONG_REVERB, nativeSongReverb, type NativeSongReverb } from '../core/songReverb';
import { NO_WHOLE_MIX, nativeWholeMix, type NativeWholeMix } from '../core/wholeMix';
import { comparedSound, type Comparing } from '../core/reference';
import { useLoudnessMatch, type LoudnessMatch } from './loudnessMatch';
import type { Section, Settings, Song, Take } from '../core/types';
import { duckLevels, useDuckLevels } from './levels';
import { engineHolds, engineLoaded } from './engineLoad';
import { engineMix, ensurePluginStates, lateFor } from './plugins';
import type { Storage } from './storage';
import type { Change } from './useSong';

/**
 * The transport for one song screen: playing the arrangement or one take, and recording a take or a
 * new layer. The engine (modules/song-audio) is one for the whole app; this decides what it plays and,
 * when a recording ends, turns it into a take (and a clip, for a layer) with src/core's functions.
 */

export type Mode = 'stopped' | 'playing' | 'recording';

/**
 * What is being recorded: a take on its own, a layer on a track (null makes a new track), pass after
 * pass over a looping section (src/core/loop.ts), each pass its own take, or a punch-in replacing one
 * stretch of a track (src/core/punch.ts). A take on its own keeps where the song's playhead was (`from`),
 * since the clock that runs while it records is the take's, not the song's.
 */
type Target =
  | { kind: 'take'; from: number }
  | { kind: 'layer'; trackId: string | null; from: number }
  | { kind: 'loop'; trackId: string | null; section: Section }
  | { kind: 'punch'; trackId: string; range: PunchRange };

/**
 * What is playing: the whole arrangement (round and round a section, with `loop`), one take, or the
 * metronome on its own (`until` is when its clicks run out).
 */
type Playing = { kind: 'song'; loop: Section | null } | { kind: 'take'; takeId: string; until: number } | { kind: 'click'; until: number };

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
  const [position, setPositionState] = useState(0);
  // The playhead as it is now, for a start that follows a stop without a render in between.
  const positionNow = useRef(0);
  const setPosition = useCallback((t: number) => {
    positionNow.current = t;
    setPositionState(t);
  }, []);
  const [saving, setSaving] = useState(false);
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
  /**
   * The song as the engine plays it: its mix (plugin settings files made absolute), song reverb and whole
   * mix, with the mix or a reference silenced while comparing them (src/core/reference.ts).
   */
  const soundOf = (s: Song): { mix: NativeMix[]; songReverb: NativeSongReverb; wholeMix: NativeWholeMix } => {
    const { mix, songReverb, wholeMix } = comparedSound(s, { mix: mixOf(s, latest.current.levels), songReverb: nativeSongReverb(s), wholeMix: nativeWholeMix(s, 'mix') }, latest.current.comparing);
    return { mix: latest.current.storage ? engineMix(s, mix, latest.current.storage) : mix, songReverb, wholeMix };
  };
  const mixWithPaths = (s: Song): NativeMix[] => soundOf(s).mix;
  /** Waits for the levels the song's dips need, so a Play straight after turning one down under another isn't without them. */
  const readLevels = async (s: Song) => {
    latest.current.levels = await duckLevels(s, latest.current.storage);
  };
  const playing = useRef<Playing | null>(null);
  /** The stop in flight, if one is: everything that stops waits for the same one. */
  const stopOp = useRef<Promise<void> | null>(null);
  /** One Play or Record starting at a time, which Stop calls off (src/core/starting.ts). */
  const gate = useRef(startGate()).current;
  const begin = gate.begin;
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

  /** Loads clips into the engine unless they're what it already holds. */
  const load = useCallback(
    async (clips: (ScheduledClip & { path?: string })[], mix: NativeMix[], songReverb: NativeSongReverb, wholeMix: NativeWholeMix) => {
      const { song: s, storage: st } = latest.current;
      if (!engine || !s || !st) return;
      // A clip's file is in the song's folder unless it gives its own absolute `path` (a scrap's recording).
      const native: NativeClip[] = clips.map((c) => ({ ...c, path: c.path ?? st.library.path(s.id, c.file) }));
      // The tracks too, not only the clips: the engine makes a track's effects when it loads it, so a
      // new track with no clips yet (armed to record onto, its reverb on) needs a load of its own.
      const key = JSON.stringify({ native, tracks: mix.map((m) => m.trackId) });
      if (engineHolds(key)) {
        await engine.setMix(mix, songReverb, wholeMix);
        return;
      }
      for (const path of new Set(native.map((c) => c.path))) await st.ensureDownloaded(path);
      await ensurePluginStates(mix, st);
      engineLoaded(null);
      await engine.load(native, mix, songReverb, wholeMix);
      engineLoaded(key);
    },
    [engine],
  );

  /**
   * Turns a loop recording into one take per pass (`splitPasses`), each cut out of the recording by
   * the engine, and puts the chosen pass on the track. If cutting fails the whole recording becomes
   * one take instead, so nothing the microphone heard is lost.
   */
  const finishLoop = useCallback(async (result: FinishedRecording, t: Extract<Target, { kind: 'loop' }>, marked: number[]) => {
    const { storage: st, settings: set, change: apply } = latest.current;
    const s = songNow();
    if (!engine || !s || !st) throw new Error('The song is closed.');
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
    const { storage: st, settings: set, change: apply } = latest.current;
    const s = songNow();
    if (!s || !st) throw new Error('The song is closed.');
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

  /**
   * Puts a finished recording where it belongs. One the song can't take (the song was deleted on the
   * other device, the file wouldn't move) or that this screen didn't start goes to Scraps instead, so
   * nothing that went through the microphone is dropped. Throws only when Scraps can't take it either.
   */
  const settle = useCallback(
    async (result: FinishedRecording, t: Target | null, marked: number[]) => {
      const st = latest.current.storage;
      if (!t) {
        if (st) await keepInScraps(st, result);
        return;
      }
      try {
        await finish(result, t, marked);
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

  /** Stops the engine and saves a recording in progress. What ends by itself (the end of the song, a punch) stops through here. */
  const halt = useCallback((): Promise<void> => {
    if (!engine) return Promise.resolve();
    if (stopOp.current) return stopOp.current;
    const op = (async () => {
      try {
        const result = await engine.stop();
        // Whatever plays next isn't the loop, and isn't in mono: the engine is the whole app's.
        await engine.setSweepLoop(0, 0);
        await engine.setMono(false);
        const t = target.current;
        const what = playing.current;
        const p = engine.position();
        const marked = pendingMarks.current;
        pendingMarks.current = [];
        target.current = null;
        playing.current = null;
        if (result) setSaving(true);
        setMarksMade(0);
        setMode('stopped');
        setLevel(0);
        setPlayingTakeId(null);
        setRecordingTrack(null);
        setLooping(null);
        setClicking(false);
        setPass(0);
        deactivateKeepAwake('recording');
        if (t?.kind === 'layer' || t?.kind === 'take') setPosition(t.from);
        else if (t?.kind === 'punch') setPosition(t.range.start);
        else if (t?.kind === 'loop') setPosition(t.section.start);
        else if (what?.kind === 'song') setPosition(Math.max(0, what.loop ? loopTime(p, what.loop).time : p));
        if (result) await settle(result, t, marked);
      } catch (e) {
        setMessage(failureText("Couldn't save the recording.", e));
      } finally {
        setSaving(false);
      }
    })().finally(() => {
      stopOp.current = null;
    });
    stopOp.current = op;
    return op;
  }, [engine, settle, setPosition]);

  /**
   * Stop, as the screen asks for it. A Play or Record still starting (waiting on a file from iCloud,
   * say) is called off first: it would otherwise start the engine after the stop, on a screen that
   * shows nothing running.
   */
  const stop = useCallback(async () => {
    await gate.cancel();
    await halt();
  }, [gate, halt]);

  /**
   * Sets the engine's speed for what is about to play (`playbackSpeed`), and Hear in mono, which only
   * the song played back hears: a take, the click and a recording stay as they are.
   */
  const speedFor = useCallback(
    async (what: 'song' | 'take' | 'click' | 'record') => {
      if (!engine) return;
      const { rate, cents } = playbackSpeed(latest.current.practice, what);
      await engine.setSpeed(rate, cents);
      await engine.setMono(what === 'song' && latest.current.mono);
    },
    [engine],
  );

  const ensureMicrophone = useCallback(async (): Promise<boolean> => {
    if (!engine) return false;
    const ok = await engine.requestMicrophone();
    if (!ok) setMessage(NO_MICROPHONE);
    return ok;
  }, [engine]);

  const playSong = useCallback(
    (from?: number, loop?: Section | null) => begin(async (gone) => {
      const { settings: set } = latest.current;
      if (!engine || !latest.current.song) return setMessage(NO_ENGINE);
      try {
        await halt();
        // Read after the stop: a recording it saved is in the song now, and the playhead is back where it started.
        const s = songNow();
        if (!s || gone()) return;
        const schedule = scheduleOf(s);
        await readLevels(s);
        const sound = soundOf(s);
        await load(schedule, sound.mix, sound.songReverb, sound.wholeMix);
        if (gone()) return;
        if (loop && loopLength(loop) > 0) {
          const { startAt, clicks } = loopClicks({ bpm: s.bpm, beatsPerBar: s.beatsPerBar, loop, countInBars: 0, metronome: set.metronome });
          playing.current = { kind: 'song', loop };
          await engine.setClickVolume(set.clickVolume);
          await speedFor('song');
          await engine.setSweepLoop(loop.start, loopLength(loop));
          await engine.play(startAt, clicks, await lateFor(mixWithPaths(s), withFades(loopSegments(schedule, loop), schedule), schedule));
          if (gone()) return void (await halt());
          setPosition(loop.start);
          setLooping(loop);
          setPass(1);
          setMode('playing');
          return;
        }
        const start = from ?? positionNow.current;
        const at = start >= songLength(s) - 0.05 ? 0 : start;
        const { clicks } = clicksFor({ bpm: s.bpm, beatsPerBar: s.beatsPerBar, from: at, until: songLength(s), countInBars: 0, metronome: set.metronome });
        playing.current = { kind: 'song', loop: null };
        await engine.setClickVolume(set.clickVolume);
        await speedFor('song');
        await engine.play(at, clicks, await lateFor(mixWithPaths(s), withFades(songSegments(schedule), schedule), schedule));
        if (gone()) return void (await halt());
        setPosition(at);
        setMode('playing');
      } catch (e) {
        playing.current = null;
        setMessage(failureText("Couldn't play the song.", e));
      }
    }),
    [begin, engine, halt, load, setPosition, speedFor],
  );

  /** Plays one recording on its own: a take (in the song's folder), or a scrap (at its own `path`). */
  const playOne = useCallback(
    (what: { id: string; name: string; duration: number; file: string; path?: string }, from: number) => begin(async (gone) => {
      if (!engine) return setMessage(NO_ENGINE);
      try {
        await halt();
        if (gone()) return;
        await load([{ trackId: 'take', file: what.file, path: what.path, start: 0, offset: 0, length: what.duration, fadeIn: 0, fadeOut: 0 }], [{ trackId: 'take', gain: 1, pan: 0 }], NO_SONG_REVERB, NO_WHOLE_MIX);
        if (gone()) return;
        playing.current = { kind: 'take', takeId: what.id, until: what.duration };
        const at = Math.min(Math.max(0, from), Math.max(0, what.duration - 0.05));
        await speedFor('take');
        await engine.play(at, [], [{ clip: 0, at: 0, offset: 0, length: what.duration }]);
        if (gone()) return void (await halt());
        setPlayingTakeId(what.id);
        setTakePosition(at);
        setMode('playing');
      } catch (e) {
        playing.current = null;
        setMessage(failureText(`Couldn't play ${what.name}.`, e));
      }
    }),
    [begin, engine, halt, load, speedFor],
  );

  const playTake = useCallback((take: Take, from = 0) => playOne(take, from), [playOne]);

  const playScrap = useCallback(
    async (scrap: Scrap) => {
      const st = latest.current.storage;
      if (!scrap.audio || !st) return;
      await playOne({ id: scrap.id, name: 'the recording', duration: scrap.duration, file: scrap.audio, path: st.library.scrapPath(scrap.audio) }, 0);
    },
    [playOne],
  );

  const playClick = useCallback(() => begin(async (gone) => {
    const { song: s, settings: set } = latest.current;
    if (!engine || !s) return setMessage(NO_ENGINE);
    const bpm = s.bpm;
    if (!bpm) return setMessage('Add a tempo to play the click.');
    try {
      await halt();
      if (gone()) return;
      await load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
      if (gone()) return;
      playing.current = { kind: 'click', until: PRACTICE_MINUTES * 60 };
      await engine.setClickVolume(set.clickVolume);
      await speedFor('click');
      await engine.play(0, practiceClicks(bpm, s.beatsPerBar, PRACTICE_MINUTES), []);
      if (gone()) return void (await halt());
      setClicking(true);
      setMode('playing');
    } catch (e) {
      playing.current = null;
      setMessage(failureText("Couldn't play the click.", e));
    }
  }), [begin, engine, halt, load, speedFor]);

  const recordTake = useCallback(() => begin(async (gone) => {
    if (!engine) return setMessage(NO_ENGINE);
    try {
      await halt();
      if (gone() || !(await ensureMicrophone()) || gone()) return;
      await load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
      if (gone()) return;
      target.current = { kind: 'take', from: positionNow.current };
      pendingMarks.current = [];
      await speedFor('record');
      await engine.record(0, [], shouldMonitor(latest.current.settings.monitor, engine.route().output), [], '');
      if (gone()) return void (await halt());
      void activateKeepAwakeAsync('recording');
      setLoud(false);
      setMode('recording');
    } catch (e) {
      target.current = null;
      setMessage(failureText("Couldn't start recording.", e));
    }
  }), [begin, engine, ensureMicrophone, halt, load, speedFor]);

  const recordLayer = useCallback(
    (trackId: string | null, loop?: Section | null) => begin(async (gone) => {
      const { settings: set } = latest.current;
      if (!engine || !latest.current.song) return setMessage(NO_ENGINE);
      try {
        await halt();
        if (gone() || !(await ensureMicrophone()) || gone()) return;
        // Read after the stop: a layer it just saved plays under this one, and the playhead is back where that one started.
        const s = songNow();
        if (!s) return;
        // Drums go on past the end of the song, so a layer that runs on still has a beat under it (src/core/drums.ts).
        const schedule = scheduleOf(loop ? s : drumsRunOn(s));
        await readLevels(s);
        const sound = soundOf(s);
        await load(schedule, sound.mix, sound.songReverb, sound.wholeMix);
        if (gone()) return;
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
          if (gone()) return void (await halt());
          void activateKeepAwakeAsync('recording');
          setRecordingTrack(trackId ?? 'new');
          setLooping(loop);
          setPass(0);
          setLoud(false);
          setMode('recording');
          return;
        }
        const from = positionNow.current;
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
        if (gone()) return void (await halt());
        void activateKeepAwakeAsync('recording');
        setRecordingTrack(trackId ?? 'new');
        setLoud(false);
        setMode('recording');
      } catch (e) {
        target.current = null;
        playing.current = null;
        setMessage(failureText("Couldn't start recording.", e));
      }
    }),
    [begin, engine, ensureMicrophone, halt, load, speedFor],
  );

  const recordPunch = useCallback(
    (trackId: string, range: PunchRange) => begin(async (gone) => {
      const { settings: set } = latest.current;
      if (!engine || !latest.current.song) return setMessage(NO_ENGINE);
      try {
        await halt();
        if (gone() || !(await ensureMicrophone()) || gone()) return;
        const s = songNow();
        if (!s) return;
        const schedule = scheduleOf(s);
        await readLevels(s);
        const sound = soundOf(s);
        await load(schedule, sound.mix, sound.songReverb, sound.wholeMix);
        if (gone()) return;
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
        if (gone()) return void (await halt());
        void activateKeepAwakeAsync('recording');
        setRecordingTrack(trackId);
        setLoud(false);
        setMode('recording');
      } catch (e) {
        target.current = null;
        playing.current = null;
        setMessage(failureText("Couldn't start recording.", e));
      }
    }),
    [begin, engine, ensureMicrophone, halt, load, speedFor],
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
        if (p > loop.start + loopPasses(loop) * loopLength(loop) + 0.3) void halt();
        return;
      }
      // While a take records on its own this is the take's clock (the Takes tab shows it, and the lyrics
      // follow it); the stop puts the song's playhead back where it was.
      if (mode === 'recording' || what?.kind === 'song') setPosition(p);
      const t = target.current;
      if (mode === 'recording' && t?.kind === 'punch' && p > t.range.end + PUNCH_TAIL) void halt();
      if (what?.kind === 'take') setTakePosition(p);
      const { song: s } = latest.current;
      if (mode === 'playing' && what?.kind === 'song' && s && p > songLength(s) + 0.3) void halt();
      if (mode === 'playing' && what?.kind === 'take' && p > what.until + 0.2) void halt();
      if (mode === 'playing' && what?.kind === 'click' && p > what.until) void halt();
    }, 50);
    return () => clearInterval(id);
  }, [engine, mode, halt, setPosition]);

  // A speed or key change reaches the engine while the song or a take plays (never while recording).
  useEffect(() => {
    const what = playing.current;
    if (!engine || mode !== 'playing' || (what?.kind !== 'song' && what?.kind !== 'take')) return;
    const { rate, cents } = playbackSpeed(practice, what.kind);
    void engine.setSpeed(rate, cents);
  }, [engine, mode, practice]);

  // Hear in mono reaches the engine while the song plays, and is let go once it stops, since the engine
  // is the whole app's and nothing else that plays sets it.
  useEffect(() => {
    if (!engine) return;
    if (mode === 'stopped') void engine.setMono(false).catch(() => {});
    else if (mode === 'playing' && playing.current?.kind === 'song') void engine.setMono(mono).catch(() => {});
  }, [engine, mode, mono]);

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
      void halt();
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, [engine, halt]);

  // Leaving the song stops the engine (and saves a recording in progress).
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => () => void stopRef.current(), []);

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
