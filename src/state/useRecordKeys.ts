import { useEffect, useRef, useState } from 'react';
import { KeysRecording, type SongClock } from '../core/keysRecording';
import { editNotes, sortNotes } from '../core/noteTrack';
import type { Change } from './useSong';

/**
 * Recording what's played on a Keys track's keyboard (src/ui/song/PlayKeys.tsx) as notes, while the song
 * plays (src/core/keysRecording.ts decides where each note goes). Record plays the song from the playhead
 * after a count-in, or records over it at once when it's already playing; Stop, or the song stopping,
 * adds what was played to the track's notes in one change, so one Undo takes it all back off.
 */

/** The song's playback, as the keyboard records along with it. */
export interface KeysPlayback {
  /** Whether the song can play here (the engine is there). */
  available: boolean;
  /** Whether the song is playing. */
  playing: boolean;
  /** src/state/useTransport.ts `songClock`. */
  clock(): SongClock | null;
  /** Plays the song from the playhead, after the count-in. */
  start(): void;
  stop(): void;
}

export interface RecordKeys {
  recording: boolean;
  /** What the last recording left to say: notes it couldn't keep. */
  told: string | null;
  start(): void;
  /** Ends the recording, keeping what was played, and stops the song. */
  stop(): void;
  down(pitch: number, velocity: number): void;
  up(pitch: number): void;
}

export function useRecordKeys(playback: KeysPlayback | null, trackId: string, change: Change): RecordKeys {
  const take = useRef<KeysRecording | null>(null);
  const [recording, setRecording] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  // The clock as last read, for the end of a recording the song stopped by itself (the engine reads none then).
  const last = useRef<SongClock | null>(null);
  const heardPlaying = useRef(false);
  const latest = useRef({ playback, trackId, change });
  latest.current = { playback, trackId, change };

  const read = (): SongClock | null => {
    const c = latest.current.playback?.clock() ?? null;
    if (c) last.current = c;
    return c;
  };

  const finish = () => {
    const r = take.current;
    if (!r) return;
    take.current = null;
    setRecording(false);
    const end = read()?.at ?? last.current?.at ?? 0;
    const made = r.notes(end, new Date());
    const { trackId: id, change: apply } = latest.current;
    if (made.notes.length > 0) apply((s) => editNotes(s, id, (ns) => sortNotes([...ns, ...made.notes]), new Date()));
    setTold(
      made.early === 0
        ? null
        : made.early === 1
          ? "1 note played before the song's start wasn't kept."
          : `${made.early} notes played before the song's start weren't kept.`,
    );
  };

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
      take.current = new KeysRecording();
      last.current = null;
      heardPlaying.current = p.playing;
      setTold(null);
      setRecording(true);
      if (!p.playing) p.start();
    },
    stop: () => {
      finish();
      latest.current.playback?.stop();
    },
    down: (pitch, velocity) => {
      const c = take.current && read();
      if (c) take.current?.down(pitch, velocity, c);
    },
    up: (pitch) => {
      const c = take.current && read();
      if (c) take.current?.up(pitch, c);
    },
  };
}
