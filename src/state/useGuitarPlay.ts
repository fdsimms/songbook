import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { passPosition, previewSegments } from '../core/cleanPreview';
import { failureText, stoppedMessage } from '../core/failure';
import { clickGridOf } from '../core/grid';
import type { Guitar } from '../core/guitar';
import { BEAT_RUN, beatLoop, beatName, CLICK, renderBeatLoop, sameBeat } from '../core/guitarBeat';
import { newScrap } from '../core/scraps';
import { NO_SONG_REVERB } from '../core/songReverb';
import { AS_RECORDED } from '../core/speed';
import { OUTPUT_RATE } from '../core/synth';
import { practiceClicks } from '../core/timeline';
import { NO_WHOLE_MIX } from '../core/wholeMix';
import { useApp } from './AppState';
import { engineLoaded, engineRuns } from './engineLoad';
import { EngineTakenError, letGoOfEngine, onEngineTaken, ownsEngine, stillOwned, takeEngine } from './engineOwner';
import { guitarIsOn } from './guitar';
import { playsOnAfter } from './output';
import { keepInScraps, loadClips, setSpeedFor, startingFresh, startOne, takeEngineClean } from './playback';
import { noteRecording } from './recoveryNote';
import { writeAudio } from './samples';
import { recordedScrap, rereadScraps } from './useScraps';
import { useStartGate } from './useStartGate';
import { NO_ENGINE } from './useTransport';

/**
 * What the Guitar tab's Play and Record do: the click or a beat to play along to, and what's played recorded into Scraps with its
 * sound. Both are on the engine the songs play on, so a song started takes over from either; the guitar itself is on an engine of
 * its own (src/state/guitar.ts) and is heard whatever happens here. Record goes over the beat without stopping it, and Stop ends both.
 */

/** How long after the last tempo or beat change to wait before what's playing follows, so holding a stepper's button starts it once. */
const SETTLE_MS = 250;

const ACTIVITY = 'guitar-recording';

export interface GuitarPlay {
  available: boolean;
  /** Whether the click or the beat is playing. */
  playing: boolean;
  recording: boolean;
  /** What was tapped and hasn't begun yet. */
  starting: 'beat' | 'recording' | null;
  /** Whether the recording that just stopped is still being saved. */
  saving: boolean;
  /** Seconds recorded. */
  recorded: number;
  message: string | null;
  clearMessage(): void;
  /** Counts the recordings saved, for saying so. */
  savedCount: number;
  play(): Promise<void>;
  record(): Promise<void>;
  /** Stops the beat, and a recording with it. */
  stop(): Promise<void>;
}

