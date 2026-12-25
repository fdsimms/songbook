import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { failureText } from '../core/failure';
import { markUsed, type Scrap } from '../core/scraps';
import { useApp } from '../state/AppState';
import { scrapToNewSong } from '../state/useScraps';
import { Button, Icon, IconButton } from './kit';
import type { ScrapLook } from './ScrapFace';
import { space } from './theme';
import { useBusy } from './useBusy';

/**
 * Start a song, on a scrap in the rummage bin: a new song with the scrap's words as its lyrics, or
 * its recording as the first take (`scrapToNewSong`), then opened. The scrap stays in the bin, noted as
 * used in the new song, as one used from a song's Lyrics tab is. `latest` gives the scrap with what's
 * typed in its fields saved, so words changed a moment ago go in. With `look` it's the round button on the
 * scrap's block, in its colors, and without it the wide one under an open scrap's fields.
 */
export function StartSongFromScrap({ latest, onSave, disabled, look, onError }: { latest: () => Scrap; onSave: (scrap: Scrap, base: Scrap) => void; disabled?: boolean; look?: ScrapLook; /** Given why it couldn't, for the scrap to show. */ onError: (message: string | null) => void }) {
  const router = useRouter();
  const { storage, refresh } = useApp();
  const { busy, run } = useBusy();
  const starting = busy.has('song');

  async function start() {
    if (!storage) return;
    const scrap = latest();
    onError(null);
    try {
      const now = new Date();
      const song = await scrapToNewSong(storage, scrap, now);
      // Onto the scrap as its file has it now, since another device may have changed it meanwhile, unless
      // the words just typed here are newer and still being saved.
      const file = await storage.library.loadScrap(scrap.id).catch(() => scrap);
      const fresh = file && file.updatedAt < scrap.updatedAt ? scrap : file;
      if (fresh) onSave(markUsed(fresh, { id: song.id, title: song.title }, now), fresh);
      await refresh();
      router.push({ pathname: '/song/[id]', params: scrap.audio ? { id: song.id, tab: 'takes' } : { id: song.id } });
    } catch (e) {
      onError(failureText("Couldn't start a song from this scrap.", e));
    }
  }

  const off = disabled || !storage;
  if (!look) return <Button title="Start a song" icon="plus" kind="primary" busy={starting} disabled={off} onPress={() => void run('song', start)} />;
  return (
    <IconButton label="Start a song from this scrap" color={look.ink} background={look.wash} disabled={off} busy={starting} onPress={() => void run('song', start)}>
      {/* A note with a plus at its corner, which no symbol has. */}
      <View style={{ flexDirection: 'row' }}>
        <Icon name="music.note" color={look.ink} size={20} fallback="♪" />
        <View style={{ marginLeft: -space.xs }}>
          <Icon name="plus" color={look.ink} size={11} fallback="+" />
        </View>
      </View>
    </IconButton>
  );
}
