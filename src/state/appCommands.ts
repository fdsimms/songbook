import { useRouter, type Href } from 'expo-router';
import { useRef } from 'react';
import { Alert } from 'react-native';
import { errorDetail } from '../core/failure';
import { useApp } from './AppState';
import { useCommands } from './commands';
import { createSong } from './startSong';
import { openRoute } from './openRoute';

/** Where "Record an idea" goes: Scraps, recording. Each request carries its own time, so one already acted on isn't acted on again. */
export function recordIdeaHref(madeAt: string = String(Date.now())): Href {
  return { pathname: '/scraps', params: { record: madeAt } };
}

/** The commands Spotlight offers on every screen: New song and Record an idea, as the song list's buttons do them. */
export function useAppCommands(): void {
  const router = useRouter();
  const { storage, refresh } = useApp();
  const starting = useRef(false);
  async function newSong() {
    if (!storage || starting.current) return;
    starting.current = true;
    try {
      const song = await createSong(storage);
      void refresh();
      router.push({ pathname: '/song/[id]', params: { id: song.id } });
    } catch (e) {
      Alert.alert("Couldn't make the song", errorDetail(e));
    } finally {
      starting.current = false;
    }
  }
  useCommands(
    [
      { id: 'new-song', title: 'New song', keywords: ['start', 'write', 'create', 'add'], key: { input: 'n', modifiers: ['command'], title: 'New song' }, run: () => void newSong() },
      { id: 'record-idea', title: 'Record an idea', subtitle: 'Saves it to Scraps', keywords: ['voice memo', 'quick', 'capture', 'scrap'], key: { input: 'r', modifiers: ['command'], title: 'Record an idea' }, run: () => openRoute(router, recordIdeaHref()) },
    ],
    { active: !!storage },
  );
}
