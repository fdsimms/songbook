import { useIsFocused } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Modal, Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { whereDeletedGo } from '../../core/deleted';
import { failureText, unreadFilesText } from '../../core/failure';
import { ALL_SCRAPS, allTags, filterShowing, findScraps, newScrap, parseTags, type Scrap } from '../../core/scraps';
import { useKeyCommands } from '../../state/keyCommands';
import { skippedMessage, splitPicked } from '../../core/pickedAudio';
import { useApp } from '../../state/AppState';
import { canPickAudioFiles, importAsScraps, pickAudioFiles } from '../../state/pickAudio';
import { useScrapAudio, useScraps } from '../../state/useScraps';
import { Body, Button, Empty, Notice, SearchField } from '../kit';
import { NonstopPage } from '../NonstopPage';
import { SettledScrollView } from '../SettledScrollView';
import { SongsAway } from '../SongsAway';
import { ScrapBlock } from '../ScrapBlock';
import { ScrapComposer } from '../ScrapComposer';
import { SCRAP_CORNER } from '../ScrapFace';
import { ScrapFilters } from '../ScrapFilters';
import { RecordingBar } from '../RecordingBar';
import { PaintList, SelectBar, SwipeToSelect, useRowSelection } from '../RowSelection';
import { ScrapsSkeleton } from '../skeletons/Scraps';
import { announce } from '../announce';
import { HeaderButton, ScreenHeader } from '../ScreenHeader';
import { space, useContentMax } from '../theme';
import { useBusy } from '../useBusy';

/**
 * The rummage bin: loose lines, titles and hummed ideas that aren't a song yet (src/core/scraps.ts).
 * Write one down at the top or record one from the bar at the bottom; search and narrow by kind or tag
 * between them. Write without stopping, under it, is a page and a timer (NonstopPage.tsx). Each is a block in its own color (ScrapBlock.tsx). They're used from a song's Lyrics tab (Scraps, beside Rhymes), which notes the song on the scrap. "Record an idea" (on the song
 * list, or from outside the app) opens this screen with a `recordRequest`, and it starts recording.
 * Swiping a scrap left starts picking several to delete together (RowSelection.tsx).
 */
