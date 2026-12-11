import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { SongFiles } from '../../modules/song-files';
import { isFreshRequest } from '../core/requests';
import { useApp } from './AppState';
import { createSong } from './startSong';

/**
 * Acts on "Record an idea" pressed outside the app: the Control Center or Lock Screen control, the
 * Action button, Shortcuts or Siri (modules/song-files/ios/RecordIdeaIntent.swift). The intent opens
 * the app and leaves a request; this takes it when the app starts or comes to the front, or at once
 * when it's already open, makes a new idea and opens it recording, the same as "Record an idea" on the
 * song list.
 *
 * While the engine is already playing or recording, the request is turned down with a message: a new
 * idea would stop a recording in progress on another screen, and that recording would never be saved.
 */
export function useRecordRequests(): void {
  const router = useRouter();
  const { storage, refresh } = useApp();
  const latest = useRef({ storage, refresh, router });
  latest.current = { storage, refresh, router };
  const checking = useRef(false);

  useEffect(() => {
    if (!storage || !SongFiles) return;
    const check = async () => {
      if (checking.current || !SongFiles) return;
      checking.current = true;
      try {
        const madeAt = await SongFiles.takeRecordRequest();
        if (!isFreshRequest(madeAt, new Date())) return;
        if (SongAudio?.isRunning()) {
          Alert.alert("Couldn't record an idea", 'Tinpan is already playing or recording. Stop it first, then record an idea.');
          return;
        }
        const { storage: st, refresh: reload, router: nav } = latest.current;
        if (!st) return;
        const song = await createSong(st, 'idea');
        void reload();
        nav.push({ pathname: '/song/[id]', params: { id: song.id, record: '1' } });
      } catch {
        // Couldn't make the song: the app is open on the song list, where Record an idea is one tap.
      } finally {
        checking.current = false;
      }
    };
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    // Pressed while the app is already open: nothing changes state, so the intent says so itself.
    const left = SongFiles.addListener('onRecordRequest', () => void check());
    return () => {
      sub.remove();
      left.remove();
    };
  }, [storage]);
}
