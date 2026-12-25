import { useIsFocused } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { editMastering, masteringOf, PREVIEW_SECONDS, songOutcome, trimOf, type AlbumMastering } from '../../core/albumMaster';
import { albumSongs, editAlbum } from '../../core/album';
import { failureText } from '../../core/failure';
import { COLUMN } from '../../core/layout';
import { loudnessTarget } from '../../core/mixdown';
import { songColorOf } from '../../core/songColor';
import type { Song } from '../../core/types';
import { loadAlbumSongs, previewChanges, useAlbumMeasures } from '../../state/albumMaster';
import { useApp } from '../../state/AppState';
import { lastAlbum, useAlbum } from '../../state/useAlbums';
import { useFilePlayer } from '../../state/useFilePlayer';
import { BETWEEN_HINT, BETWEEN_OPTIONS, TRIM_HINT } from '../album/MasteringChoices';
import { MasteringSongRow } from '../album/MasteringSongRow';
import { ShareAlbumSheet } from '../album/ShareAlbumSheet';
import { Body, Button, Card, Divider, Gone, Label, Notice, Segmented } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { MasteringSkeleton } from '../skeletons/Mastering';
import { LOUDNESS_HINT, LOUDNESS_OPTIONS } from '../song/ShareChoices';
import { size, space, useColors, useContentMax } from '../theme';

/**
 * Mastering an album (src/core/albumMaster.ts): one loudness for every song, a trim for each, what goes
 * between songs, playing the changes between them, and Share album. Opened from the album's Mastering row.
 */
