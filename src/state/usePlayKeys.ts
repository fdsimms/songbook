import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useIsFocused } from 'expo-router';
import { AppState } from 'react-native';
import { instrumentKey, type KeysSound } from '../core/instruments';
import { mixOf } from '../core/timeline';
import { nativeSongReverb } from '../core/songReverb';
import type { Song } from '../core/types';
import { nativeWholeMix } from '../core/wholeMix';
import { closeKeys, openKeys, refreshKeysMix, silent } from './keysSound';
import type { Storage } from './storage';

/**
 * Keeps the live synth open on a Keys track while a keyboard for it is on screen (src/ui/song/PlayKeys.tsx),
 * and closes it when the last one goes. The note editor's Play view can open over the Tracks tab's keyboard,
 * so the synth follows the keyboard opened last, and goes back to the one below when that closes. The
 * Keys track it plays is heard while it's open, muted or not (`useKeysTrack`, src/core/volume.ts `keysTracks`), except
 * where an editor holds it open only to let a tapped note be heard (`KeysHeard`).
 *
 * A Drums track's beat is one of these too (src/state/useDrumPlaying.ts), for the app's drums its beats play on.
 *
 * A keyboard on a screen out of view (ear training or Settings opened over the song) closes the synth, and
 * opens it again when the screen comes back: the engine isn't kept running for keys nobody can see, and
 * whatever the other screen loaded (ear training's sound, a scrap) is replaced by the song again, so the
 * keys go back through the track's effects.
 */

/**
 * Whether the track is heard whatever its mute and solo say while the keyboard is open. `asMixed` leaves both as they
 * are, for a beat or the notes, which stay open the whole time the song is mixed: a tap still sounds while they silence it.
 */
export type KeysHeard = 'always' | 'asMixed';

interface Opened {
  song: Song;
  storage: Storage | null;
  trackId: string;
  sound: KeysSound;
  heard: KeysHeard;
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
  const id = top?.shown && top.heard === 'always' ? top.trackId : null;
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

let opening = false;
const setOpening = (now: boolean) => {
  if (now === opening) return;
  opening = now;
  for (const l of listeners) l();
};

/** Whether an instrument from another app is being opened for the keyboard on top, which can take a few seconds. */
export function useInstrumentOpening(): boolean {
  return useSyncExternalStore(subscribe, () => opening, () => opening);
}

/** Opens the synth for the keyboard on top, or closes it when none is left or its screen is out of view. */
async function apply(): Promise<boolean> {
  const top = open[open.length - 1]?.current;
  if (top?.shown) {
    setOpening(!!top.sound.instrument);
    return openKeys(top.song, top.storage, top.trackId, top.sound, top.heard === 'asMixed').finally(() => setOpening(false));
  }
  await closeKeys();
  return false;
}

let queue: Promise<boolean> = Promise.resolve(false);

/**
 * `apply`, one at a time, each reading the keyboards as they are when it runs: an open still loading the
 * song can't finish after the close that followed it and leave the synth open with no keyboard.
 */
function follow(): Promise<boolean> {
  queue = queue.then(apply, apply);
  return queue;
}

/** Whether the synth is open on what the keyboard on top last asked for, once it has finished opening: false when it couldn't be, or when an instrument couldn't and the keys play a Tinpan sound instead. */
export function keysReady(): Promise<boolean> {
  return queue.catch(() => false);
}

/**
 * Keeps the effects a keyboard plays through as the song has them while it's stopped. It takes its turn after any
 * open still loading, which would otherwise put the older mix back.
 */
export function useKeysMix(song: Song, storage: Storage | null, trackId: string, playing: boolean): void {
  const key = JSON.stringify([mixOf(song, {}), nativeSongReverb(song), nativeWholeMix(song, 'mix')]);
  const sent = useRef(key);
  useEffect(() => {
    if (sent.current === key) return;
    sent.current = key;
    if (playing) return;
    const send = () => refreshKeysMix(song, storage, trackId).then(() => true);
    queue = queue.then(send, send);
    void queue.catch(() => undefined);
    // Only the mix matters here; the song stopping is no reason to send it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** Opens the synth while this keyboard is on screen, and says whether it's the one played from other keys (on top, and in view). */
export function usePlayKeys(song: Song, storage: Storage | null, trackId: string, sound: KeysSound, heard: KeysHeard): boolean {
  const shown = useIsFocused();
  const mine = useRef<Opened>({ song, storage, trackId, sound, heard, shown });
  mine.current = { song, storage, trackId, sound, heard, shown };
  // Its settings too: a preset picked is opened on the keys.
  const key = `${sound.voice};${heard};${heard === 'asMixed' && silent(song, trackId) ? 'silent' : ''};${sound.instrument ? `${sound.instrument.id}|${instrumentKey(sound.instrument)}` : ''}`;

  useEffect(() => {
    open.push(mine);
    changed();
    return () => {
      open.splice(open.indexOf(mine), 1);
      changed();
      void follow().catch(() => undefined);
    };
  }, []);

  // A new track or sound, the screen in view again or out of it, and the app back in front (a call or
  // another app may have stopped the engine).
  useEffect(() => {
    changed();
    if (open[open.length - 1] === mine) void follow().catch(() => undefined);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && open[open.length - 1] === mine) void follow().catch(() => undefined);
    });
    return () => sub.remove();
  }, [trackId, key, shown]);

  return useSyncExternalStore(subscribe, () => playedRef === mine, () => playedRef === mine);
}
