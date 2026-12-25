import { useCallback, useEffect, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { mergeAlbum } from '../core/album';
import type { Album } from '../core/types';
import { useApp } from './AppState';
import { useDocument } from './useDocument';

/** The albums as they were last listed, for a page opened from the list to show its name while its own file is read. */
let lastAlbums: readonly Album[] = [];

/** The album as it was last listed, or null. Only for a page's loading shape: it may have changed since. */
export function lastAlbum(id: string): Album | null {
  return lastAlbums.find((x) => x.id === id) ?? null;
}

/** Every album, most recently changed first, and how many couldn't be read, read again when the app comes back. */
export function useAlbums(): { albums: Album[] | null; unreadable: number; reload(): Promise<void> } {
  const { storage } = useApp();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const reload = useCallback(async () => {
    if (!storage) return;
    try {
      const read = await storage.library.listAlbums();
      lastAlbums = read.albums;
      setAlbums(read.albums);
      setUnreadable(read.unreadable);
    } catch {
      setAlbums([]);
      setUnreadable(0);
    }
  }, [storage]);
  useEffect(() => {
    void reload();
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void reload());
    return () => sub.remove();
  }, [reload]);
  return { albums, unreadable, reload };
}

/** One album, saved straight away on each change (`useDocument`). */
export function useAlbum(id: string | undefined): {
  album: Album | null;
  missing: boolean;
  saveError: string | null;
  change(fn: (a: Album) => Album): void;
  /** Saves `album`'s changes, for leaving the screen. */
  flush(): Promise<void>;
} {
  const { storage } = useApp();
  const { doc, missing, saveError, change, flush } = useDocument<Album>(
    [storage, id],
    () => storage!.library.loadAlbum(id!),
    (album, base) => storage!.library.saveAlbum(album, base),
    { failed: "Couldn't save the album.", merge: mergeAlbum },
  );
  return { album: doc, missing, saveError, change, flush };
}
