import { useCallback, useEffect, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { inboxItems, type InboxItem } from '../core/inbox';
import { join } from '../core/library';
import { addTake, newSong } from '../core/song';
import { useApp } from './AppState';

/**
 * Recordings shared to Songbook from other apps (src/core/inbox.ts), and putting one into a song.
 * Read again whenever the app comes to the front, which is when a new one can have arrived.
 */
export function useInbox(): {
  items: InboxItem[];
  /** Makes a song named after the recording, with it as the first take. Returns the song's id. */
  toNewSong(item: InboxItem): Promise<string>;
  /** Adds the recording to a song as a take. */
  toSong(item: InboxItem, songId: string): Promise<void>;
  discard(item: InboxItem): Promise<void>;
  reload(): Promise<void>;
} {
  const { storage, refresh } = useApp();
  const [items, setItems] = useState<InboxItem[]>([]);
  const root = storage?.inboxRoot ?? null;

  const reload = useCallback(async () => {
    if (!storage || !root) return;
    try {
      const names = await storage.files.list(root);
      const details: Record<string, string | null> = {};
      for (const n of names.filter((n) => n.endsWith('.json'))) details[n] = await storage.files.readText(join(root, n));
      setItems(inboxItems(names, details));
    } catch {
      setItems([]);
    }
  }, [storage, root]);

  useEffect(() => {
    void reload();
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void reload());
    return () => sub.remove();
  }, [reload]);

  const take = useCallback(
    async (item: InboxItem, songId: string) => {
      if (!storage || !root) throw new Error('Songs aren’t open yet.');
      const lib = storage.library;
      const song = await lib.loadSong(songId);
      if (!song) throw new Error('That song isn’t there anymore.');
      const from = join(root, item.file);
      const duration = SongAudio ? await SongAudio.duration(from) : 0;
      const now = new Date();
      const t = await lib.importRecording(songId, from, duration, item.name, now);
      await lib.saveSong(addTake(song, t, now), song);
      await storage.files.remove(join(root, `${item.id}.json`)).catch(() => undefined);
    },
    [storage, root],
  );

  const toNewSong = useCallback(
    async (item: InboxItem) => {
      if (!storage) throw new Error('Songs aren’t open yet.');
      const song = await storage.library.saveSong(newSong(item.name, new Date()), null);
      await take(item, song.id);
      await Promise.all([reload(), refresh()]);
      return song.id;
    },
    [storage, take, reload, refresh],
  );

  const toSong = useCallback(
    async (item: InboxItem, songId: string) => {
      await take(item, songId);
      await Promise.all([reload(), refresh()]);
    },
    [take, reload, refresh],
  );

  const discard = useCallback(
    async (item: InboxItem) => {
      if (!storage || !root) return;
      await storage.files.remove(join(root, item.file));
      await storage.files.remove(join(root, `${item.id}.json`)).catch(() => undefined);
      await reload();
    },
    [storage, root, reload],
  );

  return { items, toNewSong, toSong, discard, reload };
}
