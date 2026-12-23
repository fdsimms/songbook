import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useIsFocused } from 'expo-router';
import { AppState } from 'react-native';
import type { SynthVoice } from '../core/synth';
import type { Song } from '../core/types';
import { closeKeys, openKeys } from './keysSound';
import type { Storage } from './storage';

/**
 * Keeps the live synth open on a Keys track while a keyboard for it is on screen (src/ui/song/PlayKeys.tsx),
 * and closes it when the last one goes. The note editor's Play view can open over the Tracks tab's keyboard,
 * so the synth follows the keyboard opened last, and goes back to the one below when that closes. The
 * track it plays is heard while it's open, muted or not (`useKeysTrack`, src/core/volume.ts `keysTracks`).
 *
 * A keyboard on a screen out of view (ear training or Settings opened over the song) closes the synth, and
 * opens it again when the screen comes back: the engine isn't kept running for keys nobody can see, and
 * whatever the other screen loaded (ear training's sound, a scrap) is replaced by the song again, so the
 * keys go back through the track's effects.
 */

interface Opened {
  song: Song;
  storage: Storage | null;
  trackId: string;
  voice: SynthVoice;
  /** Whether the keyboard's screen is in view. */
  shown: boolean;
}

const open: { current: Opened }[] = [];

let heardTrack: string | null = null;
/** The keyboard on top, while its screen is in view: the one a computer keyboard and a MIDI keyboard play. */
let playedRef: { current: Opened } | null = null;
const listeners = new Set<() => void>();

/** Tells `useKeysTrack` when the keyboard on top plays another track, or none is left. */
function changed(): void {
  const top = open[open.length - 1]?.current;
  const id = top?.shown ? top.trackId : null;
  const played = top?.shown ? open[open.length - 1] : null;
  if (id === heardTrack && played === playedRef) return;
  heardTrack = id;
  playedRef = played;
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The track an open keyboard plays, heard whatever its mute and solo say (src/state/useTransport.ts); null with none open. */
export function useKeysTrack(): string | null {
  return useSyncExternalStore(subscribe, () => heardTrack, () => heardTrack);
}

/** Opens the synth for the keyboard on top, or closes it when none is left or its screen is out of view. */
async function apply(): Promise<void> {
  const top = open[open.length - 1]?.current;
  if (top?.shown) await openKeys(top.song, top.storage, top.trackId, top.voice);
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

/** Whether the synth is open on what the keyboard on top last asked for, once it has finished opening: false when it couldn't be. */
export function keysReady(): Promise<boolean> {
  return queue.then(
    () => true,
    () => false,
  );
}

/** Opens the synth while this keyboard is on screen, and says whether it's the one played from other keys (on top, and in view). */
export function usePlayKeys(song: Song, storage: Storage | null, trackId: string, voice: SynthVoice): boolean {
  const shown = useIsFocused();
  const mine = useRef<Opened>({ song, storage, trackId, voice, shown });
  mine.current = { song, storage, trackId, voice, shown };

  useEffect(() => {
    open.push(mine);
    changed();
    return () => {
      open.splice(open.indexOf(mine), 1);
      changed();
      void follow().catch(() => undefined);
    };
  }, []);

  // A new track or voice, the screen in view again or out of it, and the app back in front (a call or
  // another app may have stopped the engine).
  useEffect(() => {
    changed();
    if (open[open.length - 1] === mine) void follow().catch(() => undefined);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && open[open.length - 1] === mine) void follow().catch(() => undefined);
    });
    return () => sub.remove();
  }, [trackId, voice, shown]);

  return useSyncExternalStore(subscribe, () => playedRef === mine, () => playedRef === mine);
}
