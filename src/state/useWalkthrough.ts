import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { shouldShowWalkthrough } from '../core/walkthrough';
import { useApp } from './AppState';

/**
 * Opens the first-run walkthrough over the song list, once, on a device that has never shown it and
 * has no songs yet (`shouldShowWalkthrough`). It is marked as seen as it opens, so closing it any way
 * at all, or the app quitting under it, never brings it back. Nothing waits on it: it is a screen over
 * the list, and the list works behind it.
 */
export function useFirstRunWalkthrough(active: boolean) {
  const router = useRouter();
  const { settings, updateSettings, listed, songs } = useApp();
  const opened = useRef(false);
  const show = active && !opened.current && shouldShowWalkthrough({ seen: settings.walkthroughSeen, listed, songCount: songs.length, web: Platform.OS === 'web' });
  useEffect(() => {
    if (!show) return;
    opened.current = true;
    void updateSettings({ walkthroughSeen: true });
    router.push('/walkthrough');
  }, [show, router, updateSettings]);
}
