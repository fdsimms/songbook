import { useEffect, useRef, useState } from 'react';
import { justPlayed, KeysCapture, type KeyMoment } from '../core/keysCapture';
import { KeysRecording, type Recorded, type SongClock } from '../core/keysRecording';
import { editNotes, sortNotes } from '../core/noteTrack';
import type { Change } from './useSong';

/**
 * Recording what's played on a Keys track's keyboard (src/ui/song/PlayKeys.tsx) as notes, while the song
 * plays (src/core/keysRecording.ts decides where each note goes), past its end too. Record plays the song from the playhead
 * after a count-in, or records over it at once when it's already playing; Stop, or the song stopping,
 * adds what was played to the track's notes in one change, so one Undo takes it all back off.
 *
 * With Record off, what's played is remembered all the same (src/core/keysCapture.ts), and Keep adds the
 * last run of it to the track as if Record had been on, again in one change.
 */

/** The song's playback, as the keyboard records along with it. */
export interface KeysPlayback {
  /** Whether the song can play here (the engine is there). */
  available: boolean;
  /** Whether the song is playing. */
  playing: boolean;
  /** The playhead, where Keep puts what was played with the song stopped. */
  playhead: number;
  /** src/state/useTransport.ts `songClock`. */
  clock(): SongClock | null;
  /** Plays the song from the playhead, after the count-in, going on past its end until it's stopped. */
  start(): void;
  /** src/state/useTransport.ts `runOn`. */
  runOn(open: boolean): void;
  stop(): void;
}

export interface RecordKeys {
  recording: boolean;
  /** What the last recording or Keep left to say: what it added, or notes it couldn't keep. */
  told: string | null;
  /** How many notes Keep would add: the last run played with Record off. */
  keepable: number;
  /** Adds the last run played with Record off to the track's notes. */
  keep(): void;
  start(): void;
  /** Ends the recording, keeping what was played, and stops the song. */
  stop(): void;
  /**
   * A key going down, coming up, or the sustain pedal, at song time `at` where the engine stamped it (a MIDI
   * keyboard's, src/state/midiKeys.ts) and at the clock read now where it's null (a touch or a typed letter).
   */
  down(pitch: number, velocity: number, at: number | null): void;
  up(pitch: number, at: number | null): void;
  pedal(down: boolean, at: number | null): void;
}

/** An open keyboard, for the transport's Record to work (src/core/arming.ts): it records what's played as notes, in place of the microphone. */
export type KeysRecorder = Pick<RecordKeys, 'recording' | 'start' | 'stop'> & { trackId: string };

export function useRecordKeys(playback: KeysPlayback | null, trackId: string, change: Change): RecordKeys {
  const take = useRef<KeysRecording | null>(null);
  const [recording, setRecording] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  // The clock as last read, for the end of a recording the song stopped by itself (the engine reads none then).
  const last = useRef<SongClock | null>(null);
  const heardPlaying = useRef(false);
  // The sustain pedal as last heard, recording or not, so a recording started with it down holds notes.
  const pedalDown = useRef(false);
  const capture = useRef<KeysCapture | null>(null);
  capture.current ??= new KeysCapture();
  const [keepable, setKeepable] = useState(0);
  const latest = useRef({ playback, trackId, change });
  latest.current = { playback, trackId, change };

  const read = (): SongClock | null => {
    const c = latest.current.playback?.clock() ?? null;
    if (c) last.current = c;
    return c;
  };

  /** The clock for a key: the time it was stamped with, in the stretch going round now. */
  const clockFor = (at: number | null): SongClock | null => {
    if (!take.current) return null;
    const now = read();
    if (at === null) return now;
    return { at, loop: now?.loop ?? last.current?.loop ?? null };
  };

  /** When a key was read, for Keep: song time where the song plays (`at` where the engine stamped it), and the wall clock. */
  const moment = (at: number | null): KeyMoment => {
    const now = latest.current.playback?.clock() ?? null;
    return { song: now && at !== null ? { at, loop: now.loop } : now, wall: Date.now() / 1000 };
  };
  const captured = () => setKeepable(capture.current?.played ?? 0);

  /** Adds notes made to the track in one change, and says what couldn't be kept. */
  const add = (made: Recorded, kept: boolean) => {
    const { trackId: id, change: apply } = latest.current;
    if (made.notes.length > 0) apply((s) => editNotes(s, id, (ns) => sortNotes([...ns, ...made.notes]), new Date()));
    const n = made.notes.length;
    const added = !kept || n === 0 ? null : `Added ${justPlayed(n)}.`;
    const early =
      made.early === 0
        ? null
        : made.early === 1
          ? "1 note played before the song's start wasn't kept."
          : `${made.early} notes played before the song's start weren't kept.`;
    setTold([added, early].filter(Boolean).join(' ') || null);
  };

  const finish = () => {
    const r = take.current;
    if (!r) return;
    take.current = null;
    setRecording(false);
    latest.current.playback?.runOn(false);
    const end = read()?.at ?? last.current?.at ?? 0;
    add(r.notes(end, new Date()), false);
  };

  // The song starting begins a new run for Keep.
  useEffect(() => {
    if (playback?.playing) capture.current?.songStarted();
  }, [playback?.playing]);

  // The song stopping (its end, or Stop elsewhere) ends the recording, once it has been heard playing.
  useEffect(() => {
    if (!recording) return;
    if (playback?.playing) heardPlaying.current = true;
    else if (heardPlaying.current) finish();
  }, [recording, playback?.playing]);

  // Reads the clock while recording, so a recording the song ended knows where it ended.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(read, 100);
    return () => clearInterval(id);
  }, [recording]);

  // Closing the keyboard keeps what was played.
  useEffect(() => () => finish(), []);

  return {
    recording,
    told,
    start: () => {
      const p = latest.current.playback;
      if (!p?.available || take.current) return;
      take.current = new KeysRecording(pedalDown.current);
      // What's played from here is written down by the recording, so Keep has nothing of its own.
      capture.current?.clear();
      setKeepable(0);
      last.current = null;
      heardPlaying.current = p.playing;
      setTold(null);
      setRecording(true);
      if (p.playing) p.runOn(true);
      else p.start();
    },
    stop: () => {
      finish();
      latest.current.playback?.stop();
    },
    keepable,
    keep: () => {
      const made = capture.current?.keep(moment(null), latest.current.playback?.playhead ?? 0, new Date());
      captured();
      if (made) add(made, true);
    },
    down: (pitch, velocity, at) => {
      if (!take.current) {
        capture.current?.down(pitch, velocity, moment(at));
        return captured();
      }
      const c = clockFor(at);
      if (c) take.current.down(pitch, velocity, c);
    },
    up: (pitch, at) => {
      if (!take.current) return capture.current?.up(pitch, moment(at));
      const c = clockFor(at);
      if (c) take.current.up(pitch, c);
    },
    pedal: (down, at) => {
      pedalDown.current = down;
      // Heard by Keep while recording too, so a run after the recording knows where the pedal is.
      capture.current?.pedal(down, moment(at));
      if (!take.current) return;
      const c = clockFor(at);
      if (c) take.current.pedal(down, c);
    },
  };
}