export function useGuitarPlay(guitar: Guitar | null, shown: boolean): GuitarPlay {
  const engine = SongAudio;
  const { storage, settings } = useApp();
  const owner = useRef({}).current;
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recorded, setRecorded] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const { gate, begin, starting } = useStartGate<'beat' | 'recording'>();
  const latest = useRef({ guitar, storage, settings, playing, recording });
  latest.current = { guitar, storage, settings, playing, recording };
  /** The beats rendered this session, by beat and tempo. */
  const files = useRef(new Map<string, { path: string; seconds: number }>()).current;
  /** What's playing: how long one time round is (0 for the click, which has none), and its tempo. */
  const heard = useRef({ round: 0, bpm: 0 });
  /** Whether the recording going is this hook's to save, from before the engine starts it. */
  const mine = useRef(false);
  /** When the recording began, on the engine's clock. */
  const from = useRef(0);
  const stopping = useRef<Promise<void> | null>(null);

  /** Starts the beat picked, `at` seconds in. */
  const start = useCallback(
    async (at: number, gone: () => boolean) => {
      const { guitar: g, storage: st, settings: set } = latest.current;
      const bpm = g?.song.bpm;
      if (!engine || !g || !bpm) return;
      if (g.beat === CLICK) {
        await takeEngineClean(engine, owner, st);
        await startingFresh(engine, owner, async () => {
          await loadClips(engine, () => stillOwned(owner), g.song, st, [], [], NO_SONG_REVERB, NO_WHOLE_MIX);
          engineRuns(null);
          await engine.setClickVolume(set.clickVolume);
          await setSpeedFor(engine, AS_RECORDED, false, 'click');
          stillOwned(owner);
          await engine.play(at, practiceClicks(clickGridOf(g.song), BEAT_RUN / 60), []);
        });
        heard.current = { round: 0, bpm };
        return;
      }
      const key = `${g.beat} ${bpm}`;
      let file = files.get(key);
      if (!file) {
        const loop = beatLoop(g.beat, g.song);
        if (!loop) return;
        const steps = renderBeatLoop(loop);
        let step = steps.next();
        while (!step.done) {
          // Lets a tap or a frame through between pieces.
          await new Promise((r) => setTimeout(r, 0));
          if (gone()) return;
          step = steps.next();
        }
        file = { path: await writeAudio(step.value, OUTPUT_RATE), seconds: loop.frames / OUTPUT_RATE };
        files.set(key, file);
      }
      if (gone()) return;
      const name = beatName(g.beat);
      const take = { id: 'guitar-beat', name, duration: file.seconds, file: file.path, path: file.path, label: name };
      await startOne(engine, owner, { song: null, storage: st, practice: AS_RECORDED }, take, passPosition(at, file.seconds), previewSegments(file.seconds));
      heard.current = { round: file.seconds, bpm };
    },
    [engine, files, owner],
  );

  /** Stops whatever of this is running and saves what was recorded. */
  const halt = useCallback((): Promise<void> => {
    if (stopping.current) return stopping.current;
    const run = (async () => {
      if (!engine) return;
      const saves = mine.current;
      mine.current = false;
      try {
        const result = ownsEngine(owner) || saves ? await engine.stop() : null;
        setPlaying(false);
        setRecording(false);
        deactivateKeepAwake(ACTIVITY);
        const st = latest.current.storage;
        if (!result || !st) return;
        setSaving(true);
        if (saves) {
          await st.library.saveScrap(await recordedScrap(st, newScrap('', [], new Date()), result), null);
          setSavedCount((n) => n + 1);
        } else await keepInScraps(st, result);
        rereadScraps();
      } catch (e) {
        setMessage(failureText("Couldn't save the recording.", e));
      } finally {
        setSaving(false);
      }
    })().finally(() => {
      stopping.current = null;
    });
    stopping.current = run;
    return run;
  }, [engine, owner]);

  const stop = useCallback(async () => {
    if (gate.starting()) await gate.cancel();
    await halt();
  }, [gate, halt]);

  const play = useCallback(
    () =>
      begin('beat', async (gone) => {
        if (!engine) return setMessage(NO_ENGINE);
        setMessage(null);
        try {
          await start(0, gone);
          if (gone()) return void (ownsEngine(owner) && (await halt()));
          setPlaying(true);
        } catch (e) {
          if (!(e instanceof EngineTakenError)) setMessage(failureText(latest.current.guitar?.beat === CLICK ? "Couldn't play the click." : "Couldn't play the beat.", e));
        }
      }),
    [begin, engine, halt, owner, start],
  );

  const record = useCallback(
    () =>
      begin('recording', async (gone) => {
        if (!engine) return setMessage(NO_ENGINE);
        if (!guitarIsOn()) return;
        setMessage(null);
        try {
          let path: string | null;
          if (latest.current.playing && ownsEngine(owner)) {
            mine.current = true;
            // One the microphone is on: the guitar's own engine, which the beat doesn't have to stop for.
            path = (await engine.recordLive(false, '', [], false)).path;
            from.current = engine.position();
          } else {
            await takeEngineClean(engine, owner, latest.current.storage);
            if (gone()) return;
            path = await startingFresh(engine, owner, async () => {
              takeEngine(owner);
              engineLoaded(null);
              await engine.load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
              await engine.setSpeed(1, 0);
              if (gone()) return null;
              stillOwned(owner);
              mine.current = true;
              return engine.record(0, [], false, [], '', false);
            });
            from.current = 0;
          }
          if (path === null) return;
          void noteRecording(latest.current.storage, path, { kind: 'scraps' });
          if (gone()) return void (await halt());
          setRecorded(0);
          setRecording(true);
          void activateKeepAwakeAsync(ACTIVITY);
        } catch (e) {
          mine.current = false;
          if (!(e instanceof EngineTakenError)) setMessage(failureText("Couldn't start recording.", e));
        }
      }),
    [begin, engine, halt, owner],
  );

  // The time recorded, and the beat started again once the engine has played all it was given.
  useEffect(() => {
    if (!engine || (!playing && !recording)) return;
    const timer = setInterval(() => {
      const at = engine.position();
      if (recording) setRecorded(Math.max(0, at - from.current));
      else if (at >= BEAT_RUN) void play();
    }, 100);
    return () => clearInterval(timer);
  }, [engine, playing, recording, play]);

  // The engine stopped by itself: a call, the interface unplugged. The beat plays on over a speaker that was picked or plugged in.
  useEffect(() => {
    if (!engine || (!playing && !recording)) return;
    const sub = engine.addListener('onStopped', (e) => {
      if (!ownsEngine(owner)) return;
      if (latest.current.recording) {
        setMessage(stoppedMessage(e.reason, true));
        void halt();
      } else if (playsOnAfter(e)) void begin('beat', (gone) => start(engine.position(), gone).catch(() => setPlaying(false)));
      else setPlaying(false);
    });
    return () => sub.remove();
  }, [begin, engine, halt, owner, playing, recording, start]);

  // Another beat or tempo while it plays: on from the same beat. Not while recording, when neither can be changed.
  const beat = guitar?.beat;
  const bpm = guitar?.song.bpm ?? 0;
  const was = useRef({ beat, bpm });
  useEffect(() => {
    if (was.current.beat === beat && was.current.bpm === bpm) return;
    was.current = { beat, bpm };
    if (!engine || !latest.current.playing) return;
    const timer = setTimeout(() => {
      if (!latest.current.playing || latest.current.recording || !ownsEngine(owner)) return;
      void begin('beat', async (gone) => {
        try {
          await start(sameBeat(engine.position(), heard.current.bpm, bpm), gone);
        } catch (e) {
          setPlaying(false);
          if (!(e instanceof EngineTakenError)) setMessage(failureText("Couldn't play the beat.", e));
        }
      });
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [beat, begin, bpm, engine, owner, start]);

  // A song, a scrap or a drill was started: what was recorded is asked for here, ahead of its first step, which stops the engine.
  useEffect(
    () =>
      onEngineTaken(owner, () => {
        if (gate.starting()) void gate.cancel();
        setPlaying(false);
        if (!mine.current) return;
        setMessage(stoppedMessage('taken', true));
        void halt();
      }),
    [gate, halt, owner],
  );

  // Leaving the tab stops the beat, which nothing on another one could. A recording goes on, as one on the Scraps tab does.
  useEffect(() => {
    if (shown || latest.current.recording || !latest.current.playing) return;
    void stop();
  }, [shown, stop]);

  useEffect(
    () => () => {
      if (gate.starting()) void gate.cancel();
      if (latest.current.playing || latest.current.recording) void halt();
      letGoOfEngine(owner);
    },
    [gate, halt, owner],
  );

  return { available: !!engine, playing, recording, starting, saving, recorded, message, clearMessage: () => setMessage(null), savedCount, play, record, stop };
}
