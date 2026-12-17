import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { SongFiles } from '../../modules/song-files';
import { isFreshRequest } from '../core/requests';
import { useApp } from './AppState';
import { recordIdeaHref } from './appCommands';
import { stopCarried } from './carried';
import { openRoute } from './openRoute';

/**
 * Acts on "Record an idea" pressed outside the app: the Control Center or Lock Screen control, the
 * Action button, Shortcuts or Siri (modules/song-files/ios/RecordIdeaIntent.swift). The intent opens
 * the app and leaves a request; this takes it when the app starts or comes to the front, or at once
 * when it's already open, and opens Scraps recording (src/ui/screens/Scraps.tsx), the same as "Record
 * an idea" on the song list.
 *
 * Something still playing after its screen was left (src/state/carried.ts) is stopped for the idea.
 * Otherwise, while the engine is already playing or recording, the request is turned down with a
 * message: a new recording would stop one in progress on another screen, and that recording would
 * never be saved.
 * On Scraps itself it's turned down quietly: the idea is most likely the one being recorded there,
 * and an alert over it would only get in the way.
 *
 * A request that arrives while an earlier one is still being read isn't dropped: the check runs once
 * more when the first finishes, so a press that lands mid-check still opens Scraps.
 */
export function useRecordRequests(): void {
  const router = useRouter();
  const pathname = usePathname();
  const { storage } = useApp();
  const latest = useRef({ router, pathname });
  latest.current = { router, pathname };
  const checking = useRef(false);
  const again = useRef(false);

  useEffect(() => {
    if (!storage || !SongFiles) return;
    const check = async () => {
      if (!SongFiles) return;
      if (checking.current) {
        again.current = true;
        return;
      }
      checking.current = true;
      try {
        const madeAt = await SongFiles.takeRecordRequest();
        if (!isFreshRequest(madeAt, new Date())) return;
        // A song (or a take or scrap) still playing after its screen was left gives way to the idea;
        // anything on screen, a recording above all, is left alone.
        if (SongAudio?.isRunning() && !(await stopCarried())) {
          if (latest.current.pathname === '/scraps') return;
          Alert.alert("Couldn't record an idea", 'Tinpan is already playing or recording. Stop it first, then record an idea.');
          return;
        }
        openRoute(latest.current.router, recordIdeaHref(madeAt ?? undefined));
      } catch {
        // The request couldn't be read: the app is open on the song list, where Record an idea is one tap.
      } finally {
        checking.current = false;
        if (again.current) {
          again.current = false;
          void check();
        }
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
