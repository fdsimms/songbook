import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import type { SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { Body, Button, Card, Divider, Empty } from '../kit';
import { size, space, useColors, weight } from '../theme';

/** Songs that were deleted, to bring back or delete for good. */
export function Deleted() {
  const c = useColors();
  const { storage, refresh } = useApp();
  const [songs, setSongs] = useState<SongSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!storage) return;
    try {
      setSongs(await storage.library.deletedSongs());
    } catch (e) {
      setError(`Couldn't read Recently Deleted. ${e instanceof Error ? e.message : ''}`.trim());
    }
  }, [storage]);

  useEffect(() => {
    void load();
  }, [load]);

  async function restore(id: string) {
    if (!storage) return;
    try {
      await storage.library.restoreSong(id);
      await Promise.all([load(), refresh()]);
    } catch (e) {
      setError(`Couldn't bring the song back. ${e instanceof Error ? e.message : ''}`.trim());
    }
  }

  function emptyAll() {
    const go = async () => {
      if (!storage || !songs) return;
      try {
        // Only the songs shown: one deleted on the other device since stays until it has been seen.
        await storage.library.emptyDeleted(songs.map((s) => s.id));
        await load();
      } catch (e) {
        setError(`Couldn't delete the songs. ${e instanceof Error ? e.message : ''}`.trim());
      }
    };
    if (Platform.OS === 'web') return void go();
    Alert.alert('Delete these songs for good?', 'Their lyrics and recordings will be gone from every device. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete for good', style: 'destructive', onPress: () => void go() },
    ]);
  }

  if (songs && songs.length === 0) return <Empty title="Nothing here" body="Songs you delete wait here until you delete them for good." />;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.lg, gap: space.lg, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      {error ? <Body style={{ color: c.danger }}>{error}</Body> : null}
      {songs ? (
        <>
          <Card>
            {songs.map((s, i) => (
              <View key={s.id}>
                {i > 0 ? <Divider inset={space.lg} /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
                  <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
                    {s.title}
                  </Text>
                  <Button title="Bring back" onPress={() => void restore(s.id)} />
                </View>
              </View>
            ))}
          </Card>
          <Button title="Delete all for good" kind="danger" icon="trash" onPress={emptyAll} />
        </>
      ) : null}
    </ScrollView>
  );
}
