import { useEffect, useMemo, useState } from 'react';
import { duckFiles, hitFiles, hitLevelsKey, type Levels } from '../core/duck';
import { recordedSchedule } from '../core/timeline';
import { ONSET_BUCKET } from '../core/tighten';
import type { Song } from '../core/types';
import { PEAK_BUCKET, readPeaks } from './peaks';
import type { Storage } from './storage';

/** What the dips read: each recording by `PEAK_BUCKET`, and finely, under `hitLevelsKey`, where a track goes down on its hits. */
function reads(song: Song): { file: string; key: string; bucket: number }[] {
  const schedule = recordedSchedule(song);
  return [
    ...duckFiles(song, schedule).map((file) => ({ file, key: file, bucket: PEAK_BUCKET })),
    ...hitFiles(song, schedule).map((file) => ({ file, key: hitLevelsKey(file), bucket: ONSET_BUCKET })),
  ];
}

/**
 * The levels of the recordings a track is turned down under (src/core/duck.ts `duckFiles`, `hitFiles`), read
 * through the waveforms' cache. One that can't be read (the web preview, a file iCloud hasn't
 * brought over) is left out, so it makes no dips until it can be.
 */
export async function duckLevels(song: Song, storage: Storage | null): Promise<Levels> {
  const files = reads(song);
  if (!storage || files.length === 0) return {};
  const read = await Promise.all(
    files.map(({ file, key, bucket }) =>
      readPeaks(storage.library.path(song.id, file), storage.ensureDownloaded, bucket).then(
        (levels) => [key, levels] as const,
        () => null,
      ),
    ),
  );
  return Object.fromEntries(read.filter((r): r is readonly [string, number[]] => r !== null));
}

/** `duckLevels` for the song as it is now, read again whenever the recordings it needs change. */
export function useDuckLevels(song: Song | null, storage: Storage | null): Levels {
  const [levels, setLevels] = useState<Levels>({});
  const key = useMemo(() => (song ? reads(song).map((r) => r.key).join('\n') : ''), [song]);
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