export function ScrapsScreen({ recordRequest, startQuery }: { recordRequest?: string; /** A search to open with (a scrap found by Spotlight, src/ui/Spotlight.tsx). */ startQuery?: string }) {
  const contentWidth = useContentMax(COLUMN.form);
  const { storage, error: opening } = useApp();
  const { scraps, unreadable, loaded, save, remove, reload } = useScraps();
  const [importing, setImporting] = useState(false);
  const [text, setText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [query, setQuery] = useState(startQuery ?? '');
  const [filter, setFilter] = useState(ALL_SCRAPS);
  useEffect(() => {
    if (startQuery === undefined) return;
    setQuery(startQuery);
    setFilter(ALL_SCRAPS);
  }, [startQuery]);
  const [open, setOpen] = useState<string | null>(null);
  const [nonstop, setNonstop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What's typed now, for a recording that stops later.
  const newScrapBox = useRef<React.ComponentRef<typeof TextInput>>(null);
  const typed = useRef({ text, tagsText });
  typed.current = { text, tagsText };

  const focused = useIsFocused();
  const audio = useScrapAudio(focused, async (scrap) => {
    await save(scrap, null);
    announce('Saved to Scraps');
    setFilter((f) => filterShowing(f, scrap));
    // Clear only what went with this recording: the next one may already be going, with its own words.
    setText((t) => (t.trim() === scrap.text ? '' : t));
    setTagsText((t) => (parseTags(t).join(' ') === scrap.tags.join(' ') ? '' : t));
  });
  const recording = audio.mode === 'recording';
  const startRecording = () => void audio.record(() => ({ text: typed.current.text, tags: parseTags(typed.current.tagsText) }));
  const recordOrStop = () => (recording ? void audio.stop() : startRecording());

  // Each "Record an idea" carries its own request, so one already acted on isn't acted on again.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!recordRequest || handled.current === recordRequest || !audio.available) return;
    handled.current = recordRequest;
    if (audio.mode === 'stopped') startRecording();
  });

  useKeyCommands([{ input: 'r', modifiers: ['command'], title: recording ? 'Stop and save' : 'Record a scrap', run: recordOrStop }], {
    active: focused && audio.available,
  });
  const tags = useMemo(() => allTags(scraps), [scraps]);
  // A tag no scrap has any more narrows nothing.
  const { kind } = filter;
  const tag = filter.tag && tags.includes(filter.tag) ? filter.tag : null;
  const shown = useMemo(() => findScraps(scraps, query, tag, kind, open), [scraps, query, tag, kind, open]);
  const now = new Date();
  // Nothing is on its way once the songs folder couldn't be opened, which is said instead.
  const failed = storage ? null : opening;
  const loading = !loaded && !failed && !storage?.songsAway;

  // Picking scraps to delete together. Only scraps in the list count, so one a search took out of it is never deleted unseen.
  const insets = useSafeAreaInsets();
  const selection = useRowSelection();
  const { selecting, stop: stopSelecting } = selection;
  const picked = shown.filter((s) => selection.ids.has(s.id));
  // Scraps being deleted, so a row going away doesn't save its typed words back first.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (selecting && shown.length === 0) stopSelecting();
  }, [selecting, shown.length, stopSelecting]);
  // A recording started while picking (⌘R, "Record an idea") needs the bar with its Stop button back.
  useEffect(() => {
    if (recording) stopSelecting();
  }, [recording, stopSelecting]);

  function startSelecting(scrap: Scrap) {
    Keyboard.dismiss();
    setOpen(null);
    selection.start(scrap.id);
  }

  async function removeAll(list: Scrap[]) {
    stopSelecting();
    setRemoving(new Set(list.map((s) => s.id)));
    let failed = 0;
    let last: unknown = null;
    for (const scrap of list) {
      try {
        await remove(scrap);
      } catch (e) {
        failed += 1;
        last = e;
      }
    }
    setRemoving(new Set());
    if (failed > 0) setError(failureText(failed === 1 ? "Couldn't delete a scrap." : `Couldn't delete ${failed} scraps.`, last));
  }

  function deletePicked() {
    const list = picked;
    if (list.length === 0) return;
    if (Platform.OS === 'web') return void removeAll(list);
    Alert.alert(
      list.length === 1 ? 'Delete this scrap?' : `Delete ${list.length} scraps?`,
      whereDeletedGo(list.length),
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void removeAll(list) },
      ],
    );
  }

  // Audio files from Files: each becomes a scrap with its recording, named after the file.
  async function addFromFiles() {
    if (!storage || importing) return;
    setImporting(true);
    try {
      const picked = await pickAudioFiles();
      if (picked.length === 0) return;
      await importAsScraps(storage, picked, new Date());
      await reload();
      setError(null);
      const skipped = skippedMessage(splitPicked(picked).skipped);
      if (skipped) Alert.alert("Couldn't add every file", skipped);
    } catch (e) {
      setError(failureText("Couldn't add the audio.", e));
      await reload();
    } finally {
      setImporting(false);
    }
  }

  const adding = useBusy();
  async function add() {
    // Nothing typed: the box to type in, rather than a button that looks broken until there is.
    if (!text.trim()) {
      newScrapBox.current?.focus();
      return;
    }
    try {
      const scrap = newScrap(text, parseTags(tagsText), new Date());
      await save(scrap, null);
      setFilter((f) => filterShowing(f, scrap));
      setText('');
      setTagsText('');
      setError(null);
    } catch (e) {
      setError(failureText("Couldn't save the scrap.", e));
    }
  }

  return (
    // VoiceOver's two-finger double tap records, and stops and saves, as in Voice Memos.
    <View style={{ flex: 1 }} onMagicTap={audio.available ? recordOrStop : undefined}>
      <ScreenHeader
        title="Scraps"
        column={COLUMN.form}
        actions={canPickAudioFiles ? <HeaderButton icon="square.and.arrow.down" label="Add audio files" onPress={() => void addFromFiles()} disabled={!storage} busy={importing} fallback="+" /> : undefined}
      />
      <SettledScrollView
        scrollEnabled={!selection.painting}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: space.lg, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <ScrapComposer
          inputRef={newScrapBox}
          text={text}
          onText={setText}
          tags={tagsText}
          onTags={setTagsText}
          recording={recording}
          starting={audio.starting}
          saving={audio.saving}
          adding={adding.busy.has('scrap')}
          canRecord={audio.available}
          onRecord={recordOrStop}
          onAdd={() => void adding.run('scrap', add)}
        />
        <View style={{ flexDirection: 'row' }}>
          <Button title="Write without stopping" icon="timer" small disabled={recording} onPress={() => setNonstop(true)} />
        </View>
        {/* Closed only from the page itself: what's written there isn't kept until its lines are picked. */}
        <Modal visible={nonstop} presentationStyle="fullScreen" animationType="fade" onRequestClose={() => undefined}>
          <NonstopPage onClose={() => setNonstop(false)} />
        </Modal>

        {error || failed || audio.message ? <Notice text={(error ?? failed ?? audio.message)!} /> : null}
        <SongsAway />

        {scraps.length > 0 || loading ? (
          <View style={{ gap: space.md }}>
            <SearchField value={query} onChangeText={setQuery} placeholder="Search scraps" label="Search scraps" />
            <ScrapFilters value={{ kind, tag }} tags={tags} waiting={loading} onChange={setFilter} bleed={space.lg} />
          </View>
        ) : null}
        {unreadable > 0 ? <Body soft>{unreadFilesText(unreadable, 'scrap')}</Body> : null}

        {loading ? (
          <ScrapsSkeleton />
        ) : !loaded || (storage?.songsAway && scraps.length === 0) ? null : scraps.length === 0 ? (
          <Empty icon="tray" fallback="▤" title="No scraps yet" body="Write down a line or a title that isn't a song yet, or record a melody. Use them later from a song's Lyrics tab." />
        ) : shown.length === 0 ? (
          <Empty icon="magnifyingglass" fallback="⌕" title="No scraps match" body={query.trim() ? 'Try other words, or choose All.' : 'Choose All to see every scrap.'} />
        ) : (
          <PaintList enabled={selecting} picked={selection.ids} setPicked={selection.set} onPainting={selection.setPainting}>
            {(rowLayout) => (
              <View style={{ gap: space.xsm }}>
                {shown.map((s) => (
                  <View key={s.id} onLayout={rowLayout(s.id)}>
                    {/* Stays mounted while selecting (the gesture is only switched off), so starting it doesn't remount the block. */}
                    <SwipeToSelect enabled={!selecting && !recording && open !== s.id} onSelect={() => startSelecting(s)} radius={SCRAP_CORNER}>
                      <ScrapBlock
                        scrap={s}
                        now={now}
                        open={open === s.id}
                        onToggle={() => setOpen(open === s.id ? null : s.id)}
                        playing={audio.playingId === s.id}
                        starting={audio.startingId === s.id}
                        playhead={audio.playingId === s.id ? audio.position : null}
                        onPlay={() => void (audio.playingId === s.id ? audio.pause() : audio.play(s))}
                        canPlay={audio.available && !recording}
                        onSave={(next, base) => save(next, base).catch((e: unknown) => setError(failureText("Couldn't save the scrap.", e)))}
                        onDelete={() => remove(s).catch((e: unknown) => setError(failureText("Couldn't delete the scrap.", e)))}
                        removing={removing.has(s.id)}
                        selecting={selecting}
                        picked={selection.ids.has(s.id)}
                        onPick={() => selection.toggle(s.id)}
                        onStartSelecting={!recording ? () => startSelecting(s) : undefined}
                      />
                    </SwipeToSelect>
                  </View>
                ))}
              </View>
            )}
          </PaintList>
        )}
      </SettledScrollView>
      {selecting ? (
        <SelectBar
          noun="scraps"
          count={picked.length}
          total={shown.length}
          // In a tab the inset is the tab bar's top edge: leave a gap above it.
          bottom={insets.bottom + space.md}
          onAll={() => selection.all(shown.map((s) => s.id))}
          onNone={selection.none}
          onCancel={stopSelecting}
          onDelete={deletePicked}
        />
      ) : (
        <RecordingBar
          recording={recording}
          starting={audio.starting}
          saving={audio.saving}
          position={audio.position}
          level={audio.level}
          tooLoud={audio.tooLoud}
          available={audio.available}
          disabled={!audio.available}
          bottom={insets.bottom + space.md}
          title="Record a scrap"
          stopTitle="Stop and save"
          onPress={recordOrStop}
        />
      )}
    </View>
  );
}
