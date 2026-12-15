import { ECHO_BEATS, echoFeedback, echoTime } from './effects';
import { echoSendHeard } from './lines';
import type { Song, SongEcho, Track } from './types';

/**
 * The song echo: one echo every track can send some of itself to (`Track.songEchoSend`), as the song
 * reverb is one reverb (src/core/songReverb.ts). Several parts then repeat in time with each other, and
 * a line can push the echo up on just one phrase (src/core/lines.ts, `echoSend`). A track's own Echo
 * still works beside it. The engine runs it fully wet on a bus of its own; each track's send is taken
 * after its volume and pan, so muting a track or turning it down takes its echoes with it. Turning it
 * off (`SongEcho.on`) silences it everywhere it's mixed and keeps its settings and every track's send.
 */

/** Where a song echo starts: on, dotted eighths, a few repeats, neither dark nor bright. */
export const DEFAULT_SONG_ECHO: SongEcho = { on: true, beats: 0.75, repeats: 0.35, tone: 0.5 };

/** The song's echo, or the one it starts as. */
export function songEchoOf(song: Pick<Song, 'songEcho'>): SongEcho {
  return song.songEcho ?? DEFAULT_SONG_ECHO;
}

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/**
 * A song echo as read from a song file: anything missing or out of range is the default's, and one
 * saved before it could be turned off is on. Absent stays absent.
 */
export function parseSongEcho(raw: unknown): SongEcho | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const d = DEFAULT_SONG_ECHO;
  return {
    on: r.on !== false,
    beats: ECHO_BEATS.includes(r.beats as number) ? (r.beats as number) : d.beats,
    repeats: unit(r.repeats, d.repeats),
    tone: unit(r.tone, d.tone),
    ...parseReturnLevel(r.level),
  };
}

/**
 * How loud a song reverb or song echo comes back into the mix, as read from a song file: absent at 0 dB,
 * so a song nobody turned down reads and saves as it always did.
 */
export function parseReturnLevel(raw: unknown): { level?: number } {
  const v = unit(raw, 1);
  return v < 1 ? { level: v } : {};
}

/** How loud the song echo comes back into the mix, 0 to 1. */
export function songEchoLevelOf(song: Pick<Song, 'songEcho'>): number {
  return unit(song.songEcho?.level, 1);
}

/** The song echo with its level set: 0 dB leaves `level` out, as a song never turned down has it. */
export function songEchoWithLevel(song: Pick<Song, 'songEcho'>, level: number): SongEcho {
  const { level: _old, ...rest } = songEchoOf(song);
  return { ...rest, ...parseReturnLevel(level) };
}

/** How much of a track goes to the song echo, 0 to 1. */
export function echoSendOf(track: Pick<Track, 'songEchoSend'>): number {
  return unit(track.songEchoSend, 0);
}

/** A send as read from a song file: absent unless it's above 0. */
export function parseEchoSend(raw: unknown): Pick<Track, 'songEchoSend'> {
  const v = unit(raw, 0);
  return v > 0 ? { songEchoSend: v } : {};
}

/** Whether any track sends to the song echo: by its send, or by its line. It's heard only while it's on too (`songEchoHeard`). */
export function songEchoUsed(song: Pick<Song, 'tracks'>): boolean {
  return song.tracks.some(echoSendHeard);
}

/** Whether the song echo is heard at all: it's on and a track sends to it. */
export function songEchoHeard(song: Pick<Song, 'tracks'> & Partial<Pick<Song, 'songEcho'>>): boolean {
  return songEchoOf(song).on && songEchoUsed(song);
}

/** The echoes' top end at a tone from 0 to 1, in Hz: 2 kHz (dark, behind the voice) to 18 kHz, 6 kHz halfway. */
export function echoLowPass(tone: number): number {
  return Math.round(2000 * Math.pow(9, Math.min(1, Math.max(0, tone))));
}

/** The numbers the engine's song echo takes, beside the song reverb's (src/core/songReverb.ts `nativeSongReverb`). */
export interface NativeSongEcho {
  /** Off while it's turned off or nothing sends to it, so it costs nothing. */
  echoOn: boolean;
  /** Seconds between echoes. */
  echoTime: number;
  /** A percentage, as the engine's delay takes it. */
  echoFeedback: number;
  /** Where the echoes' top end starts to go, in Hz. */
  echoLowPass: number;
  /** How loud the echoes come back into the mix, 0 to 1. */
  echoLevel: number;
}

export function nativeSongEcho(song: Pick<Song, 'tracks'> & Partial<Pick<Song, 'songEcho' | 'bpm'>>): NativeSongEcho {
  const e = songEchoOf(song);
  return {
    echoOn: songEchoHeard(song),
    echoTime: Math.round(echoTime(e.beats, song.bpm ?? null) * 1000) / 1000,
    echoFeedback: echoFeedback(e.repeats),
    echoLowPass: echoLowPass(e.tone),
    echoLevel: songEchoLevelOf(song),
  };
}
