import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { newId } from '../core/id';
import { INSTRUMENT_KNEE, instrumentEvents } from '../core/instruments';
import { SOFT_TOP } from '../core/noteSound';
import { samePlugin } from '../core/plugins';
import type { NativeBeat } from '../core/songBeat';
import { OUTPUT_RATE } from '../core/synth';
import type { Note, TrackPlugin } from '../core/types';
import { enginePlugin } from './plugins';
import type { Storage } from './storage';

/**
 * A Keys track's notes, or a Drums track's beats, played through an instrument from another app into a file, by the
 * engine (src/core/instruments.ts says what it's sent), for useNoteSound.ts or useDrums.ts to put on the track.
 */

/** Whether the instrument is on this device. Asked of iOS each time, which waits a moment for its list just after the app opens. */
export async function instrumentInstalled(instrument: TrackPlugin): Promise<boolean> {
  return (await SongAudio?.installedPlugins())?.some((p) => samePlugin(p, instrument)) ?? false;
}

/** How often `stopped` is asked while the engine works. */
const LOOK_MS = 200;

/** The temporary file the notes were played into, or null when `stopped` said to give up. */
export async function renderInstrument(
  songId: string,
  storage: Storage,
  sound: { instrument: TrackPlugin; notes: readonly Note[]; seconds: number; beat: NativeBeat | null },
  stopped: () => boolean,
  progress: (done: number) => void,
): Promise<string | null> {
  const engine = SongAudio;
  if (!engine) return null;
  const native = enginePlugin(songId, sound.instrument, storage);
  // The engine plays it as it starts when it can't read its settings, which would be kept as the track's sound.
  if (native.state) await storage.ensureDownloaded(native.state);
  if (stopped()) return null;
  const id = newId();
  const heard = engine.addListener('onInstrument', (e) => e.id === id && progress(e.done));
  const look = setInterval(() => {
    if (!stopped()) return;
    clearInterval(look);
    engine.cancelInstrument(id);
  }, LOOK_MS);
  try {
    return await engine.renderInstrument(id, native, instrumentEvents(sound.notes), { seconds: sound.seconds, rate: OUTPUT_RATE, knee: INSTRUMENT_KNEE, top: SOFT_TOP, beat: sound.beat });
  } finally {
    clearInterval(look);
    heard.remove();
  }
}

/**
 * For making a track's sound on an instrument this device hasn't got: `waitFor` says one is wanted, and `looks` goes
 * up when the app comes back to the front after that, since that's how one just installed is found.
 */
export function useWaitingInstrument(): { looks: number; waitFor: (waiting: boolean) => void } {
  const waiting = useRef(false);
  const [looks, setLooks] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && waiting.current) setLooks((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
  const waitFor = useCallback((now: boolean) => {
    waiting.current = now;
  }, []);
  return { looks, waitFor };
}
