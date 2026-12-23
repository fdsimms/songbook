import { stillCleaning } from './clean';
import { ownTakes, withoutReference } from './cover';
import { nothingHeardReason } from './muteSolo';
import { songLength } from './timeline';
import { stillTuning } from './tune';
import type { Song, Take } from './types';

/**
 * What the song's Share sheet offers (src/ui/song/ShareSong.tsx), and why something can't be sent yet, said on
 * its row instead of after a tap. The mix's reasons are the ones making it would give (src/state/share.ts).
 */
export interface ShareOffer {
  /** Why the lyrics can't be sent, or null when they can. */
  words: string | null;
  mix: string | null;
  /** The song's own recordings, newest first. */
  takes: Take[];
}

export const NO_TRACKS_TO_MIX = 'There are no tracks to mix yet. Record one, or put a take on a track.';

/** Why a mix of the song can't be made now, or null when it can. */
export function mixRefusal(full: Song): string | null {
  const song = withoutReference(full);
  return stillCleaning(song) ?? stillTuning(song) ?? (songLength(song) <= 0 ? NO_TRACKS_TO_MIX : nothingHeardReason(song));
}

export function shareOffer(song: Song): ShareOffer {
  return {
    words: song.lyrics.trim() ? null : "There are no words yet. They're written on the Lyrics tab.",
    mix: mixRefusal(song),
    takes: [...ownTakes(song)].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
  };
}
