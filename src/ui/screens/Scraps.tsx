import { useIsFocused } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { whereDeletedGo } from '../../core/deleted';
import { failureText } from '../../core/failure';
import { allTags, editScrap, findScraps, isOfKind, newScrap, parseTags, refilledFields, scrapFields, typedChanges, type Scrap, type ScrapKind } from '../../core/scraps';
import { editScrapPlay, type ScrapPlayChanges } from '../../core/scrapPlay';
import { formatTime } from '../../core/timeline';
import { useKeyCommands } from '../../state/keyCommands';
import { skippedMessage, splitPicked } from '../../core/pickedAudio';
import { useApp } from '../../state/AppState';
import { canPickAudioFiles, importAsScraps, pickAudioFiles } from '../../state/pickAudio';
import { useScrapAudio, useScraps } from '../../state/useScraps';
import { Body, Button, Card, Divider, Empty, Field, Icon, IconButton, Notice, SearchField, TagFilter } from '../kit';
import { SongsAway } from '../SongsAway';
import { Meter } from '../song/TakesPane';
import { ScrapView } from '../ScrapView';
import { ScrapKindFilter } from '../ScrapKindFilter';
import { ScrapPlay } from '../ScrapPlay';
import { ShareScrap } from '../ShareScrap';
import { StartSongFromScrap } from '../StartSongFromScrap';
import { PaintList, SelectBar, SelectionDot, SwipeToSelect, useRowSelection } from '../RowSelection';
import { announce } from '../announce';
import { HeaderButton, ScreenHeader } from '../ScreenHeader';
import Animated from 'react-native-reanimated';
import { appear } from '../motion';
import { size, space, tabular, useColors, useContentMax, weight } from '../theme';

/**
 * The rummage bin: loose lines, titles and hummed ideas that aren't a song yet (src/core/scraps.ts).
 * Write one down or record one at the top; search and narrow by tag below. They're used from a song's
 * Lyrics tab (Scraps, beside Rhymes), which notes the song on the scrap. "Record an idea" (on the song
 * list, or from outside the app) opens this screen with a `recordRequest`, and it starts recording.
 * Swiping a scrap left starts picking several to delete together (RowSelection.tsx).
 */