export function AlbumMasteringScreen({ id }: { id: string }) {
  const contentWidth = useContentMax(COLUMN.list);
  const c = useColors();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { storage, songs, reading } = useApp();
  const { album, missing, saveError, change } = useAlbum(id);
  const [full, setFull] = useState<Song[] | null>(null);
  const [sharing, setSharing] = useState(false);
  const [making, setMaking] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const previewKey = `album-changes:${id}`;
  const player = useFilePlayer(focused, (key) => key === previewKey);
  const measures = useAlbumMeasures(full, storage);

  // The songs read in full once the album's track list is known, and again when it or a song changes.
  const order = album ? album.songIds.join(',') : '';
  const versions = songs.map((s) => `${s.id}:${s.updatedAt}`).join(',');
  useEffect(() => {
    // Not before the song list is here: with none of its songs, the album would read as empty.
    if (!album || !storage || reading) return;
    let gone = false;
    void loadAlbumSongs(album, songs, storage).then((loaded) => {
      if (!gone) setFull(loaded);
    });
    return () => {
      gone = true;
    };
    // `order` and `versions` stand for the album's songs: an edit to the album's mastering doesn't read them again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, versions, storage, reading]);

  if (missing) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader />
        <Gone what="album" />
      </View>
    );
  }
  if (!album || reading) return <MasteringSkeleton known={album ?? lastAlbum(id)} />;
  const previewing = player.playingKey === previewKey;
  const mastering = masteringOf(album);
  const target = loudnessTarget(mastering.loudness);
  const edit = (changes: Parameters<typeof editMastering>[1]) => {
    // What was playing no longer matches the album, so it stops.
    if (previewing) void player.stop();
    change((a) => editAlbum(a, { mastering: editMastering(masteringOf(a), changes) }, new Date()));
  };

  async function playChanges() {
    if (!storage || !album || !full) return;
    if (previewing) {
      await player.stop();
      return;
    }
    setNote(null);
    setMaking('Getting ready');
    try {
      const made = await previewChanges(album, full, storage, setMaking);
      if (!made.ok) {
        setNote(made.reason);
        return;
      }
      const first = full[0];
      await player.play({
        source: { key: previewKey, open: { pathname: '/mastering/[id]', params: { id: album.id } }, title: `${album.name}: changes between songs`, color: songColorOf(first).key },
        path: made.path,
        duration: made.length,
        label: 'Changes between songs',
      });
    } catch (e) {
      setNote(failureText("Couldn't play the changes between songs.", e));
    } finally {
      setMaking(null);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Mastering" />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        {saveError ? <Notice text={saveError} /> : null}
        <Body soft>Share every song at the same loudness, so the album plays at one volume.</Body>

        <View style={{ gap: space.sm }}>
          <ChoiceLabel>Loudness</ChoiceLabel>
          <Segmented options={LOUDNESS_OPTIONS} value={mastering.loudness} onChange={(loudness) => edit({ loudness })} />
          <Body soft style={{ fontSize: size.small }}>
            {LOUDNESS_HINT[mastering.loudness]}
          </Body>
          {target !== null ? (
            <Body soft style={{ fontSize: size.small }}>
              {TRIM_HINT}
            </Body>
          ) : null}
        </View>

        <View style={{ gap: space.sm }}>
          <Label>Songs</Label>
          {full && full.length === 0 ? (
            <Body soft>No songs on this album yet. Add them on the album first.</Body>
          ) : (
            <Card>
              {/* Until they're read in full to be measured, the songs as the song list has them. */}
              {(full ?? albumSongs(album, songs).map(({ song }) => song)).map((song, i) => (
                <View key={song.id}>
                  {i > 0 ? <Divider inset={space.md} /> : null}
                  <SongRow n={i + 1} song={song} waiting={!full} mastering={mastering} measured={measures[song.id]} target={target} onTrim={(db) => edit({ trim: { songId: song.id, db } })} />
                </View>
              ))}
            </Card>
          )}
        </View>

        <View style={{ gap: space.sm }}>
          <ChoiceLabel>Between songs</ChoiceLabel>
          <Segmented options={BETWEEN_OPTIONS} value={mastering.between} onChange={(between) => edit({ between })} />
          <Body soft style={{ fontSize: size.small }}>
            {BETWEEN_HINT[mastering.between]}
          </Body>
        </View>

        <View style={{ gap: space.sm }}>
          {note ? <Notice text={note} onDismiss={() => setNote(null)} /> : null}
          {player.message ? <Notice text={player.message} onDismiss={player.clearMessage} /> : null}
          <Button
            title={previewing ? 'Stop' : 'Play the changes between songs'}
            icon={previewing ? 'stop.fill' : 'play.fill'}
            busy={making !== null}
            disabled={!storage || !full || full.length < 2}
            onPress={() => void playChanges()}
          />
          <Body soft style={{ fontSize: size.small, textAlign: 'center' }}>
            {making ?? `Plays the last ${PREVIEW_SECONDS} seconds of each song into the start of the next.`}
          </Body>
          <Button title="Share album" icon="square.and.arrow.up" kind="primary" disabled={!storage || !full || full.length === 0 || making !== null} onPress={() => setSharing(true)} />
        </View>
      </ScrollView>
      {full ? <ShareAlbumSheet open={sharing} onClose={() => setSharing(false)} album={album} songs={full} /> : null}
    </View>
  );
}

function ChoiceLabel({ children }: { children: string }) {
  const c = useColors();
  return <Label>{children}</Label>;
}

function SongRow({ n, song, waiting, mastering, measured, target, onTrim }: { n: number; song: Pick<Song, 'id' | 'title' | 'color'>; waiting: boolean; mastering: AlbumMastering; measured: ReturnType<typeof useAlbumMeasures>[string] | undefined; target: number | null; onTrim: (db: number) => void }) {
  return (
    <MasteringSongRow
      n={n}
      title={song.title}
      color={songColorOf(song).key}
      outcome={measured?.ok ? songOutcome(mastering, song.id, measured.measure) : null}
      failure={measured && !measured.ok ? measured.reason : null}
      waiting={waiting}
      target={target}
      trim={trimOf(mastering, song.id)}
      onTrim={onTrim}
    />
  );
}
