import { useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addToSetlist, moveInSetlist, removeFromSetlist, renameSetlist, setlistSongs, setSetlistNotes } from '../../core/setlist';
import { searchSongs } from '../../core/search';
import { useApp } from '../../state/AppState';
import { useSetlist } from '../../state/useSetlists';
import { Body, Button, Card, Divider, Empty, Field, IconButton, Label, Notice } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { initialOf, SongTile } from '../SongTile';
import { size, space, useColors, useContentMax, weight } from '../theme';
import { errorDetail } from '../../core/failure';

/** One setlist: its name, its songs in order (moved up and down, or taken out), and adding more. */
export function SetlistScreen({ id }: { id: string }) {
  const contentWidth = useContentMax(COLUMN.list);
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs } = useApp();
  const { setlist, missing, saveError, change, flush } = useSetlist(id);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');

  if (missing) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader />
        <Empty title="This setlist isn't here anymore" body="It may have been deleted on another device." />
      </View>
    );
  }
  if (!setlist) return <ScreenHeader />;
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
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        {saveError ? <Notice text={saveError} /> : null}
        <Field label="Name" value={setlist.name} onChangeText={(name) => change((s) => renameSetlist(s, name, now()))} />
        <Field label="Notes" optional multiline value={setlist.notes} onChangeText={(notes) => change((s) => setSetlistNotes(s, notes, now()))} placeholder="e.g. The set ran long. Cut a song next time." />

        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Label style={{ flex: 1 }}>Songs</Label>
            {live.length > 0 ? <Button title="Perform" icon="music.mic" kind="primary" onPress={() => void perform(live[0].index)} /> : null}
          </View>
          {live.length === 0 ? <Body soft>No songs in it yet. Add them in the order you'll play them.</Body> : null}
          {live.length > 0 ? (
            <Card>
              {live.map(({ index, song }, n) => (
                <View key={`${index}:${song.id}`}>
                  {n > 0 ? <Divider inset={space.lg} /> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingLeft: space.md, paddingRight: space.xs, minHeight: 56 }}>
                    {/* Its place in the order, in the song's color. */}
                    <View style={{ marginRight: space.sm }}>
                      <SongTile color={song.color} text={String(n + 1)} side={36} />
                    </View>
                    <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: weight.medium }} numberOfLines={2} onPress={() => void perform(index)}>
                      {song.title}
                    </Text>
                    <IconButton icon="arrow.up" label={`Move ${song.title} up`} disabled={n === 0} onPress={() => change((s) => moveInSetlist(s, index, live[n - 1].index, now()))} fallback="↑" />
                    <IconButton icon="arrow.down" label={`Move ${song.title} down`} disabled={n === live.length - 1} onPress={() => change((s) => moveInSetlist(s, index, live[n + 1].index, now()))} fallback="↓" />
                    <IconButton icon="minus.circle" label={`Take ${song.title} out`} color={c.danger} onPress={() => change((s) => removeFromSetlist(s, index, now()))} fallback="−" />
                  </View>
                </View>
              ))}
            </Card>
          ) : null}
          {live.length > 0 ? <Body soft>Tap a song to start the performance view from it.</Body> : null}
        </View>

        <View style={{ gap: space.sm }}>
          {adding ? (
            <Card style={{ padding: space.lg, gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Label style={{ flex: 1 }}>Add songs</Label>
                <Button title="Done" kind="ghost" onPress={() => setAdding(false)} />
              </View>
              <Field label="Search" value={query} onChangeText={setQuery} placeholder="e.g. porch" />
              {searchSongs(songs, query).map(({ song }) => {
                const times = setlist.songIds.filter((x) => x === song.id).length;
                return (
                  <View key={song.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 }}>
                    <SongTile color={song.color} text={initialOf(song.title)} side={32} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.ink, fontSize: size.body }}>{song.title}</Text>
                      {times > 0 ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{times === 1 ? 'In the setlist' : `In the setlist ${times} times`}</Text> : null}
                    </View>
                    <IconButton icon="plus.circle.fill" label={`Add ${song.title}`} color={c.accent} onPress={() => change((s) => addToSetlist(s, song.id, now()))} fallback="+" />
                  </View>
                );
              })}
            </Card>
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <Button title="Add songs" icon="plus" onPress={() => setAdding(true)} />
            </View>
          )}
        </View>

        <View style={{ flexDirection: 'row' }}>
          <Button title="Delete setlist" icon="trash" kind="danger" onPress={confirmDelete} />
        </View>
      </ScrollView>
    </View>
  );
}