export function ScrapsScreen({ recordRequest, startQuery }: { recordRequest?: string; /** A search to open with (a scrap found by Spotlight, src/ui/Spotlight.tsx). */ startQuery?: string }) {
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const { storage } = useApp();
  const { scraps, unreadable, loaded, save, remove, reload } = useScraps();
  const [importing, setImporting] = useState(false);
  const [text, setText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [query, setQuery] = useState(startQuery ?? '');
  const [kind, setKind] = useState<ScrapKind>('all');
  useEffect(() => {
    if (startQuery === undefined) return;
    setQuery(startQuery);
    setKind('all');
  }, [startQuery]);
  const [tag, setTag] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What's typed now, for a recording that stops later.
  const newScrapBox = useRef<React.ComponentRef<typeof TextInput>>(null);
  const typed = useRef({ text, tagsText });
  typed.current = { text, tagsText };

  // A scrap just added is never left out of the list by the kind picked.
  const showKindOf = (scrap: Scrap) => setKind((k) => (isOfKind(scrap, k) ? k : 'all'));

  const focused = useIsFocused();
  const audio = useScrapAudio(focused, async (scrap) => {
    await save(scrap, null);
    announce('Saved to Scraps');
    showKindOf(scrap);
    // Clear only what went with this recording: the next one may already be going, with its own words.
    setText((t) => (t.trim() === scrap.text ? '' : t));
    setTagsText((t) => (parseTags(t).join(' ') === scrap.tags.join(' ') ? '' : t));
  });
  const recording = audio.mode === 'recording';
  const startRecording = () => void audio.record(() => ({ text: typed.current.text, tags: parseTags(typed.current.tagsText) }));

  // Each "Record an idea" carries its own request, so one already acted on isn't acted on again.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!recordRequest || handled.current === recordRequest || !audio.available) return;
    handled.current = recordRequest;
    if (audio.mode === 'stopped') startRecording();
  });

  useKeyCommands([{ input: 'r', modifiers: ['command'], title: recording ? 'Stop and save' : 'Record a scrap', run: () => (recording ? void audio.stop() : startRecording()) }], {
    active: focused && audio.available,
  });
  const tags = useMemo(() => allTags(scraps), [scraps]);
  const shownTag = tag && tags.includes(tag) ? tag : null;
  const shown = useMemo(() => findScraps(scraps, query, shownTag, kind, open), [scraps, query, shownTag, kind, open]);
  const now = new Date();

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

  async function add() {
    // Nothing typed: the box to type in, rather than a button that looks broken until there is.
    if (!text.trim()) {
      newScrapBox.current?.focus();
      return;
    }
    try {
      const scrap = newScrap(text, parseTags(tagsText), new Date());
      await save(scrap, null);
      showKindOf(scrap);
      setText('');
      setTagsText('');
      setError(null);
    } catch (e) {
      setError(failureText("Couldn't save the scrap.", e));
    }
  }

  return (
    // VoiceOver's two-finger double tap records, and stops and saves, as in Voice Memos.
    <View style={{ flex: 1 }} onMagicTap={audio.available ? () => (recording ? void audio.stop() : startRecording()) : undefined}>
      <ScreenHeader
        title="Scraps"
        column={COLUMN.form}
        actions={canPickAudioFiles ? <HeaderButton icon="square.and.arrow.down" label="Add audio files" onPress={() => void addFromFiles()} disabled={!storage || importing} fallback="+" /> : undefined}
      />
      <ScrollView
        scrollEnabled={!selection.painting}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: space.lg, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <Card style={{ padding: space.lg, gap: space.md }}>
          <Field inputRef={newScrapBox} label="New scrap" value={text} onChangeText={setText} multiline placeholder="A line or a title that isn't a song yet" />
          {/* Tags once there's something to tag, so an empty composer is one box and the two buttons. */}
          {text.trim() || tagsText || recording ? (
            <Animated.View entering={appear}>
              <Field label="Tags" optional value={tagsText} onChangeText={setTagsText} placeholder="e.g. title, chorus" autoCapitalize="none" autoCorrect={false} />
            </Animated.View>
          ) : null}
          {recording ? (
            <View style={{ alignItems: 'center', gap: space.sm }}>
              <Text style={{ color: c.ink, fontSize: size.title, fontWeight: weight.semibold, ...tabular }}>{formatTime(audio.position)}</Text>
              <Meter level={audio.level} tooLoud={audio.tooLoud} />
              <Button title="Stop and save" icon="stop.fill" kind="record" onPress={() => void audio.stop()} style={{ alignSelf: 'stretch' }} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button title="Add" icon="plus" kind="primary" onPress={() => void add()} style={{ flex: 1 }} />
              <Button
                title="Record"
                icon="mic.fill"
                kind="record"
                disabled={!audio.available}
                onPress={startRecording}
                style={{ flex: 1 }}
              />
            </View>
          )}
          {!audio.available ? (
            <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'center' }}>
              <Icon name="info.circle" color={c.inkFaint} size={14} fallback="i" />
              <Text style={{ color: c.inkFaint, fontSize: size.tiny }}>Recording works in the iPhone and Mac app.</Text>
            </View>
          ) : recording ? (
            <Body soft>What you type while recording is saved with the recording.</Body>
          ) : null}
        </Card>

        {error || audio.message ? <Notice text={(error ?? audio.message)!} /> : null}
        <SongsAway />

        {scraps.length > 0 ? (
          <View style={{ gap: space.md }}>
            <SearchField value={query} onChangeText={setQuery} placeholder="Search scraps" label="Search scraps" />
            <ScrapKindFilter value={kind} onChange={setKind} />
            <TagFilter tags={tags} value={shownTag} onChange={setTag} />
          </View>
        ) : null}
        {unreadable > 0 ? <Body soft>{unreadable === 1 ? '1 scrap is' : `${unreadable} scraps are`} still downloading from iCloud, or couldn't be read.</Body> : null}

        {!loaded || (storage?.songsAway && scraps.length === 0) ? null : scraps.length === 0 ? (
          <Empty icon="tray" fallback="▤" title="No scraps yet" body="Write down a line or a title that isn't a song yet, or record a melody. Use them later from a song's Lyrics tab." />
        ) : shown.length === 0 ? (
          <Empty icon="magnifyingglass" fallback="⌕" title="No scraps match" body={query.trim() ? 'Try other words, or choose All.' : 'Choose All to see every scrap.'} />
        ) : (
          <PaintList enabled={selecting} picked={selection.ids} setPicked={selection.set} onPainting={selection.setPainting}>
            {(rowLayout) => (
              <Card>
                {shown.map((s, i) => (
                  <View key={s.id} onLayout={rowLayout(s.id)}>
                    {i > 0 ? <Divider inset={space.lg} /> : null}
                    {/* Stays mounted while selecting (the gesture is only switched off), so starting it doesn't remount the row. */}
                    <SwipeToSelect enabled={!selecting && !recording && open !== s.id} onSelect={() => startSelecting(s)}>
                      <ScrapRow
                        scrap={s}
                        now={now}
                        open={open === s.id}
                        onToggle={() => setOpen(open === s.id ? null : s.id)}
                        playing={audio.playingId === s.id}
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
              </Card>
            )}
          </PaintList>
        )}
      </ScrollView>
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
      ) : null}
    </View>
  );
}

