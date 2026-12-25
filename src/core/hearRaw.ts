import { songEchoOf } from './songEcho';
import { songReverbOf } from './songReverb';
import type { Song, Track } from './types';

/**
 * Hear raw: the song played with all its processing off, for a quick comparison with the mix. Like
 * Hear in mono it is how the song is being listened to now, so it's the transport's (`Transport.raw`),
 * not the song's, and never in Share mix. It turns off what a track and the song add to the recordings:
 * a track's effects, their amounts over the song, plugins, the song reverb and echo sends, ducking,
 * Clean up, pitch correction and Real room, and the song reverb, song echo and whole mix. What stays is the
 * balance: volume, pan, their lines, mute, solo, groups and the clips. A reference track plays the same
 * either way, as it does in every mix version (`songMixOf`).
 */

const PROCESSING = ['effects', 'effectLines', 'effectOrder', 'plugins', 'songReverbSend', 'sendLine', 'songEchoSend', 'echoSendLine', 'duck'] as const;

/** The track without its processing. Pitch correction, Clean up and Real room are turned off, keeping their settings. */
export function rawTrack(track: Track): Track {
  if (track.reference) return track;
  const out: Record<string, unknown> = { ...track };
  for (const key of PROCESSING) delete out[key];
  if (track.tune) out.tune = { ...track.tune, on: false };
  if (track.clean) out.clean = { ...track.clean, on: false };
  if (track.room) out.room = { ...track.room, on: false };
  return out as unknown as Track;
}

/** The song as it's heard while Hear raw is on, or as it is when it's off. */
export function heardRaw<S extends Pick<Song, 'tracks' | 'songReverb' | 'songEcho' | 'wholeMix'>>(song: S, raw: boolean): S {
  if (!raw) return song;
  // Absent is the default space, on (`songReverbOf`), so they're set off rather than taken away.
  const { wholeMix: _w, ...rest } = song;
  return { ...rest, tracks: song.tracks.map(rawTrack), songReverb: { ...songReverbOf(song), on: false }, songEcho: { ...songEchoOf(song), on: false } } as S;
}

/** What the mixer's Hear raw button says under its title. */
export function rawSummary(raw: boolean): string {
  return raw ? 'Processing off' : 'Processing on';
}
