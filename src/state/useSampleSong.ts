import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { renderNotes } from '../core/noteSound';
import { SAMPLE_MELODY, SAMPLE_MELODY_VOICE, SAMPLE_SECONDS, SAMPLE_TAKE, addsSample, sampleSong } from '../core/sampleSong';
import { addTake } from '../core/song';
import { OUTPUT_RATE } from '../core/synth';
import { useApp } from './AppState';
import type { Storage } from './storage';
import { drive, saveAsTake } from './synth';

/**
 * Puts the sample song in the list on a device's first launch (`addsSample`, src/core/sampleSong.ts), once:
 * deleting it doesn't bring it back. Its tracks are played by the app's own instruments, which make their
 * sound when it's opened (useNoteSound.ts, useDrums.ts), and its one take is its melody made into a
 * recording here. Without that (a build with no engine) it has its tracks and no take.
 */
async function addSampleSong(storage: Storage): Promise<void> {
  // One deleted here or on another device isn't put back.
  const deleted = await storage.library.deletedSongs();
  if (deleted.songs.length + deleted.unreadable.length > 0) return;
  const song = await storage.library.saveSong(sampleSong(new Date()), null);
  if (!SongAudio) return;
  try {
    const samples = await drive(renderNotes(SAMPLE_MELODY, SAMPLE_MELODY_VOICE, SAMPLE_SECONDS, OUTPUT_RATE), { onProgress: () => undefined, cancelled: () => false }, 0, 1);
    const take = await saveAsTake(song, samples, OUTPUT_RATE, SAMPLE_TAKE, '', storage, null);
    // Read again: it may have been opened and changed while its take was made.
    const now = await storage.library.loadSong(song.id);
    if (!now) return;
    await storage.library.saveSong(addTake(now, take, new Date()), now);
  } catch {
    // The song is there without its take.
  }
}

export function useSampleSong(): void {
  const { storage, settings, updateSettings, songs, listed, unreadable, error, refresh } = useApp();
  const started = useRef(false);
  const add = !!storage && !storage.songsAway && !error && addsSample({ added: settings.sampleAdded, walkthroughSeen: settings.walkthroughSeen, listed, songs: songs.length, unreadable, web: Platform.OS === 'web' });
  // Any first launch counts, one that found songs too: emptying the list later doesn't bring the sample in.
  const past = listed && !error && !!storage && !settings.sampleAdded && !add;
  useEffect(() => {
    if (started.current || !storage || (!add && !past)) return;
    started.current = true;
    void (async () => {
      await updateSettings({ sampleAdded: true });
      if (!add) return;
      await addSampleSong(storage).catch(() => undefined);
      await refresh();
    })();
  }, [add, past, storage, updateSettings, refresh]);
}
