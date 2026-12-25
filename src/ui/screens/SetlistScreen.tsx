import { useIsFocused, useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addBreak, addToSetlist, renameSetlist, setlistSongs, setSetlistNotes } from '../../core/setlist';
import { searchSongs } from '../../core/search';
import { useApp } from '../../state/AppState';
import { lastSetlist, useSetlist } from '../../state/useSetlists';
import { DragScrollView } from '../DragRows';
import { Button, Card, Field, Gone, Label, Notice } from '../kit';
import { NameField } from '../NameField';
import { ScreenHeader } from '../ScreenHeader';
import { PickSongRow } from '../PickSongRow';
import { SetlistPageSkeleton } from '../skeletons/SetlistPage';
import { useSongPreviews } from '../../state/songPlay';
import { SetlistGigSheet } from '../SetlistGigSheet';
import { SetlistRows } from '../SetlistRows';
import { space, useContentMax } from '../theme';
import { errorDetail } from '../../core/failure';

/** One setlist: its name, its songs and breaks in order (SetlistRows.tsx), and adding more. */
export function SetlistScreen({ id }: { id: string }) {
  const contentWidth = useContentMax(COLUMN.list);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs, reading } = useApp();
  const { setlist, missing, saveError, change, flush } = useSetlist(id);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const previews = useSongPreviews(songs, useIsFocused() && adding);
  const [gigFor, setGigFor] = useState<string | null>(null);

  if (missing) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader />
        <Gone what="setlist" />
      </View>
    );
  }
  // The songs too, or a setlist with songs in it would say it has none.
  if (!setlist || reading) return <SetlistPageSkeleton known={setlist ?? lastSetlist(id)} />;
  const live = setlistSongs(setlist, songs);
  const now = () => new Date();

  function confirmDelete() {
    const remove = async () => {
      if (!storage || !setlist) return;
      try {
        // A change still being saved would write the file again after it's deleted.
        await flush();
        await storage.library.deleteSetlist(setlist.id);
      } catch (e) {
        Alert.alert("Couldn't delete the setlist", errorDetail(e));
        return;
      }
      router.back();
    };
    if (Platform.OS === 'web') return void remove();
    Alert.alert(`Delete "${setlist!.name}"?`, 'The songs in it stay where they are.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove() },
    ]);
  }

  async function perform(index: number) {
    await flush();
    router.push({ pathname: '/perform/[id]', params: { id: setlist!.songIds[index], setlist: setlist!.id, index: String(index) } });
  }

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={setlist.name.trim() || 'Setlist'} />
      <DragScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        {saveError ? <Notice text={saveError} /> : null}
        <NameField key={setlist.id} value={setlist.name} onName={(name) => change((s) => renameSetlist(s, name, now()))} />
        <Field label="Notes" optional multiline value={setlist.notes} onChangeText={(notes) => change((s) => setSetlistNotes(s, notes, now()))} placeholder="e.g. The set ran long. Cut a song next time." />

        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Label style={{ flex: 1 }}>Songs</Label>
            {live.length > 0 ? <Button title="Perform" icon="music.mic" kind="primary" onPress={() => void perform(live[0].index)} /> : null}
          </View>
          <SetlistRows setlist={setlist} songs={songs} change={change} onPlay={(index) => void perform(index)} onGig={setGigFor} />
        </View>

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
                const times = setlist.songIds.filter((x) => x === song.id).length;
                return <PickSongRow key={song.id} song={song} line={line} query={query} {...previews.of(song)} note={times === 0 ? undefined : times === 1 ? 'In the setlist' : `In the setlist ${times} times`} onAdd={() => change((s) => addToSetlist(s, song.id, now()))} />;
              })}
            </Card>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Button title="Add songs" icon="plus" onPress={() => setAdding(true)} />
              {live.length > 0 ? <Button title="Add a break" icon="cup.and.saucer" onPress={() => change((s) => addBreak(s, now()))} /> : null}
            </View>
          )}
        </View>

        <View style={{ flexDirection: 'row' }}>
          <Button title="Delete setlist" icon="trash" kind="danger" onPress={confirmDelete} />
        </View>
      </DragScrollView>
      <SetlistGigSheet songId={gigFor} onClose={() => setGigFor(null)} setlist={setlist} change={change} />
    </View>
  );
}
