import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { inboxItems, type InboxItem } from '../core/inbox';
import { join } from '../core/library';
import { asReference } from '../core/cover';
import { onNewTracks } from '../core/roundTrip';
import { addTake, newSong } from '../core/song';
import { useApp } from './AppState';

/** How a recording goes into a song: as a take, as a take on a new track of its own, or as a reference (src/core/cover.ts). */
export type InboxAs = 'take' | 'track' | 'reference';

/**
 * Recordings shared to Tinpan from other apps (src/core/inbox.ts), and putting one into a song.
 * Read again whenever the app comes to the front, which is when a new one can have arrived.
 */
export function useInbox(): {
  items: InboxItem[];
  /** Whether the inbox has been read once, so an empty list means there's nothing waiting. */
  loaded: boolean;
  /** Makes a song named after the recording, with it as the first take. Returns the song's id. */
  toNewSong(item: InboxItem): Promise<string>;
  /** Adds the recording to a song as a take, as a take on a new track of its own from the song's start, or as a reference. */
  toSong(item: InboxItem, songId: string, as?: InboxAs): Promise<void>;
  discard(item: InboxItem): Promise<void>;
  reload(): Promise<void>;
} {
  const { storage, refresh } = useApp();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const root = storage?.inboxRoot ?? null;
  // Each file's length is read once: the list is read again whenever the app comes to the front.
  const lengths = useRef(new Map<string, number | null>());

  const reload = useCallback(async () => {
    if (!storage || !root) return;
    try {
      const names = await storage.files.list(root);
      const details: Record<string, string | null> = {};
      for (const n of names.filter((n) => n.endsWith('.json'))) details[n] = await storage.files.readText(join(root, n));
      const listed = inboxItems(names, details);
      for (const item of listed) {
        if (lengths.current.has(item.file)) continue;
        lengths.current.set(item.file, SongAudio ? await SongAudio.duration(join(root, item.file)).catch(() => null) : null);
      }
      setItems(listed.map((item) => ({ ...item, duration: lengths.current.get(item.file) ?? null })));
    } catch {
      setItems([]);
    }
    setLoaded(true);
  }, [storage, root]);

  useEffect(() => {
    void reload();
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void reload());
    return () => sub.remove();
  }, [reload]);

  const take = useCallback(
    async (item: InboxItem, songId: string, as: InboxAs = 'take') => {
      if (!storage || !root) throw new Error('Songs aren’t open yet.');
      const lib = storage.library;
      const song = await lib.loadSong(songId);
      if (!song) throw new Error('That song isn’t there anymore.');
      const from = join(root, item.file);
      const duration = SongAudio ? await SongAudio.duration(from) : 0;
      const now = new Date();
      const t = await lib.importRecording(songId, from, duration, item.name, now);
      await lib.saveSong(as === 'track' ? onNewTracks(song, [t], now) : addTake(song, as === 'reference' ? asReference(t) : t, now), song);
      await storage.files.remove(join(root, `${item.id}.json`)).catch(() => undefined);
    },
    [storage, root],
  );

  const toNewSong = useCallback(
    async (item: InboxItem) => {
      if (!storage || !root) throw new Error('Songs aren’t open yet.');
      // Checked before the song is made, so a recording that can't be added doesn't leave an empty song behind.
      const from = join(root, item.file);
      if (!(await storage.files.exists(from))) throw new Error('This recording isn’t waiting anymore. It may already be in a song.');
      if (SongAudio) await SongAudio.duration(from);
      const song = await storage.library.saveSong(newSong(item.name, new Date()), null);
      await take(item, song.id);
      await Promise.all([reload(), refresh()]);
      return song.id;
    },
    [storage, root, take, reload, refresh],
  );

  const toSong = useCallback(
    async (item: InboxItem, songId: string, as: InboxAs = 'take') => {
      await take(item, songId, as);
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

  return { items, loaded, toNewSong, toSong, discard, reload };
}
