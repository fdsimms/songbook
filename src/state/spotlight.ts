import { useCallback, useEffect, useState } from 'react';
import { rememberSearch, type SpotlightSources } from '../core/spotlight';
import { useApp } from './AppState';

/** What's read from the songs folder; the commands come from the screens showing (src/state/commands.ts). */
type Stored = Pick<SpotlightSources, 'scraps' | 'setlists' | 'albums'>;

const EMPTY: Stored = { scraps: [], setlists: [], albums: [] };

/**
 * What Spotlight searches besides songs and settings: the scraps, setlists and albums, read once
 * `active` turns on (something is typed) and again each time it turns on after that. Only read: unlike
 * `useScraps`, nothing found here is saved, so a search never writes to the songs folder. `reading` until the
 * first read is done, the songs' too, when a search with no results yet can't say nothing matches.
 */
export function useSpotlightSources(active: boolean): { sources: Stored; reading: boolean } {
  const { storage, listed } = useApp();
  const [sources, setSources] = useState<Stored | null>(null);
  useEffect(() => {
    if (!active || !storage) return;
    let current = true;
    void (async () => {
      const [scraps, setlists, albums] = await Promise.all([
        storage.library.listScraps().then((r) => r.scraps, () => []),
        storage.library.listSetlists().then((r) => r.setlists, () => []),
        storage.library.listAlbums().then((r) => r.albums, () => []),
      ]);
      // A search closed or a folder moved while these were read keeps what it had.
      if (current) setSources({ scraps, setlists, albums });
    })();
    return () => {
      current = false;
    };
  }, [active, storage]);
  return { sources: sources ?? EMPTY, reading: active && !!storage && (!sources || !listed) };
}

/** Keeps a search that led somewhere, to offer again while Spotlight's field is empty. */
export function useRememberSearch(): (query: string) => void {
  const { updateSettings } = useApp();
  return useCallback((query: string) => void updateSettings((now) => ({ recentSearches: rememberSearch(now.recentSearches, query) })), [updateSettings]);
}
