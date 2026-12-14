import { useEffect } from 'react';
import { parseJobs, restoreJobs, serializeJobs } from '../core/jobs';
import { getJobs, replaceJobs, subscribeJobs } from './jobs';
import { loadActivity, saveActivity } from './storage';

/**
 * Keeps Activity's finished and failed entries (src/core/jobs.ts) on this device, so they are still
 * there after the app is closed: read back once at launch, written whenever they change.
 */
export function useActivityFile(): void {
  useEffect(() => {
    let live = true;
    let last = serializeJobs(getJobs());
    let loaded = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const write = () => {
      const text = serializeJobs(getJobs());
      if (text === last) return;
      last = text;
      void saveActivity(text).catch(() => undefined);
    };
    const unsubscribe = subscribeJobs(() => {
      // Not before what was saved has been read back, which would write over it.
      if (!loaded) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(write, 500);
    });
    void loadActivity()
      .catch(() => null)
      .then((text) => {
        if (!live) return;
        loaded = true;
        replaceJobs(restoreJobs(getJobs(), parseJobs(text)));
        last = serializeJobs(getJobs());
      });
    return () => {
      live = false;
      unsubscribe();
      if (timer) {
        clearTimeout(timer);
        write();
      }
    };
  }, []);
}
