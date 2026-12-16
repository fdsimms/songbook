import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLUMN } from '../../core/layout';
import { failureText } from '../../core/failure';
import { artworkAt, searchTermFor } from '../../core/original';
import { editSong } from '../../core/song';
import type { OriginalRecording, Song } from '../../core/types';
import { useApp } from '../../state/AppState';
import { canPlayOriginal, pauseOriginal, playOriginal, resumeOriginal, searchOriginals, useOriginalPlayback } from '../../state/appleMusic';
import type { Change } from '../../state/useSong';
import { Body, Button, Empty, Notice, SearchField, tap } from '../kit';
import { OriginalArt } from '../OriginalArt';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { radius, size, space, useColors, useContentMax, weight } from '../theme';

/**
 * A cover's original recording on Apple Music, in Song details (src/core/original.ts): find it, play it
 * while practicing, change it or remove the link. It is a link, never a copy of the audio.
 */
export function OriginalRecordingRow({ song, change }: { song: Song; change: Change }) {
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const playback = useOriginalPlayback();
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const original = song.original;
  const mine = !!original && playback?.original.id === original.id && playback.songId === song.id;
  const playing = mine && !!playback?.playing;

  // Finding and playing both reach Apple, so they wait for the switch in Settings (CLAUDE.md, Architecture).
  const withAppleMusic = useCallback(
    (then: () => void) => {
      if (settings.appleMusic) {
        then();
        return;
      }
      Alert.alert('Use Apple Music?', "Finding and playing the original sends this song's title and artist to Apple, and playing it uses your Apple Music subscription. You can turn this off in Settings.", [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Use Apple Music',
          onPress: () => {
            void updateSettings({ appleMusic: true });
            then();
          },
        },
      ]);
    },
    [settings.appleMusic, updateSettings],
  );

  async function play() {
    if (!original) return;
    setNote(null);
    try {
      if (mine && playing) pauseOriginal();
      else if (mine) await resumeOriginal();
      else await playOriginal(original, song.id);
    } catch (e) {
      setNote(failureText("Couldn't play the song.", e));
    }
  }

  const find = () => withAppleMusic(() => setFinding(true));
  const label = (t: string) => <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{t}</Text>;

  return (
    <View style={{ gap: space.xs }}>
      {label('Original recording')}
      {original ? (
        <View style={{ gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <OriginalArt uri={artworkAt(original.artwork, 168)} side={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>
                {original.title}
              </Text>
              {original.artist ? (
                <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
                  {original.artist}
                </Text>
              ) : null}
              {original.album ? (
                <Text numberOfLines={1} style={{ color: c.inkFaint, fontSize: size.small }}>
                  {original.album}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {canPlayOriginal ? (
              <Button title={playing ? 'Pause' : 'Play'} icon={playing ? 'pause.fill' : 'play.fill'} kind="primary" onPress={() => withAppleMusic(() => void play())} />
            ) : original.url ? (
              <Button title="Open in Apple Music" icon="arrow.up.right" kind="primary" onPress={() => void Linking.openURL(original.url!)} />
            ) : null}
            <Button title="Change" onPress={find} />
            <Button title="Remove" kind="danger" accessibilityLabel="Remove the link to the original recording" onPress={() => change((s) => editSong(s, { original: undefined }, new Date()))} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <Button title="Find on Apple Music" icon="magnifyingglass" onPress={find} />
        </View>
      )}
      {note ? <Notice text={note} onDismiss={() => setNote(null)} /> : null}
      <Text style={{ color: c.inkFaint, fontSize: size.small }}>
        {original ? (canPlayOriginal ? "Plays the song from Apple Music. It isn't added to the song or to a mix." : "Opens the song in Apple Music. It isn't added to the song or to a mix.") : 'Link the original to play it from here while you practice.'}
      </Text>
      <FindSheet
        open={finding}
        initial={searchTermFor(song)}
        onClose={() => setFinding(false)}
        onPick={(picked) => {
          setFinding(false);
          change((s) => editSong(s, { original: picked }, new Date()));
        }}
      />
    </View>
  );
}

/** The search: what Apple Music has for the song's title and artist, to pick the original from. */
export function FindSheet({ open, initial, title = 'Find the original', action = 'Link', onClose, onPick }: { open: boolean; initial: string; title?: string; /** What picking a result does, on each row. */ action?: string; onClose: () => void; onPick: (original: OriginalRecording) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.form);
  const [term, setTerm] = useState(initial);
  const [results, setResults] = useState<OriginalRecording[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Which search the screen is waiting for, so a slow one that answers after a newer one (or after the sheet closed) is ignored.
  const latest = useRef(0);

  const search = useCallback(async (text: string) => {
    const mine = ++latest.current;
    if (!text.trim()) {
      setResults(null);
      setError(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const found = await searchOriginals(text);
      if (latest.current === mine) setResults(found);
    } catch (e) {
      if (latest.current === mine) {
        setResults(null);
        setError(failureText("Couldn't search Apple Music.", e));
      }
    } finally {
      if (latest.current === mine) setBusy(false);
    }
  }, []);

  // Opening starts from the song's own title and artist, and searches for them.
  useEffect(() => {
    if (!open) {
      latest.current++;
      return;
    }
    setTerm(initial);
    setResults(null);
    void search(initial);
  }, [open, initial, search]);

  return (
    <Modal visible={open} presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>{title}</BigTitle>
          </View>
          <HeaderButton icon="xmark" label="Cancel" onPress={onClose} fallback="×" />
        </View>
        <View>
          <SearchField value={term} onChangeText={setTerm} placeholder="e.g. Through My Sails Neil Young" label="Search Apple Music" />
          <View style={{ flexDirection: 'row', marginTop: space.sm }}>
            <Button title="Search" icon="magnifyingglass" small disabled={!term.trim() || busy} onPress={() => void search(term)} />
          </View>
        </View>
        {busy ? <ActivityIndicator color={c.inkSoft} /> : null}
        {error ? <Notice text={error} /> : null}
        {results && results.length === 0 && !busy ? <Empty icon="magnifyingglass" fallback="⌕" title="No songs found" body="Try a different title or artist." /> : null}
        {results && results.length > 0 ? (
          <View style={{ gap: space.sm }}>
            {results.map((r) => (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                accessibilityLabel={`${action} ${r.title}${r.artist ? ` by ${r.artist}` : ''}${r.album ? `, from ${r.album}` : ''}`}
                onPress={() => {
                  tap();
                  onPick(r);
                }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm + 2, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 })}
              >
                <OriginalArt uri={artworkAt(r.artwork, 156)} side={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>
                    {r.title}
                  </Text>
                  {r.artist ? (
                    <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
                      {r.artist}
                    </Text>
                  ) : null}
                  {r.album ? (
                    <Text numberOfLines={1} style={{ color: c.inkFaint, fontSize: size.small }}>
                      {r.album}
                    </Text>
                  ) : null}
                </View>
                <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.bold }}>{action}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Body soft>Results come from Apple Music. Searching sends the title and artist to Apple.</Body>
      </ScrollView>
    </Modal>
  );
}
