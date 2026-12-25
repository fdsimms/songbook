import type { SongSummary } from '../core/types';
import { songSource } from './nowPlaying';
import type { Storage } from './storage';
import { useApp } from './AppState';
import { useFilePlayer, type FileToPlay } from './useFilePlayer';

/** What a song plays as (`useFilePlayer`'s source key): its mix, or its latest take while no track has a clip; null when it has neither. */
export function playKeyOf(song: SongSummary): string | null {
  if (song.mix) return `mix:${song.id}`;
  return song.latestTake ? `latest:${song.id}:${song.latestTake.file}` : null;
}

/** What the play button of a song in a list plays, for `useFilePlayer`: the mix, or the latest take while there is no mix. */
export function playFileOf(song: SongSummary, storage: Storage): FileToPlay | null {
  const key = playKeyOf(song);
  if (!key) return null;
  const source = { ...songSource(song), key };
  if (song.mix) return { source, path: '', duration: song.mix.length, label: 'Whole song', mixOf: song.id };
  const take = song.latestTake!;
  return { source, path: storage.library.path(song.id, take.file), duration: take.duration, label: 'Latest take', db: take.db };
}

/**
 * Hearing songs from a list that picks one (Merge into a song, Add to a song, an album's and a setlist's Add songs).
 * `active` is false while the list isn't on screen, so it doesn't take back what another screen left playing.
 */
export function useSongPreviews(songs: readonly SongSummary[], active: boolean) {
  const { storage } = useApp();
  const player = useFilePlayer(active, (key) => active && songs.some((s) => playKeyOf(s) === key));
  return {
    message: player.message,
    stop: player.stop,
    /** What a song's row needs for its play button. */
    of: (song: SongSummary) => ({
      playable: !!storage && player.available && !!playKeyOf(song),
      playing: player.playingKey !== null && player.playingKey === playKeyOf(song),
      starting: player.startingKey !== null && player.startingKey === playKeyOf(song),
      onPlay: () => {
        const file = storage && playFileOf(song, storage);
        if (file) void player.play(file);
      },
      onPause: () => void player.pause(),
    }),
  };
}
