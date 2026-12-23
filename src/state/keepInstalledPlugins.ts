import { useEffect } from 'react';
import { AppState as RNAppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { savedInstalledPlugins } from '../core/installedPlugins';
import { deviceName } from './plugins';
import type { Storage } from './storage';

/**
 * Keeps this device's installed effect plugins and instruments in the songs folder (src/core/installedPlugins.ts) for
 * the MCP, read again each time the app comes to the front since one can be installed meanwhile. A
 * list that can't be read leaves the last one in place, and nothing is shown: it only feeds the MCP.
 */
export function useKeepInstalledPlugins(storage: Storage | null): void {
  useEffect(() => {
    const engine = SongAudio;
    if (!engine || !storage) return;
    let stopped = false;
    const keep = () =>
      engine
        .installedPlugins()
        .then((list) => (stopped ? undefined : storage.library.saveInstalledPlugins(savedInstalledPlugins(list, deviceName(), new Date()))))
        .catch(() => undefined);
    void keep();
    const sub = RNAppState.addEventListener('change', (state) => {
      if (state === 'active') void keep();
    });
    return () => {
      stopped = true;
      sub.remove();
    };
  }, [storage]);
}
