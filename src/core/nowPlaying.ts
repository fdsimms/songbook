import { loopLength, loopPasses, loopTime } from './loop';
import { UNTITLED } from './song';
import { formatTime } from './timeline';
import type { Section } from './types';

/**
 * What keeps playing after the song screen is left, and what the lock screen, Control Center and
 * AirPods show and control (src/state/nowPlaying.ts drives both, modules/song-audio shows them).
 */

/**
 * What the transport is playing: the whole arrangement (round and round a section, with `loop`), one
 * take, or the metronome on its own (`until` is when its clicks run out).
 */
/** A song's `alone` is the one track heard while it plays (the Notes editor's note loop, `aloneTracks`). */
export type Playing = { kind: 'song'; loop: Section | null; alone?: string | null; /** Going on past the song's end until it's stopped: the keyboard is recording along. */ open?: boolean } | { kind: 'take'; takeId: string; until: number } | { kind: 'click'; until: number };

/**
 * Whether a carried playback's source key is something `songId`'s own screen can take back: the song
 * it played itself (`song:<id>`), or what the song list played for it, the mix (`mix:<id>`) or its
 * latest take (`latest:<id>:<file>`, src/ui/screens/Songs.tsx `playKeyOf`).
 */
export function isSongsPlayback(songId: string, key: string): boolean {
  return key === `song:${songId}` || key === `mix:${songId}` || key.startsWith(`latest:${songId}:`);
}

/** The take's file when `key` is the song list's latest take of `songId`, else null. */
export function latestTakeFile(songId: string, key: string): string | null {
  const prefix = `latest:${songId}:`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

/** How far Back 15 and Forward 15 jump, in seconds. */
export const SKIP_SECONDS = 15;

/**
 * Whether playback has reached its end, at `runTime` on the engine: the song's (`playbackEnd`, its last clip and
 * what rings on after it) or every pass the engine was given of a loop, the end of a take, or the click's last minute.
 */
export function playbackOver(what: Playing, runTime: number, songEnd: number): boolean {
  if (what.kind === 'song' && what.loop) return runTime > what.loop.start + loopPasses(what.loop) * loopLength(what.loop) + 0.3;
  if (what.kind === 'song') return !what.open && runTime > songEnd + 0.3;
  if (what.kind === 'take') return runTime > what.until + 0.2;
  return runTime > what.until;
}

/** Where in the song or take the engine's `runTime` is: round a loop, the place in the section. */
export function placeOf(what: Playing, runTime: number): number {
  if (what.kind === 'song' && what.loop) return loopTime(runTime, what.loop).time;
  return Math.max(0, runTime);
}

/**
 * Where the lock screen's Play starts from once `what` has played to its end: the top of the song or
 * take, or the start of the section a loop was playing.
 */
export function restartAt(what: Playing): number {
  return what.kind === 'song' && what.loop ? what.loop.start : 0;
}

/**
 * Whether leaving the song leaves this playing. The song and a take do; a recording is stopped and
 * saved (nobody would see it going), and so is the click, which is for practicing on that screen.
 */
export function carriesOn(mode: 'stopped' | 'playing' | 'recording', what: Playing | null): boolean {
  return mode === 'playing' && !!what && what.kind !== 'click';
}

/**
 * Where a jump or a drag on the lock screen puts the playhead: within the song or take, short of its
 * very end (which would only end it).
 */
export function seekTarget(to: number, length: number): number {
  return Math.min(Math.max(0, to), Math.max(0, length - 0.5));
}

/** What the lock screen shows, as modules/song-audio's `setNowPlaying` takes it. */
export interface NowPlayingInfo {
  title: string;
  /** The second line: what of the song is playing. */
  detail: string;
  /** Seconds; 0 for none (a loop, which has no end to show). */
  length: number;
  at: number;
  /** How fast `at` moves while playing (Speed and key), 0 while paused. */
  rate: number;
  playing: boolean;
  /** The song's tile, drawn as its picture. */
  color: string;
  letter: string;
  /** Seconds Back and Forward jump, 0 for no jumping or dragging (a loop). */
  skip: number;
}

/**
 * The lock screen's view of what is playing. A take shows by its name, a loop by its section's, and
 * the rest is the whole song; a loop goes round, so it has no length, and jumping is left off.
 */
export function nowPlayingInfo(args: {
  title: string;
  color: string;
  letter: string;
  what: Playing;
  takeName?: string;
  at: number;
  length: number;
  speed: number;
  playing: boolean;
}): NowPlayingInfo {
  const { what } = args;
  const loop = what.kind === 'song' ? what.loop : null;
  const detail = loop ? `Looping ${loop.name}` : what.kind === 'take' ? args.takeName || 'A take' : 'Whole song';
  return {
    title: args.title.trim() || UNTITLED,
    detail,
    length: loop ? 0 : args.length,
    at: loop ? 0 : Math.max(0, args.at),
    rate: args.playing ? args.speed : 0,
    playing: args.playing,
    color: args.color,
    letter: args.letter,
    skip: loop ? 0 : SKIP_SECONDS,
  };
}

/**
 * Where something playing on from a closed screen shows on the screen that's open now. A song's screen has a player of
 * its own, so there it's one line over that player (`line`, src/ui/OtherPlayingLine.tsx) and only while it plays:
 * what was already paused waits for the song list. `heardHere` keeps the line up when it was paused with this song
 * open, to play it again. Everywhere else it's the whole bar.
 */
export function playingOnPlace(playing: boolean, overSong: boolean, heardHere: boolean): 'bar' | 'line' | null {
  if (!overSong) return 'bar';
  return playing || heardHere ? 'line' : null;
}

/** The screen (its path) something was last heard playing on, forgotten once another opens: `heardHere` above is whether that's the one open. */
export function heardOn(was: string | null, playing: boolean, path: string): string | null {
  return playing || was === path ? path : null;
}

/** The bar's second line: "Playing 1:23", or "Paused at 1:23". */
export function nowPlayingStatus(playing: boolean, at: number): string {
  return playing ? `Playing ${formatTime(at)}` : `Paused at ${formatTime(at)}`;
}
