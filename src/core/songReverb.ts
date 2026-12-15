import { parseReverbSpace, REVERB_LABEL, reverbShape, reverbSpaceOf, type ReverbShape } from './effects';
import { sendHeard } from './lines';
import type { ReverbSpace, Song, SongReverb, Track } from './types';
import { nativeSongEcho, parseReturnLevel, type NativeSongEcho } from './songEcho';

/**
 * The song reverb: one reverb every track can send some of itself to (`Track.songReverbSend`), so the
 * parts sound like they were played in one room. A track's own Reverb still works beside it, for a part
 * that needs a different space. The engine runs it fully wet on a bus of its own; each track's send is
 * taken after its volume and pan, so muting a track or turning it down takes its reverb with it.
 */

/** The space a song reverb starts as. */
export const DEFAULT_SONG_REVERB: ReverbSpace = reverbSpaceOf('hall');

/** The song's reverb space, or the one it starts as. */
export function songReverbOf(song: Pick<Song, 'songReverb'>): SongReverb {
  return song.songReverb ?? DEFAULT_SONG_REVERB;
}

/** A song reverb as read from a song file: anything missing or out of range is the default's. Absent stays absent. */
export function parseSongReverb(raw: unknown): SongReverb | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  return { ...parseReverbSpace(raw, DEFAULT_SONG_REVERB), ...parseReturnLevel((raw as { level?: unknown }).level) };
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

/** The song reverb with a new space from its panel (`ReverbSpaceControls`), keeping its level. */
export function songReverbWithSpace(song: Pick<Song, 'songReverb'>, space: ReverbSpace): SongReverb {
  const { level } = songReverbOf(song);
  return { ...space, ...(level !== undefined ? { level } : {}) };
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

/** Whether any track sends to the song reverb, so it's heard at all: by its send, or by its send line (src/core/lines.ts). */
export function songReverbUsed(song: Pick<Song, 'tracks'>): boolean {
  return song.tracks.some(sendHeard);
}

/**
 * The numbers modules/song-audio's song reverb takes: off when nothing sends to it, and its shape
 * (src/core/effects.ts `reverbShape`). The song echo (src/core/songEcho.ts) rides along in the same
 * record, `echo...`, since the engine builds the two buses together and every mix carries both.
 */
export interface NativeSongReverb extends ReverbShape, NativeSongEcho {
  on: boolean;
  /** How loud the reverb comes back into the mix, 0 to 1. */
  level: number;
}

export function nativeSongReverb(song: Pick<Song, 'tracks' | 'songReverb'> & Partial<Pick<Song, 'songEcho' | 'bpm'>>): NativeSongReverb {
  return { on: songReverbUsed(song), level: songReverbLevelOf(song), ...reverbShape(songReverbOf(song)), ...nativeSongEcho(song) };
}

/** The song reverb and echo off: for a mix with no song around it (one take, the click, a dry stem). */
export const NO_SONG_REVERB: NativeSongReverb = { on: false, level: 1, ...reverbShape(DEFAULT_SONG_REVERB), ...nativeSongEcho({ tracks: [] }) };

/** What the song reverb's row on Layers says: its kind, or that nothing is sent to it yet. */
export function songReverbSummary(song: Pick<Song, 'tracks' | 'songReverb'>): string {
  return songReverbUsed(song) ? REVERB_LABEL[songReverbOf(song).kind] : 'No tracks sent to it';
}
