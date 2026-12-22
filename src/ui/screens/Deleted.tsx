import React, { useCallback, useEffect, useState } from 'react';
import { COLUMN } from '../../core/layout';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { failureText } from '../../core/failure';
import type { DeletedSong } from '../../core/library';
import { useApp } from '../../state/AppState';
import { Body, Button, Empty, Group, Notice, Row, usePageEnd } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { space, useContentMax } from '../theme';

/** Songs that were deleted, to bring back or delete for good. */
export function Deleted() {
  const pageEnd = usePageEnd();
  const contentWidth = useContentMax(COLUMN.form);
  const { storage, refresh } = useApp();
  const [songs, setSongs] = useState<DeletedSong[] | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!storage) return;
    try {
      const deleted = await storage.library.deletedSongs();
      setSongs(deleted.songs);
      setUnreadable(deleted.unreadable.length);
    } catch (e) {
      setError(failureText("Couldn't read Recently Deleted.", e));
    }
  }, [storage]);

  useEffect(() => {
    void load();
  }, [load]);

  async function restore(folder: string) {
    if (!storage) return;
    try {
      await storage.library.restoreSong(folder);
      await Promise.all([load(), refresh()]);
    } catch (e) {
      setError(failureText("Couldn't bring the song back.", e));
    }
  }

  function emptyAll() {
    const go = async () => {
      if (!storage || !songs) return;
      try {
        // Only the songs shown: one deleted on the other device since stays until it has been seen.
        await storage.library.emptyDeleted(songs.map((s) => s.folder));
        await load();
      } catch (e) {
        setError(failureText("Couldn't delete the songs.", e));
      }
    };
    if (Platform.OS === 'web') return void go();
    Alert.alert('Delete these songs for good?', 'Their lyrics and recordings will be gone from every device. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete for good', style: 'destructive', onPress: () => void go() },
    ]);
  }

  if (songs && songs.length === 0 && unreadable === 0) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader title="Recently Deleted" column={COLUMN.form} />
        <Empty icon="trash" fallback="🗑" title="Nothing here" body="Songs you delete wait here until you delete them for good." />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Recently Deleted" column={COLUMN.form} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: pageEnd, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        {error ? <Notice text={error} /> : null}
        {songs ? (
          <>
            {unreadable > 0 ? <Body soft>{unreadable === 1 ? '1 song is' : `${unreadable} songs are`} still downloading from iCloud, or couldn't be read.</Body> : null}
            {songs.length > 0 ? (
              <>
                <Group footer="Songs you delete wait here until you delete them for good.">
                  {songs.map((s) => (
                    <Row key={s.folder} title={s.title}>
                      <Button title="Bring back" icon="arrow.uturn.backward" onPress={() => void restore(s.folder)} />
                    </Row>
                  ))}
                </Group>
                <Button title="Delete all for good" kind="danger" icon="trash" onPress={emptyAll} />
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
