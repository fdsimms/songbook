import { useIsFocused, useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addToAlbum, albumProgress, albumSongs, editAlbum, KIND_LABEL, moveInAlbum, removeFromAlbum, UNTITLED_ALBUM } from '../../core/album';
import { errorDetail } from '../../core/failure';
import { searchSongs } from '../../core/search';
import type { AlbumKind } from '../../core/types';
import { useApp } from '../../state/AppState';
import { lastAlbum, useAlbum } from '../../state/useAlbums';
import { CoverEditor } from '../album/CoverEditor';
import { MasteringRow } from '../album/MasteringRow';
import { ReleaseDate } from '../album/ReleaseDate';
import { DragGrip, DragRow, DragScrollView, useDragRows } from '../DragRows';
import { Body, Button, Card, Divider, Field, Gone, IconButton, Label, Notice, Segmented } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { PickSongRow } from '../PickSongRow';
import { useSongPreviews } from '../../state/songPlay';
import { AlbumPageSkeleton } from '../skeletons/AlbumPage';
import { SongTile } from '../SongTile';
import { CoverBadge, StatusBadge } from '../StatusBadge';
import { size, space, useColors, useContentMax, weight } from '../theme';

const KINDS: AlbumKind[] = ['album', 'ep'];

/** One album or EP: its cover art and details, its songs in track order (dragged, or taken off), and adding more. */
export function AlbumScreen({ id }: { id: string }) {
  const contentWidth = useContentMax(COLUMN.list);
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs, reading } = useApp();
  const { album, missing, saveError, change, flush } = useAlbum(id);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const previews = useSongPreviews(songs, useIsFocused() && adding);
  const live = album ? albumSongs(album, songs) : [];
  const move = (from: number, to: number) => {
    if (live[from] && live[to]) change((a) => moveInAlbum(a, live[from].index, live[to].index, new Date()));
  };
  const drag = useDragRows(live.map(({ song }) => song.id), move);

  if (missing) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader />
        <Gone what="album" />
      </View>
    );
  }
  // The songs too, or an album with songs on it would say it has none.
  if (!album || reading) return <AlbumPageSkeleton known={album ?? lastAlbum(id)} />;
  const now = () => new Date();

  function confirmDelete() {
    const remove = async () => {
      if (!storage || !album) return;
      try {
        await flush();
        await storage.library.deleteAlbum((await storage.library.loadAlbum(album.id)) ?? album);
      } catch (e) {
        Alert.alert("Couldn't delete the album", errorDetail(e));
        return;
      }
      router.back();
    };
    if (Platform.OS === 'web') return void remove();
    Alert.alert(`Delete "${album!.name}"?`, 'The songs on it stay where they are.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove() },
    ]);
  }

  async function openMastering() {
    await flush();
    router.push({ pathname: '/mastering/[id]', params: { id } });
  }

  async function open(songId: string) {
    await flush();
    router.push({ pathname: '/song/[id]', params: { id: songId } });
  }

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={album.name.trim() || UNTITLED_ALBUM} />
      <DragScrollView
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        {saveError ? <Notice text={saveError} /> : null}
        <CoverEditor album={album} change={change} flush={flush} />

        <View style={{ gap: space.md }}>
          <Field
            label="Name"
            value={album.name}
            onChangeText={(name) => change((a) => editAlbum(a, { name }, now()))}
            // A new album's "Untitled album" is selected, so typing replaces it; a name left blank gets it back.
            selectTextOnFocus={album.name === UNTITLED_ALBUM}
            onBlur={() => {
              if (!album.name.trim()) change((a) => editAlbum(a, { name: UNTITLED_ALBUM }, now()));
            }}
            returnKeyType="done"
          />
          <View style={{ gap: space.xs }}>
            <Label>Album or EP</Label>
            <Segmented options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} value={album.kind} onChange={(kind) => change((a) => editAlbum(a, { kind }, now()))} />
          </View>
          <ReleaseDate value={album.releaseDate} onChange={(releaseDate) => change((a) => editAlbum(a, { releaseDate }, now()))} />
          <Field label="Notes" optional multiline value={album.notes} placeholder="e.g. Record at Dan's in March" onChangeText={(notes) => change((a) => editAlbum(a, { notes }, now()))} />
        </View>

        <View style={{ gap: space.sm }}>
          <Label>Songs</Label>
          <Body soft>{live.length === 0 ? 'No songs on it yet. Add them in track order.' : albumProgress(album, songs)}</Body>
          {live.length > 0 ? (
            <Card>
              {live.map(({ index, song }, n) => (
                <DragRow key={song.id} rows={drag} id={song.id}>
                  {n > 0 ? <Divider inset={space.lg} /> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingRight: space.xs, minHeight: 56 }}>
                    <DragGrip rows={drag} id={song.id} name={song.title} hint="Drag up or down to change its track number." onStep={(by) => move(n, n + by)} />
                    {/* Its track number, in the song's color. */}
                    <View style={{ marginRight: space.sm }}>
                      <SongTile color={song.color} text={String(n + 1)} side={36} />
                    </View>
                    {/* The badges sit under the title, so the title keeps its width on the narrowest phone. */}
                    <View style={{ flex: 1, minWidth: 0, gap: space.xs, paddingVertical: space.sm }}>
                      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }} numberOfLines={2} onPress={() => void open(song.id)}>
                        {song.title}
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                        <StatusBadge status={song.status} />
                        {song.kind === 'cover' ? <CoverBadge /> : null}
                      </View>
                    </View>
                    <IconButton icon="minus.circle" label={`Take ${song.title} off the album`} color={c.danger} onPress={() => change((a) => removeFromAlbum(a, song.id, now()))} fallback="⊖" />
                  </View>
                </DragRow>
              ))}
            </Card>
          ) : null}
          {live.length > 0 ? <Body soft>Tap a song to open it.</Body> : null}
        </View>

        {live.length > 0 ? <MasteringRow album={album} onOpen={() => void openMastering()} /> : null}

        <View style={{ gap: space.sm }}>
          {adding ? (
            <Card style={{ padding: space.lg, gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Label style={{ flex: 1 }}>Add songs</Label>
                <Button
                  title="Done"
                  kind="ghost"
                  onPress={() => {
                    // The play buttons go with the list, so nothing is left playing with no way to pause it.
                    void previews.stop();
                    setAdding(false);
                  }}
                />
              </View>
              {previews.message ? <Notice text={previews.message} /> : null}
              <Field label="Search" value={query} onChangeText={setQuery} placeholder="e.g. porch" />
              {searchSongs(songs, query).map(({ song, line }) => {
                const on = album.songIds.includes(song.id);
                return <PickSongRow key={song.id} song={song} line={line} query={query} {...previews.of(song)} note={on ? 'On this album' : undefined} disabled={on} onAdd={() => change((a) => addToAlbum(a, song.id, now()))} />;
              })}
            </Card>
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <Button title="Add songs" icon="plus" onPress={() => setAdding(true)} />
            </View>
          )}
        </View>

        <View style={{ flexDirection: 'row' }}>
          <Button title="Delete album" icon="trash" kind="danger" onPress={confirmDelete} />
        </View>
      </DragScrollView>
    </View>
  );
}
