import { useEffect, useMemo, useState } from 'react';
import { duckFiles, type Levels } from '../core/duck';
import { scheduleOf } from '../core/timeline';
import type { Song } from '../core/types';
import { readPeaks } from './peaks';
import type { Storage } from './storage';

/**
 * The levels of the recordings a track is turned down under (src/core/duck.ts `duckFiles`), read
 * through the waveforms' cache. One that can't be read (the web preview, a file iCloud hasn't
 * brought over) is left out, so it makes no dips until it can be.
 */
export async function duckLevels(song: Song, storage: Storage | null): Promise<Levels> {
  const files = duckFiles(song, scheduleOf(song));
  if (!storage || files.length === 0) return {};
  const read = await Promise.all(
    files.map((file) =>
      readPeaks(storage.library.path(song.id, file), storage.ensureDownloaded).then(
        (levels) => [file, levels] as const,
        () => null,
      ),
    ),
  );
  return Object.fromEntries(read.filter((r): r is readonly [string, number[]] => r !== null));
}

/** `duckLevels` for the song as it is now, read again whenever the recordings it needs change. */
export function useDuckLevels(song: Song | null, storage: Storage | null): Levels {
  const [levels, setLevels] = useState<Levels>({});
  const key = useMemo(() => (song ? duckFiles(song, scheduleOf(song)).join('\n') : ''), [song]);
  useEffect(() => {
    if (!song || !key) {
      setLevels({});
      return;
    }
    let live = true;
    void duckLevels(song, storage).then((l) => live && setLevels(l));
    return () => {
      live = false;
    };
    // Only the files matter: a volume drag doesn't read anything again.
  }, [key, storage]);
  return levels;
}
