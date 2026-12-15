import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { SynthVoice } from '../core/synth';
import type { Song } from '../core/types';
import { closeKeys, openKeys } from './keysSound';
import type { Storage } from './storage';

/**
 * Keeps the live synth open on a Keys track while a keyboard for it is on screen (src/ui/song/PlayKeys.tsx),
 * and closes it when the last one goes. The note editor's Play view can open over the Tracks tab's keyboard,
 * so the synth follows the keyboard opened last, and goes back to the one below when that closes.
 */

interface Opened {
  song: Song;
  storage: Storage | null;
  trackId: string;
  voice: SynthVoice;
}

const open: { current: Opened }[] = [];

/** Opens the synth for the keyboard on top, or closes it when none is left. */
async function apply(): Promise<void> {
  const top = open[open.length - 1]?.current;
  if (top) await openKeys(top.song, top.storage, top.trackId, top.voice);
  else await closeKeys();
}

let queue: Promise<void> = Promise.resolve();

/**
 * `apply`, one at a time, each reading the keyboards as they are when it runs: an open still loading the
 * song can't finish after the close that followed it and leave the synth open with no keyboard.
 */
function follow(): Promise<void> {
  queue = queue.then(apply, apply);
  return queue;
}

export function usePlayKeys(song: Song, storage: Storage | null, trackId: string, voice: SynthVoice): void {
  const mine = useRef<Opened>({ song, storage, trackId, voice });
  mine.current = { song, storage, trackId, voice };

  useEffect(() => {
    open.push(mine);
    return () => {
      open.splice(open.indexOf(mine), 1);
      void follow().catch(() => undefined);
    };
  }, []);

  // A new track or voice, and the app back in front (a call or another app may have stopped the engine).
  useEffect(() => {
    if (open[open.length - 1] === mine) void follow().catch(() => undefined);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && open[open.length - 1] === mine) void follow().catch(() => undefined);
    });
    return () => sub.remove();
  }, [trackId, voice]);
}
