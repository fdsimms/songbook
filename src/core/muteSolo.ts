import { membersOf } from './groups';
import type { Song, Track } from './types';
import { trackGain } from './volume';

/**
 * What Share mix, a section shared as an alarm sound and an album's files leave out because of mute and
 * solo. They mix the song as it plays (`trackGain`), the way a part is bounced on its own, so mute and
 * solo left on from a listen would quietly drop tracks from the file: Share says so before it mixes.
 */

/** A name for a track in a sentence. */
const nameOf = (t: Track) => t.name.trim() || 'A track';

/** Tracks that play recordings: not a group (its tracks are counted), not a reference (never shared). */
function playing(tracks: readonly Track[]): Track[] {
  return tracks.filter((t) => !t.isGroup && !t.reference && t.clips.length > 0);
}

/** Whether `t`, a track or a group, has a recording to leave out. */
function hasClips(tracks: readonly Track[], t: Track): boolean {
  return t.isGroup ? membersOf(tracks, t.id).some((m) => m.clips.length > 0 && !m.reference) : t.clips.length > 0 && !t.reference;
}

/** "Vocal", "Vocal and Bass", or "3 tracks" for more. */
function namesOf(list: readonly Track[]): string {
  if (list.length === 1) return nameOf(list[0]);
  if (list.length === 2) return `${nameOf(list[0])} and ${nameOf(list[1])}`;
  return `${list.length} tracks`;
}

/**
 * What Share says when mute or solo leave a track with a recording out of the mix: "Vocal is soloed, so
 * only it is in the mix.", "Bass and Keys are muted, so they aren't in the mix.". Null when every track
 * with a recording is heard.
 */
export function leftOutNotice(song: Pick<Song, 'tracks'>): string | null {
  const tracks = song.tracks;
  const out = playing(tracks).filter((t) => trackGain(t, tracks) <= 0 && t.volume > 0);
  if (out.length === 0) return null;
  const soloed = tracks.filter((t) => t.solo && hasClips(tracks, t));
  if (soloed.length > 0) {
    const one = soloed.length === 1;
    return `${namesOf(soloed)} ${one ? 'is' : 'are'} soloed, so only ${one ? 'it is' : 'they are'} in the mix.`;
  }
  const muted = tracks.filter((t) => t.muted && hasClips(tracks, t));
  if (muted.length === 0) return null;
  const one = muted.length === 1;
  return `${namesOf(muted)} ${one ? 'is' : 'are'} muted, so ${one ? "it isn't" : "they aren't"} in the mix.`;
}

/** What's said when no track with a recording can be heard. */
export const SILENT = 'Every track is muted, left out by solo or turned down to Silent';

/** Why there's no mix to share when every track with a recording is muted or soloed away; null otherwise. */
export function nothingHeardReason(song: Pick<Song, 'tracks'>): string | null {
  const all = playing(song.tracks);
  if (all.length === 0 || all.some((t) => trackGain(t, song.tracks) > 0)) return null;
  return `${SILENT}, so the mix would be silent. Unmute a track or turn solo off on the Tracks tab, then share again.`;
}

/** The songs of an album that mute or solo leave a track out of, each with what Share says about it (`leftOutNotice`). */
export function albumLeftOut(songs: readonly Pick<Song, 'id' | 'title' | 'tracks'>[]): { id: string; title: string; notice: string }[] {
  return songs.flatMap((s) => {
    const notice = nothingHeardReason(s) ? `${SILENT}, so this song would be silent.` : leftOutNotice(s);
    return notice ? [{ id: s.id, title: s.title.trim() || 'Untitled', notice }] : [];
  });
}
