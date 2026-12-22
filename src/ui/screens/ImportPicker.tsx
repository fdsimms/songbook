import { useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { failureText } from '../../core/failure';
import { useApp } from '../../state/AppState';
import { useInbox, type InboxAs } from '../../state/useInbox';
import { Body, Empty, Notice, Segmented } from '../kit';
import { HelpLabel } from '../song/EffectParts';
import { CoverBadge, StatusBadge } from '../StatusBadge';
import { dim, radius, size, space, useColors, useContentMax, weight } from '../theme';

/** Picking the song a shared recording goes into. It's added as a take (on a track of its own, if picked), and the song opens. */
export function ImportPicker({ itemId }: { itemId: string }) {
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const router = useRouter();
  const { songs } = useApp();
  const { items, loaded, toSong } = useInbox();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [as, setAs] = useState<InboxAs>('take');
  const item = items.find((i) => i.id === itemId);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? songs.filter((s) => s.title.toLowerCase().includes(q)) : songs;
  }, [songs, query]);

  async function pick(songId: string) {
    if (!item || busy) return;
    setBusy(true);
    setError(null);
    try {
      await toSong(item, songId, as);
      // Close this sheet, then open the song over the list (replacing would open the song as a sheet).
      // It may have been closed while this ran, and a second dismiss would take the screen under it.
      if (open.current) router.dismiss();
      router.push({ pathname: '/song/[id]', params: { id: songId, tab: as === 'track' ? 'layers' : 'takes' } });
    } catch (e) {
      setError(failureText("Couldn't add it.", e));
      setBusy(false);
    }
  }

  // Nothing while the inbox is first read, or once the pick has added it and the sheet is closing.
  if (!loaded || (!item && busy)) return null;
  if (!item) return <Empty title="This recording isn't waiting anymore" body="It may already be in a song." />;

  return (
    <FlatList
      data={shown}
      keyExtractor={(s) => s.id}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.lg, gap: space.sm, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      ListHeaderComponent={
        <View style={{ gap: space.md, paddingBottom: space.sm }}>
          <HelpLabel
            name="Add as"
            text={
              as === 'track'
                ? 'A take on a track of its own, starting at the beginning of the song. For a track sent back from Logic, exported from the start of the project.'
                : as === 'reference'
                  ? "A reference is someone else's recording: the original of a cover, to learn it from, or a finished song to compare your mix with. It stays out of Share mix."
                  : undefined
            }
          >
            <Body>Add "{item.name}" to:</Body>
          </HelpLabel>
          <Segmented
            options={[
              { value: 'take', label: 'As a take' },
              { value: 'track', label: 'On a new track' },
              { value: 'reference', label: 'As a reference' },
            ]}
            value={as}
            onChange={setAs}
          />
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
      ListEmptyComponent={<Empty title={songs.length === 0 ? 'No songs yet' : 'No songs match'} />}
      renderItem={({ item: s }) => (
        <Pressable
          onPress={() => void pick(s.id)}
          disabled={busy}
          accessibilityRole="button"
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
