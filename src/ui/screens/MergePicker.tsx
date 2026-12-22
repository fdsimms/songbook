import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { failureText } from '../../core/failure';
import { COLUMN } from '../../core/layout';
import { mergeSongInto } from '../../core/mergeSongs';
import { UNTITLED } from '../../core/song';
import type { SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { Body, Empty, Gone, Notice } from '../kit';
import { CoverBadge, StatusBadge } from '../StatusBadge';
import { dim, radius, size, space, useColors, useContentMax, weight } from '../theme';

/**
 * Picking the song another one is merged into (the song screen's More, Merge into another song;
 * src/core/mergeSongs.ts). The song screen has saved and stopped before opening this. Once merged, the
 * song merged into opens in the merged one's place, saying so.
 */
export function MergePicker({ fromId }: { fromId: string }) {
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const router = useRouter();
  const { songs, storage, refresh } = useApp();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const from = songs.find((s) => s.id === fromId);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  const fromTitle = from?.title.trim() || UNTITLED;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const others = songs.filter((s) => s.id !== fromId);
    return q ? others.filter((s) => s.title.toLowerCase().includes(q)) : others;
  }, [songs, fromId, query]);

  async function merge(into: SongSummary) {
    if (!storage || busy) return;
    setBusy(true);
    setError(null);
    try {
      await mergeSongInto(storage.library, fromId, into.id, new Date());
    } catch (e) {
      setError(failureText("Couldn't merge the songs.", e));
      setBusy(false);
      return;
    }
    await refresh();
    // Close this sheet, then open the song merged into in place of the one that's gone.
    // It may have been closed while the merge ran, and a second dismiss would take the screen under it.
    if (open.current) router.dismiss();
    router.replace({ pathname: '/song/[id]', params: { id: into.id, merged: fromTitle } });
  }

  function confirm(into: SongSummary) {
    if (Platform.OS === 'web') return void merge(into);
    const intoTitle = into.title.trim() || UNTITLED;
    Alert.alert(
      `Merge "${fromTitle}" into "${intoTitle}"?`,
      `Its lyrics go after the lyrics of "${intoTitle}", and its takes and tracks are added there. "${fromTitle}" then moves to Recently Deleted in Settings, where you can bring it back.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Merge', onPress: () => void merge(into) },
      ],
    );
  }

  // Nothing while it's merged and the sheet is closing.
  if (!from) return busy ? null : <Gone what="song" />;

  return (
    <FlatList
      data={shown}
      keyExtractor={(s) => s.id}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.lg, gap: space.sm, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      ListHeaderComponent={
        <View style={{ gap: space.md, paddingBottom: space.sm }}>
          <Body>Merge "{fromTitle}" into:</Body>
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>Its lyrics, takes and tracks are added to the song you pick. "{fromTitle}" then moves to Recently Deleted.</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search songs"
            placeholderTextColor={c.inkFaint}
            accessibilityLabel="Search songs"
            style={{ backgroundColor: c.fill, color: c.ink, borderRadius: radius.sm, paddingHorizontal: space.md, minHeight: 40, fontSize: size.body }}
          />
          {error ? <Notice text={error} /> : null}
        </View>
      }
      ListEmptyComponent={<Empty title={songs.length <= 1 ? 'No other songs yet' : 'No songs match'} />}
      renderItem={({ item: s }) => (
        <Pressable
          onPress={() => confirm(s)}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`Merge into ${s.title.trim() || UNTITLED}`}
          style={({ pressed }) => ({
            backgroundColor: c.surface,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: c.border,
            padding: space.lg,
            gap: space.xs,
            opacity: pressed || busy ? dim.pressed : 1,
          })}
        >
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
            {s.title}
          </Text>
          <View style={{ flexDirection: 'row', gap: space.xs }}>
            <StatusBadge status={s.status} />
            {s.kind === 'cover' ? <CoverBadge /> : null}
          </View>
        </Pressable>
      )}
    />
  );
}
