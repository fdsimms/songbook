import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { failureText } from '../../core/failure';
import { mergeSongInto } from '../../core/mergeSongs';
import { UNTITLED } from '../../core/song';
import type { SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { Body, Gone } from '../kit';
import { GhostText, Skeleton } from '../Skeleton';
import { SongChoiceList } from '../SongChoiceList';
import { size, space, useColors } from '../theme';

/**
 * Picking the song another one is merged into (the song screen's More, Merge into another song;
 * src/core/mergeSongs.ts). The song screen has saved and stopped before opening this. Once merged, the
 * song merged into opens in the merged one's place, saying so.
 */
export function MergePicker({ fromId }: { fromId: string }) {
  const c = useColors();
  const router = useRouter();
  const { songs, reading, storage, refresh } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [into, setInto] = useState<string | null>(null);
  const busy = into !== null;
  const from = songs.find((s) => s.id === fromId);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  const fromTitle = from?.title.trim() || UNTITLED;
  const others = useMemo(() => songs.filter((s) => s.id !== fromId), [songs, fromId]);

  async function merge(target: SongSummary) {
    if (!storage || busy) return;
    setInto(target.id);
    setError(null);
    try {
      await mergeSongInto(storage.library, fromId, target.id, new Date());
    } catch (e) {
      setError(failureText("Couldn't merge the songs.", e));
      setInto(null);
      return;
    }
    await refresh();
    // Close this sheet, then open the song merged into in place of the one that's gone.
    // It may have been closed while the merge ran, and a second dismiss would take the screen under it.
    if (open.current) router.dismiss();
    router.replace({ pathname: '/song/[id]', params: { id: target.id, merged: fromTitle } });
  }

  function confirm(target: SongSummary) {
    if (Platform.OS === 'web') return void merge(target);
    const intoTitle = target.title.trim() || UNTITLED;
    Alert.alert(
      `Merge "${fromTitle}" into "${intoTitle}"?`,
      `Its lyrics go after the lyrics of "${intoTitle}", and its takes and tracks are added there. "${fromTitle}" then moves to Recently Deleted in Settings, where you can bring it back.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Merge', onPress: () => void merge(target) },
      ],
    );
  }

  // Nothing while it's merged and the sheet is closing.
  if (!from && !reading) return busy ? null : <Gone what="song" />;

  return (
    <SongChoiceList
      songs={others}
      header={
        from ? (
          <>
            <Body>Merge "{fromTitle}" into:</Body>
            <Text style={{ color: c.inkSoft, fontSize: size.small }}>Its lyrics, takes and tracks are added to the song you pick. "{fromTitle}" then moves to Recently Deleted.</Text>
          </>
        ) : (
          <Skeleton label="Loading the song" style={{ gap: space.md }}>
            <GhostText style={{ fontSize: size.body }}>Merge "Long way home" into:</GhostText>
            <View>
              <GhostText style={{ fontSize: size.small }}>Its lyrics, takes and tracks are added to the song</GhostText>
              <GhostText style={{ fontSize: size.small }}>you pick. Then it moves to Recently Deleted.</GhostText>
            </View>
          </Skeleton>
        )
      }
      error={error}
      disabled={busy}
      busyId={into}
      emptyTitle="No other songs yet"
      labelFor={(s) => `Merge into ${s.title.trim() || UNTITLED}`}
      onPick={confirm}
    />
  );
}
