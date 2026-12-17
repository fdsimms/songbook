import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { failureText } from '../core/failure';
import { markUsed, type Scrap } from '../core/scraps';
import { useApp } from '../state/AppState';
import { scrapToNewSong } from '../state/useScraps';
import { Body, Button } from './kit';
import { space, useColors } from './theme';

/**
 * Start a song, on an open scrap in the rummage bin: a new song with the scrap's words as its lyrics, or
 * its recording as the first take (`scrapToNewSong`), then opened. The scrap stays in the bin, noted as
 * used in the new song, as one used from a song's Lyrics tab is. `latest` gives the scrap with what's
 * typed in its fields saved, so words changed a moment ago go in.
 */
export function StartSongFromScrap({ latest, onSave, disabled }: { latest: () => Scrap; onSave: (scrap: Scrap) => void; disabled?: boolean }) {
  const c = useColors();
  const router = useRouter();
  const { storage, refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (!storage) return;
    const scrap = latest();
    setBusy(true);
    setError(null);
    try {
      const now = new Date();
      const song = await scrapToNewSong(storage, scrap, now);
      // Onto the scrap as its file has it now, since another device may have changed it meanwhile, unless
      // the words just typed here are newer and still being saved.
      const file = await storage.library.loadScrap(scrap.id).catch(() => scrap);
      const fresh = file && file.updatedAt < scrap.updatedAt ? scrap : file;
      if (fresh) onSave(markUsed(fresh, { id: song.id, title: song.title }, now));
      await refresh();
      router.push({ pathname: '/song/[id]', params: scrap.audio ? { id: song.id, tab: 'takes' } : { id: song.id } });
    } catch (e) {
      setError(failureText("Couldn't start a song from this scrap.", e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.xs }}>
      <Button title="Start a song" icon="plus" kind="primary" busy={busy} disabled={disabled || !storage} onPress={() => void start()} />
      {error ? <Body style={{ color: c.danger }}>{error}</Body> : null}
    </View>
  );
}
