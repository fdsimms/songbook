import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { SongFiles } from '../../modules/song-files';
import { failureText } from '../core/failure';
import { staysInICloud, type MovedSongs } from '../core/movedSongs';
import { DEFAULT_SETTINGS } from '../core/library';
import { shareSongsJson, widgetJson } from '../core/widget';
import type { Settings, SongSummary } from '../core/types';
import { loadSettings, openStorage, relocateSongs, saveSettings, type Storage } from './storage';
import { useKeepInstalledPlugins } from './keepInstalledPlugins';
import { useInputOptions } from './useInputOptions';

/**
 * What every screen shares: where songs are stored, this device's settings, and the song list. The
 * list is read again whenever the app comes back to the front, since the other device may have
 * changed it through iCloud meanwhile.
 */
interface AppValue {
  storage: Storage | null;
  /** Set when storage couldn't be opened at all. */
  error: string | null;
  settings: Settings;
  /** Changes settings; a function gets the settings as they are when it runs, for a change made after an await. */
  updateSettings(changes: Partial<Settings> | ((current: Settings) => Partial<Settings>)): Promise<void>;
  /** Turns iCloud Drive on or off, moving the songs. Returns what happened, for Settings to say. */
  setICloud(on: boolean): Promise<MovedSongs>;
  songs: SongSummary[];
  /** Whether `songs` has been read at least once: until then an empty list means "not read yet", not "no songs". */
  listed: boolean;
  unreadable: number;
  refresh(): Promise<void>;
}

const Ctx = createContext<AppValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [storage, setStorage] = useState<Storage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [unreadable, setUnreadable] = useState(0);
  const [listed, setListed] = useState(false);
  const storageRef = useRef<Storage | null>(null);
  const widgetWritten = useRef<string | null>(null);
  const shareSongsWritten = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  useInputOptions(settings);
  useKeepInstalledPlugins(storage);

  const refresh = useCallback(async () => {
    const s = storageRef.current;
    if (!s) return;
    try {
      const list = await s.library.listSongs();
      setSongs(list.songs);
      setUnreadable(list.unreadable);
      // Read this time: a failure said earlier (iCloud not answering at launch) no longer holds.
      setError(null);
      // The Recent songs widget, rewritten only when what it shows changed.
      const json = widgetJson(list.songs);
      if (SongFiles && json !== widgetWritten.current) {
        widgetWritten.current = json;
        SongFiles.updateRecentSongs(json).catch(() => (widgetWritten.current = null));
      }
      // The share extension's "Add to a song" list, the same way.
      const shareJson = shareSongsJson(list.songs);
      if (SongFiles && shareJson !== shareSongsWritten.current) {
        shareSongsWritten.current = shareJson;
        SongFiles.updateShareSongs(shareJson).catch(() => (shareSongsWritten.current = null));
      }
    } catch (e) {
      setError(failureText("Couldn't read your songs.", e));
    }
    setListed(true);
  }, []);

  const updateSettings = useCallback(async (changes: Partial<Settings> | ((current: Settings) => Partial<Settings>)) => {
    const next = { ...settingsRef.current, ...(typeof changes === 'function' ? changes(settingsRef.current) : changes) };
    settingsRef.current = next;
    setSettings(next);
    await saveSettings(next);
  }, []);

  const open = useCallback(
    async (next: Settings) => {
      const s = await openStorage(next);
      storageRef.current = s;
      setStorage(s);
      // Remembered for a launch that finds this device signed out of iCloud (`songsAway`).
      const songsInICloud = s.location === 'icloud' || s.songsAway;
      if (songsInICloud !== next.songsInICloud) await updateSettings({ songsInICloud }).catch(() => undefined);
      await refresh();
    },
    [refresh, updateSettings],
  );

  useEffect(() => {
    void (async () => {
      try {
        const loaded = await loadSettings();
        // Read by `open` before the next render.
        settingsRef.current = loaded;
        setSettings(loaded);
        await open(loaded);
      } catch (e) {
        setError(failureText("Couldn't open your songs.", e));
      }
    })();
  }, [open]);

  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const setICloud = useCallback(
    async (on: boolean) => {
      const result = await relocateSongs(on);
      if (staysInICloud(on, result)) {
        await refresh();
        return result;
      }
      const next = { ...settingsRef.current, useICloud: on };
      settingsRef.current = next;
      setSettings(next);
      await saveSettings(next);
      await open(next);
      return result;
    },
    [open, refresh],
  );

  const value = useMemo(
    () => ({ storage, error, settings, updateSettings, setICloud, songs, listed, unreadable, refresh }),
    [storage, error, settings, updateSettings, setICloud, songs, listed, unreadable, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}
