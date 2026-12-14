import { useSyncExternalStore } from 'react';
import { SongAudio, type RemoteCommand } from '../../modules/song-audio';
import { nowPlayingInfo, seekTarget, type NowPlayingInfo, type Playing } from '../core/nowPlaying';
import { initialOf, songColorOf, type SongColorKey } from '../core/songColor';
import { playbackSpeed, type Practice } from '../core/speed';
import { songLength } from '../core/timeline';
import type { Song } from '../core/types';

/**
 * What is playing, for the lock screen, Control Center and AirPods (modules/song-audio's
 * `setNowPlaying`) and for the bar that shows a song still playing after its screen was closed
 * (src/ui/NowPlayingBar.tsx). One owner at a time shows here: the song screen's transport while it plays
 * the song or a take (src/state/useTransport.ts), or the player that carries the song on once that
 * screen is closed (src/state/carried.ts). The owner decides what each button does; this only passes
 * the presses on. Nothing shows while recording, where a stray Pause would cut a take short.
 */

/** What a lock screen button does, carried out by whoever is showing. */
export interface PlaybackControls {
  /** Where in the song or take it is now (or was paused), for Back and Forward to jump from. */
  at(): number;
  pause(): Promise<void>;
  play(): Promise<void>;
  /** Moves the playhead to `to` seconds into the song or take (`seekTarget` already applied). */
  seek(to: number): Promise<void>;
  stop(): Promise<void>;
}

export interface NowPlaying {
  songId: string;
  color: SongColorKey;
  /** What the lock screen shows, `at` and `playing` included. */
  info: NowPlayingInfo;
  /** Whether it goes on after its song screen was closed, which is when the bar shows. */
  carried: boolean;
}

let current: { owner: object; controls: PlaybackControls; state: NowPlaying } | null = null;
const listeners = new Set<() => void>();
let listening = false;

function notify(): void {
  for (const l of listeners) l();
}

function toNative(state: NowPlaying | null): void {
  const engine = SongAudio;
  if (!engine) return;
  void (state ? engine.setNowPlaying(state.info) : engine.clearNowPlaying()).catch(() => {});
}

/** The lock screen's buttons, passed to whoever is showing. */
function listen(): void {
  const engine = SongAudio;
  if (listening || !engine) return;
  listening = true;
  engine.addListener('onRemote', (e: RemoteCommand) => {
    const now = current;
    if (!now) return;
    const { controls, state } = now;
    const playing = state.info.playing;
    if (e.command === 'play' || (e.command === 'toggle' && !playing)) void controls.play();
    else if (e.command === 'pause' || e.command === 'toggle') void controls.pause();
    else if (e.command === 'skip') void controls.seek(seekTarget(controls.at() + e.by, state.info.length));
    else if (e.command === 'seek') void controls.seek(seekTarget(e.to, state.info.length));
  });
}

/** The state for `song` playing `what`, as the lock screen and the bar show it. */
export function nowPlayingOf(args: { song: Song; what: Playing; label?: string; at: number; playing: boolean; practice: Practice; carried: boolean }): NowPlaying {
  const { song, what } = args;
  const color = songColorOf(song);
  const kind = what.kind === 'take' ? 'take' : 'song';
  return {
    songId: song.id,
    color: color.key,
    carried: args.carried,
    info: nowPlayingInfo({
      title: song.title,
      color: color.light,
      letter: initialOf(song.title),
      what,
      takeName: args.label,
      at: args.at,
      length: what.kind === 'song' ? songLength(song) : what.until,
      speed: playbackSpeed(args.practice, kind).rate,
      playing: args.playing,
    }),
  };
}

/** Shows `state` for `owner`, in place of whatever showed before. */
export function showNowPlaying(owner: object, controls: PlaybackControls, state: NowPlaying): void {
  listen();
  current = { owner, controls, state };
  toNative(state);
  notify();
}

/**
 * Changes what `owner` shows, if it is what shows. The lock screen moves its clock on by itself, so it
 * only needs telling (`native`) when playing starts, stops or jumps; the bar is told every time.
 */
export function updateNowPlaying(owner: object, info: Partial<NowPlayingInfo>, native: boolean): void {
  if (current?.owner !== owner) return;
  current = { ...current, state: { ...current.state, info: { ...current.state.info, ...info } } };
  if (native) toNative(current.state);
  notify();
}

/** Takes `owner`'s away, if it is what shows. */
export function clearNowPlaying(owner: object): void {
  if (current?.owner !== owner) return;
  current = null;
  toNative(null);
  notify();
}

/** Whether `owner` is what shows. */
export function showsNowPlaying(owner: object): boolean {
  return current?.owner === owner;
}

/** The buttons of whatever shows, for the bar. */
export function nowPlayingControls(): PlaybackControls | null {
  return current?.controls ?? null;
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

const snapshot = () => current?.state ?? null;

/** What is playing now, for the bar. */
export function useNowPlaying(): NowPlaying | null {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
