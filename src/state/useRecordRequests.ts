import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { SongFiles } from '../../modules/song-files';
import { isFreshRequest } from '../core/requests';
import { useApp } from './AppState';

/**
 * Acts on "Record an idea" pressed outside the app: the Control Center or Lock Screen control, the
 * Action button, Shortcuts or Siri (modules/song-files/ios/RecordIdeaIntent.swift). The intent opens
 * the app and leaves a request; this takes it when the app starts or comes to the front, or at once
 * when it's already open, and opens Scraps recording (src/ui/screens/Scraps.tsx), the same as "Record
 * an idea" on the song list.
 *
 * While the engine is already playing or recording, the request is turned down with a message: a new
 * recording would stop one in progress on another screen, and that recording would never be saved.
 */
export function useRecordRequests(): void {
  const router = useRouter();
  const { storage } = useApp();
  const latest = useRef({ router });
  latest.current = { router };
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
        latest.current.router.push({ pathname: '/scraps', params: { record: madeAt ?? String(Date.now()) } });
      } catch {
        // The request couldn't be read: the app is open on the song list, where Record an idea is one tap.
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
