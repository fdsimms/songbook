import { useSyncExternalStore } from 'react';
import { AppleMusic } from '../../modules/apple-music';
import { IN_SETTINGS_APP } from '../core/failure';
import { parseSearch, searchUrl } from '../core/original';
import type { OriginalRecording } from '../core/types';

/**
 * A cover's original on Apple Music (src/core/original.ts). Two network paths, both behind
 * Settings, Apple Music, which ships off: finding the song (Apple's public iTunes Search, which needs
 * no account) and playing it (MusicKit, which needs the person's Apple Music subscription). The screens
 * ask `ensure` before either, so a request is only ever sent after a tap on a thing that says so.
 */

/** Whether this build can play from Apple Music (not the web preview, nor a build made before the module). */
export const canPlayOriginal = !!AppleMusic;

/** How long a search waits before giving up, in milliseconds. */
const SEARCH_TIMEOUT = 10_000;

/** Songs matching `term` on Apple Music, best match first. Throws when Apple can't be reached. */
export async function searchOriginals(term: string): Promise<OriginalRecording[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT);
  try {
    const response = await fetch(searchUrl(term), { signal: controller.signal });
    if (!response.ok) throw new Error('Apple Music is not answering right now. Try again in a moment.');
    return parseSearch(await response.json());
  } catch (e) {
    if (controller.signal.aborted) throw new Error('Apple Music took too long to answer. Check the connection and try again.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** The original that's playing or paused in the app's player, and where it is. Null when none has been started. */
export interface OriginalPlayback {
  original: OriginalRecording;
  /** The song it belongs to, to show on its bar and open from it. */
  songId: string;
  playing: boolean;
  position: number;
  duration: number;
}

let current: OriginalPlayback | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function set(next: OriginalPlayback | null) {
  current = next;
  if (next && !timer) timer = setInterval(poll, 500);
  if (!next && timer) {
    clearInterval(timer);
    timer = null;
  }
  for (const l of listeners) l();
}

function poll() {
  if (!AppleMusic || !current) return;
  const s = AppleMusic.playerState();
  // Another app took the player over, or its queue ended and was cleared: the bar has nothing to show.
  if (s.songId !== current.original.id) {
    set(null);
    return;
  }
  if (s.playing !== current.playing || Math.abs(s.position - current.position) >= 0.5 || s.duration !== current.duration) {
    set({ ...current, playing: s.playing, position: s.position, duration: s.duration });
  }
}

/** The playing original, for the bar under every screen. */
export function useOriginalPlayback(): OriginalPlayback | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

/** What a screen says when Apple Music has been refused. */
export const NO_APPLE_MUSIC = `Tinpan can't use Apple Music. ${IN_SETTINGS_APP}`;

/**
 * Plays the original, asking iOS for permission the first time. A song already playing is replaced.
 * Throws with the reason when it can't: not allowed, no subscription, not in Apple's catalog.
 */
export async function playOriginal(original: OriginalRecording, songId: string): Promise<void> {
  if (!AppleMusic) throw new Error('Playing from Apple Music works in the iPhone and Mac app.');
  if (AppleMusic.status() !== 'authorized') {
    const status = await AppleMusic.authorize();
    if (status !== 'authorized') throw new Error(NO_APPLE_MUSIC);
  }
  await AppleMusic.playSong(original.id);
  set({ original, songId, playing: true, position: 0, duration: 0 });
}

export async function resumeOriginal(): Promise<void> {
  if (!AppleMusic || !current) return;
  await AppleMusic.resume();
  set({ ...current, playing: true });
}

export function pauseOriginal(): void {
  if (!AppleMusic || !current) return;
  AppleMusic.pause();
  set({ ...current, playing: false });
}

export function seekOriginal(seconds: number): void {
  if (!AppleMusic || !current) return;
  AppleMusic.seek(seconds);
  set({ ...current, position: seconds });
}

export function stopOriginal(): void {
  AppleMusic?.stop();
  set(null);
}