function ScrapRow({
  scrap,
  now,
  open,
  onToggle,
  playing,
  onPlay,
  canPlay,
  onSave,
  onDelete,
  removing,
  selecting,
  picked,
  onPick,
  onStartSelecting,
}: {
  scrap: Scrap;
  now: Date;
  open: boolean;
  onToggle: () => void;
  playing: boolean;
  onPlay: () => void;
  canPlay: boolean;
  onSave: (s: Scrap, base: Scrap) => void;
  onDelete: () => void;
  /** Being deleted with others: what's typed is dropped with it rather than saved on the way out. */
  removing: boolean;
  /** Picking scraps to delete together: the dot replaces the arrow, and a tap picks instead of opening the row. */
  selecting: boolean;
  picked: boolean;
  onPick: () => void;
  /** Starts picking with this scrap; absent while recording. */
  onStartSelecting?: () => void;
}) {
  const c = useColors();
  const [text, setText] = useState(scrap.text);
  const [tagsText, setTagsText] = useState(() => scrapFields(scrap).tagsText);
  /** The scrap the fields were last filled from, so what's typed is told from what another device changed. */
  const filled = useRef(scrap);
  const [startError, setStartError] = useState<string | null>(null);

  const latest = useRef({ text, tagsText, scrap, onSave });
  latest.current = { text, tagsText, scrap, onSave };
  const deleted = useRef(false);
  if (removing) deleted.current = true;
  /**
   * Saves what's typed in both fields, as one change. A scrap with no recording keeps its words rather
   * than going blank (`keptWords`).
   */
  const save = useRef(() => {
    const { text: typed, tagsText: typedTags, scrap: s, onSave: put } = latest.current;
    const { text: words, tags } = typedChanges(filled.current, { text: typed, tagsText: typedTags });
    const keptWords = !typed.trim() && !s.audio;
    const changes = { ...(words !== undefined && words !== s.text && !keptWords ? { text: words } : {}), ...(tags && tags.join(',') !== s.tags.join(',') ? { tags } : {}) };
    const next = Object.keys(changes).length > 0 ? editScrap(s, changes, new Date()) : s;
    if (!deleted.current && next !== s) put(next, s);
    return { keptWords, tags: next.tags, scrap: next };
  }).current;
  // Saved when a field is left, and when the fields go away without being left: the row closed with
  // the keyboard still up, or the screen left. (Not for a scrap just deleted, which the save would bring back.)
  // Changed since the fields were filled: saved here, or changed on another device and read again.
  useEffect(() => {
    if (filled.current === scrap) return;
    const { text: typed, tagsText: typedTags } = latest.current;
    const now = refilledFields(filled.current, scrap, { text: typed, tagsText: typedTags });
    filled.current = scrap;
    setText(now.text);
    setTagsText(now.tagsText);
  }, [scrap]);
  function saveText() {
    if (save().keptWords) setText(scrap.text);
  }
  function saveTags() {
    setTagsText(save().tags.join(', '));
  }
  useEffect(() => () => void save(), [save]);

  function confirmDelete() {
    const remove = () => {
      deleted.current = true;
      onDelete();
    };
    if (Platform.OS === 'web') return remove();
    Alert.alert('Delete this scrap?', whereDeletedGo(1), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);
  }

  return (
    <View style={{ paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        {scrap.audio ? (
          <View style={{ gap: space.sm }}>
            <IconButton
              icon={playing ? 'pause.fill' : 'play.fill'}
              label={playing ? 'Pause the recording' : 'Play the recording'}
              onPress={onPlay}
              disabled={!canPlay}
              color={c.onAccent}
              background={c.accent}
              diameter={36}
              fallback={playing ? '❚❚' : '▶'}
            />
            {/* Under Play, not beside it, so the words keep their width on the narrowest phone. */}
            {selecting ? null : <ShareScrap scrap={scrap} onError={setStartError} />}
          </View>
        ) : null}
        {selecting ? (
          <Pressable
            style={{ flex: 1 }}
            onPress={onPick}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: picked }}
            accessibilityLabel={scrap.text || 'Recording'}
          >
            <ScrapView scrap={scrap} now={now} lines={3} />
          </Pressable>
        ) : (
          // The swipe has no equivalent for VoiceOver, so the same thing is an action on the scrap.
          <View
            style={{ flex: 1 }}
            accessible={!open && !!onStartSelecting}
            accessibilityActions={!open && onStartSelecting ? [{ name: 'select', label: 'Select to delete' }] : undefined}
            onAccessibilityAction={(e) => e.nativeEvent.actionName === 'select' && onStartSelecting?.()}
          >
            <ScrapView scrap={scrap} now={now} lines={open ? undefined : 3} />
          </View>
        )}
        {selecting ? (
          <View style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <SelectionDot picked={picked} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {!open ? <StartSongFromScrap compact latest={() => save().scrap} onSave={onSave} disabled={removing} onError={setStartError} /> : null}
          <IconButton
            icon={open ? 'chevron.up' : 'chevron.down'}
            label={open ? 'Done changing this scrap' : 'Change this scrap'}
            color={c.inkFaint}
            onPress={() => {
              if (open) saveTags();
              onToggle();
            }}
            fallback={open ? '⌃' : '⌄'}
          />
          </View>
        )}
      </View>
      {startError ? <Notice text={startError} onDismiss={() => setStartError(null)} /> : null}
      {open ? (
        <View style={{ gap: space.md }}>
          <Field
            label="Words"
            optional={!!scrap.audio}
            value={text}
            onChangeText={setText}
            onBlur={saveText}
            multiline
          />
          <Field
            label="Tags"
            optional
            value={tagsText}
            onChangeText={setTagsText}
            onBlur={saveTags}
            placeholder="e.g. title, chorus"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <ScrapPlay
            scrap={scrap}
            edit={(changes: ScrapPlayChanges) => {
              const now = save().scrap;
              onSave(editScrapPlay(now, changes, new Date()), now);
            }}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'flex-start' }}>
            <StartSongFromScrap latest={() => save().scrap} onSave={onSave} disabled={removing} />
            <Button title="Delete" icon="trash" kind="danger" onPress={confirmDelete} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
