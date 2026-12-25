import { useIsFocused } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import { COLUMN } from '../core/layout';
import { searchSongs } from '../core/search';
import type { SongSummary } from '../core/types';
import { useApp } from '../state/AppState';
import { useSongPreviews } from '../state/songPlay';
import { Empty, Notice } from './kit';
import { SongChoicesSkeleton } from './skeletons/Picks';
import { SongChoiceRow } from './SongChoiceRow';
import { radius, size, space, useColors, useContentMax } from './theme';

/**
 * The searchable list of songs to pick one from, in a sheet (Merge into a song, Add to a song). Search
 * looks where the song list's does, and each song can be played before it's picked.
 */
export function SongChoiceList({
  songs,
  header,
  error,
  disabled,
  busyId,
  emptyTitle,
  labelFor,
  onPick,
}: {
  /** The songs that can be picked. */
  songs: readonly SongSummary[];
  /** What's said above the search field. */
  header: React.ReactNode;
  error: string | null;
  disabled: boolean;
  /** The song picked, while what was picked for it is done; null when nothing is. */
  busyId: string | null;
  /** Said when there are no songs to pick at all. */
  emptyTitle: string;
  labelFor: (title: SongSummary) => string;
  /** Called with whatever was playing already stopped. */
  onPick: (song: SongSummary) => void;
}) {
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const { reading } = useApp();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => searchSongs(songs, query), [songs, query]);
  const previews = useSongPreviews(songs, useIsFocused());

  return (
    <FlatList
      data={shown}
      keyExtractor={(m) => m.song.id}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.lg, gap: space.sm, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      ListHeaderComponent={
        <View style={{ gap: space.md, paddingBottom: space.sm }}>
          {header}
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search songs"
            placeholderTextColor={c.inkFaint}
            accessibilityLabel="Search songs"
            style={{ backgroundColor: c.fill, color: c.ink, borderRadius: radius.sm, paddingHorizontal: space.md, minHeight: 40, fontSize: size.body }}
          />
          {error || previews.message ? <Notice text={(error ?? previews.message)!} /> : null}
        </View>
      }
      ListEmptyComponent={reading ? <SongChoicesSkeleton /> : <Empty title={songs.length === 0 ? emptyTitle : 'No songs match'} />}
      renderItem={({ item: { song, line } }) => (
        <SongChoiceRow
          song={song}
          line={line}
          query={query}
          label={labelFor(song)}
          disabled={disabled}
          busy={busyId === song.id}
          {...previews.of(song)}
          onPick={() => void previews.stop().then(() => onPick(song))}
        />
      )}
    />
  );
}
