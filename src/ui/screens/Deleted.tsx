import React, { useCallback, useEffect, useState } from 'react';
import { COLUMN } from '../../core/layout';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { DELETED_WAIT, deleteForGood } from '../../core/deleted';
import { failureText, unreadFilesText } from '../../core/failure';
import type { DeletedSong } from '../../core/library';
import type { DeletedScrap } from '../../core/scrapTrash';
import { useApp } from '../../state/AppState';
import { rereadScraps } from '../../state/useScraps';
import { DeletedScrapRow } from '../DeletedScrapRow';
import { Body, Button, Empty, Group, Notice, Row, usePageEnd } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { DeletedSkeleton } from '../skeletons/Deleted';
import { space, useContentMax } from '../theme';
import { useBusy } from '../useBusy';

/** Songs and scraps that were deleted, to bring back or delete for good. */
export function Deleted() {
  const pageEnd = usePageEnd();
  const contentWidth = useContentMax(COLUMN.form);
  const { storage, refresh, error: opening } = useApp();
  const appError = storage ? null : opening;
  const [deleted, setDeleted] = useState<{ songs: DeletedSong[]; scraps: DeletedScrap[]; unreadSongs: number; unreadScraps: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useBusy();

  const load = useCallback(async () => {
    if (!storage) return;
    try {
      const [songs, scraps] = await Promise.all([storage.library.deletedSongs(), storage.library.deletedScraps()]);
      setDeleted({ songs: songs.songs, scraps: scraps.scraps, unreadSongs: songs.unreadable.length, unreadScraps: scraps.unreadable.length });
    } catch (e) {
      setError(failureText("Couldn't read Recently Deleted.", e));
    }
  }, [storage]);

  useEffect(() => {
    void load();
  }, [load]);

  async function restore(what: 'song' | 'scrap', name: string) {
    if (!storage) return;
    try {
      if (what === 'song') await storage.library.restoreSong(name);
      else {
        await storage.library.restoreScrap(name);
        rereadScraps();
      }
      await Promise.all([load(), refresh()]);
    } catch (e) {
      setError(failureText(`Couldn't bring the ${what} back.`, e));
    }
  }

  function emptyAll() {
    if (!deleted) return;
    const { songs, scraps } = deleted;
    const go = async () => {
      if (!storage) return;
      try {
        // Only what's shown: one deleted on the other device since stays until it has been seen.
        await storage.library.emptyDeleted(songs.map((s) => s.folder));
        await storage.library.emptyDeletedScraps(scraps.map((s) => s.name));
      } catch (e) {
        setError(failureText("Couldn't delete everything.", e));
      }
      await load();
    };
    if (Platform.OS === 'web') return void run('all', go);
    const { title, body } = deleteForGood(songs.length, scraps.length);
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete for good', style: 'destructive', onPress: () => void run('all', go) },
    ]);
  }

  if (deleted && deleted.songs.length + deleted.scraps.length + deleted.unreadSongs + deleted.unreadScraps === 0) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader title="Recently Deleted" column={COLUMN.form} />
        <Empty icon="trash" fallback="🗑" title="Nothing here" body={DELETED_WAIT} />
      </View>
    );
  }

  const now = new Date();
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Recently Deleted" column={COLUMN.form} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: pageEnd, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        {error ?? appError ? <Notice text={(error ?? appError)!} /> : null}
        {deleted ? (
          <>
            {deleted.unreadSongs > 0 ? <Body soft>{unreadFilesText(deleted.unreadSongs, 'song')}</Body> : null}
            {deleted.unreadScraps > 0 ? <Body soft>{unreadFilesText(deleted.unreadScraps, 'scrap')}</Body> : null}
            {deleted.songs.length > 0 ? (
              <Group title="Songs" footer={deleted.scraps.length === 0 ? DELETED_WAIT : undefined}>
                {deleted.songs.map((s) => (
                  <Row key={s.folder} title={s.title}>
                    <Button title="Bring back" icon="arrow.uturn.backward" busy={busy.has(s.folder)} onPress={() => void run(s.folder, () => restore('song', s.folder))} />
                  </Row>
                ))}
              </Group>
            ) : null}
            {deleted.scraps.length > 0 ? (
              <Group title="Scraps" footer={DELETED_WAIT}>
                {deleted.scraps.map((s) => (
                  <DeletedScrapRow key={s.name} scrap={s} now={now} busy={busy.has(s.name)} onRestore={() => void run(s.name, () => restore('scrap', s.name))} />
                ))}
              </Group>
            ) : null}
            {deleted.songs.length + deleted.scraps.length > 0 ? <Button title="Delete all for good" kind="danger" icon="trash" busy={busy.has('all')} onPress={emptyAll} /> : null}
          </>
        ) : error ?? appError ? null : (
          <DeletedSkeleton />
        )}
      </ScrollView>
    </View>
  );
}
