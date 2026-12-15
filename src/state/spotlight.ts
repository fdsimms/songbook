import { useCallback, useEffect, useState } from 'react';
import { rememberSearch, type SpotlightSources } from '../core/spotlight';
import { useApp } from './AppState';

const EMPTY: SpotlightSources = { scraps: [], setlists: [], albums: [] };

/**
 * What Spotlight searches besides songs and settings: the scraps, setlists and albums, read once
 * `active` turns on (something is typed) and again each time it turns on after that. Only read: unlike
 * `useScraps`, nothing found here is saved, so a search never writes to the songs folder.
 */
export function useSpotlightSources(active: boolean): SpotlightSources {
  const { storage } = useApp();
  const [sources, setSources] = useState<SpotlightSources>(EMPTY);
  useEffect(() => {
    if (!active || !storage) return;
    let current = true;
    void (async () => {
      const [scraps, setlists, albums] = await Promise.all([
        storage.library.listScraps().then((r) => r.scraps, () => []),
        storage.library.listSetlists().catch(() => []),
        storage.library.listAlbums().catch(() => []),
      ]);
      // A search closed or a folder moved while these were read keeps what it had.
      if (current) setSources({ scraps, setlists, albums });
    })();
    return () => {
      current = false;
    };
  }, [active, storage]);
  return sources;
}

/** Keeps a search that led somewhere, to offer again while Spotlight's field is empty. */
export function useRememberSearch(): (query: string) => void {
  const { updateSettings } = useApp();
  return useCallback((query: string) => void updateSettings((now) => ({ recentSearches: rememberSearch(now.recentSearches, query) })), [updateSettings]);
}
