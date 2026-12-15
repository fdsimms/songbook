import { parseReverbSpace, reverbShape, reverbSpaceOf, type ReverbShape } from './effects';
import { sendHeard } from './lines';
import type { Song, SongReverb, Track } from './types';
import { nativeSongEcho, parseReturnLevel, type NativeSongEcho } from './songEcho';

/**
 * The song reverb: one reverb every track can send some of itself to (`Track.songReverbSend`), so the
 * parts sound like they were played in one room. A track's own Reverb still works beside it, for a part
 * that needs a different space. The engine runs it fully wet on a bus of its own; each track's send is
 * taken after its volume and pan, so muting a track or turning it down takes its reverb with it.
 * Turning it off (`SongReverb.on`) silences it everywhere it's mixed and keeps its space and every
 * track's send, so turning it back on brings back what was set.
 */

/** The space a song reverb starts as, on. */
export const DEFAULT_SONG_REVERB: SongReverb = { on: true, ...reverbSpaceOf('hall') };

/** The song's reverb, or the one it starts as. */
export function songReverbOf(song: Pick<Song, 'songReverb'>): SongReverb {
  return song.songReverb ?? DEFAULT_SONG_REVERB;
}

/**
 * A song reverb as read from a song file: anything missing or out of range is the default's, and one
 * saved before it could be turned off is on. Absent stays absent.
 */
export function parseSongReverb(raw: unknown): SongReverb | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return { on: r.on !== false, ...parseReverbSpace(raw, DEFAULT_SONG_REVERB), ...parseReturnLevel(r.level) };
}

/** How loud the song reverb comes back into the mix, 0 to 1. */
export function songReverbLevelOf(song: Pick<Song, 'songReverb'>): number {
  return parseReturnLevel(song.songReverb?.level).level ?? 1;
}

/** The song reverb with its level set: 0 dB leaves `level` out, as a song never turned down has it. */
export function songReverbWithLevel(song: Pick<Song, 'songReverb'>, level: number): SongReverb {
  const { level: _old, ...rest } = songReverbOf(song);
  return { ...rest, ...parseReturnLevel(level) };
}

/** How much of a track goes to the song reverb, 0 to 1. */
export function sendOf(track: Pick<Track, 'songReverbSend'>): number {
  const v = track.songReverbSend;
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** A send as read from a song file: absent unless it's above 0. */
export function parseSend(raw: unknown): Pick<Track, 'songReverbSend'> {
  const v = sendOf({ songReverbSend: raw as number });
  return v > 0 ? { songReverbSend: v } : {};
}

/** Whether any track sends to the song reverb: by its send, or by its send line (src/core/lines.ts). It's heard only while it's on too (`songReverbHeard`). */
export function songReverbUsed(song: Pick<Song, 'tracks'>): boolean {
  return song.tracks.some(sendHeard);
}

/** Whether the song reverb is heard at all: it's on and a track sends to it. */
export function songReverbHeard(song: Pick<Song, 'tracks' | 'songReverb'>): boolean {
  return songReverbOf(song).on && songReverbUsed(song);
}

/**
 * The numbers modules/song-audio's song reverb takes: off while it's turned off or nothing sends to it, and its shape
 * (src/core/effects.ts `reverbShape`). The song echo (src/core/songEcho.ts) rides along in the same
 * record, `echo...`, since the engine builds the two buses together and every mix carries both.
 */
export interface NativeSongReverb extends ReverbShape, NativeSongEcho {
  on: boolean;
  /** How loud the reverb comes back into the mix, 0 to 1. */
  level: number;
}

export function nativeSongReverb(song: Pick<Song, 'tracks' | 'songReverb'> & Partial<Pick<Song, 'songEcho' | 'bpm'>>): NativeSongReverb {
  return { on: songReverbHeard(song), level: songReverbLevelOf(song), ...reverbShape(songReverbOf(song)), ...nativeSongEcho(song) };
}

/** The song reverb and echo off: for a mix with no song around it (one take, the click, a dry stem). */
export const NO_SONG_REVERB: NativeSongReverb = { on: false, level: 1, ...reverbShape(DEFAULT_SONG_REVERB), ...nativeSongEcho({ tracks: [] }) };
