import type { Href } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { SongAudio, type RemoteCommand } from '../../modules/song-audio';
import { nowPlayingInfo, seekTarget, type NowPlayingInfo, type Playing } from '../core/nowPlaying';
import { initialOf, SONG_COLORS, songColorOf, type SongColorKey } from '../core/songColor';

/**
 * What is playing, for the lock screen, Control Center and AirPods (modules/song-audio's
 * `setNowPlaying`) and for the bar that shows a song still playing after its screen was closed
 * (src/ui/NowPlayingBar.tsx). One owner at a time shows here: the song screen's transport while it plays
 * the song or a take (src/state/useTransport.ts), the player of one recording on the song list and in
 * Scraps (src/state/useFilePlayer.ts), or the player that carries either on once its screen is closed
 * (src/state/carried.ts). The owner decides what each button does; this only passes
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

/** Where what is playing comes from: what the bar opens, and what takes it back (`takeBack`). */
export interface NowPlayingSource {
  /** "song:<id>" for a song screen, or the player's own (the song list's latest take, a scrap). */
  key: string;
  open: Href;
  title: string;
  color: SongColorKey;
}

/** A song's screen, as the source of what it plays. */
export function songSource(song: { id: string; title: string; color?: string }): NowPlayingSource {
  return { key: `song:${song.id}`, open: { pathname: '/song/[id]', params: { id: song.id } }, title: song.title, color: songColorOf(song).key };
}

export interface NowPlaying {
  key: string;
  open: Href;
  color: SongColorKey;
  /** What the lock screen shows, `at` and `playing` included. */
  info: NowPlayingInfo;
  /** Whether the bar shows it: it goes on after its screen was closed, and hasn't played to its end (the lock screen can still play that again). */
  bar: boolean;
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

/** `source` playing `what` (`length` long, at `speed`), as the lock screen and the bar show it. */
export function nowPlayingOf(args: { source: NowPlayingSource; what: Playing; label?: string; at: number; length: number; speed: number; playing: boolean; bar: boolean }): NowPlaying {
  const { source } = args;
  return {
    key: source.key,
    open: source.open,
    color: source.color,
    bar: args.bar,
    info: nowPlayingInfo({
      title: source.title,
      color: (SONG_COLORS.find((c) => c.key === source.color) ?? SONG_COLORS[0]).light,
      letter: initialOf(source.title),
      what: args.what,
      takeName: args.label,
      at: args.at,
      length: args.length,
      speed: args.speed,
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
