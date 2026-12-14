import { useIsFocused } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { failureText } from '../../core/failure';
import { allTags, editScrap, findScraps, newScrap, parseTags, type Scrap } from '../../core/scraps';
import { formatTime } from '../../core/timeline';
import { useKeyCommands } from '../../state/keyCommands';
import { useScrapAudio, useScraps } from '../../state/useScraps';
import { Body, Button, Card, Divider, Empty, Field, Icon, IconButton, SearchField, TagFilter } from '../kit';
import { Meter } from '../song/TakesPane';
import { ScrapView } from '../ScrapView';
import { ScreenHeader } from '../ScreenHeader';
import { size, space, tabular, useColors, useContentMax, weight } from '../theme';

/**
 * The rummage bin: loose lines, titles and hummed ideas that aren't a song yet (src/core/scraps.ts).
 * Write one down or record one at the top; search and narrow by tag below. They're used from a song's
 * Lyrics tab (Scraps, beside Rhymes), which notes the song on the scrap. "Record an idea" (on the song
 * list, or from outside the app) opens this screen with a `recordRequest`, and it starts recording.
 */
export function ScrapsScreen({ recordRequest }: { recordRequest?: string }) {
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const { scraps, unreadable, loaded, save, remove } = useScraps();
  const [text, setText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What's typed now, for a recording that stops later.
  const typed = useRef({ text, tagsText });
  typed.current = { text, tagsText };

  const focused = useIsFocused();
  const audio = useScrapAudio(focused, async (scrap) => {
    await save(scrap);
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
  const shown = useMemo(() => findScraps(scraps, query, shownTag), [scraps, query, shownTag]);
  const now = new Date();

  async function add() {
    if (!text.trim()) return;
    try {
      await save(newScrap(text, parseTags(tagsText), new Date()));
      setText('');
      setTagsText('');
      setError(null);
    } catch (e) {
      setError(failureText("Couldn't save the scrap.", e));
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Scraps" column={COLUMN.form} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: space.lg, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <Card style={{ padding: space.lg, gap: space.md }}>
          <Field label="New scrap" value={text} onChangeText={setText} multiline placeholder="e.g. Every radio I own still plays your songs" />
          <Field label="Tags" optional value={tagsText} onChangeText={setTagsText} placeholder="e.g. title, chorus" autoCapitalize="none" autoCorrect={false} />
          {recording ? (
            <View style={{ alignItems: 'center', gap: space.sm }}>
              <Text style={{ color: c.ink, fontSize: 28, fontWeight: weight.semibold, ...tabular }}>{formatTime(audio.position)}</Text>
              <Meter level={audio.level} tooLoud={audio.tooLoud} />
              <Button title="Stop and save" icon="stop.fill" kind="record" onPress={() => void audio.stop()} style={{ alignSelf: 'stretch' }} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button title="Add" icon="plus" kind="primary" disabled={!text.trim()} onPress={() => void add()} style={{ flex: 1 }} />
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

        {error || audio.message ? <Body style={{ color: c.danger }}>{error ?? audio.message}</Body> : null}

        {scraps.length > 0 ? (
          <View style={{ gap: space.md }}>
            <SearchField value={query} onChangeText={setQuery} placeholder="Search scraps" label="Search scraps" />
            <TagFilter tags={tags} value={shownTag} onChange={setTag} />
          </View>
        ) : null}
        {unreadable > 0 ? <Body soft>{unreadable === 1 ? '1 scrap is' : `${unreadable} scraps are`} still downloading from iCloud, or couldn't be read.</Body> : null}

        {!loaded ? null : scraps.length === 0 ? (
          <Empty icon="tray" fallback="▤" title="No scraps yet" body="Write down a line or a title that isn't a song yet, or record a melody. Use them later from a song's Lyrics tab." />
        ) : shown.length === 0 ? (
          <Empty icon="magnifyingglass" fallback="⌕" title="No scraps match" body={query.trim() ? 'Try other words, or show all tags.' : 'Choose All to see every scrap.'} />
        ) : (
          <Card>
            {shown.map((s, i) => (
              <View key={s.id}>
                {i > 0 ? <Divider inset={space.lg} /> : null}
                <ScrapRow
                  scrap={s}
                  now={now}
                  open={open === s.id}
                  onToggle={() => setOpen(open === s.id ? null : s.id)}
                  playing={audio.playingId === s.id}
                  onPlay={() => void (audio.playingId === s.id ? audio.stop() : audio.play(s))}
                  canPlay={audio.available && !recording}
                  onSave={(next) => save(next).catch((e: unknown) => setError(failureText("Couldn't save the scrap.", e)))}
                  onDelete={() => remove(s).catch((e: unknown) => setError(failureText("Couldn't delete the scrap.", e)))}
                />
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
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
}: {
  scrap: Scrap;
  now: Date;
  open: boolean;
  onToggle: () => void;
  playing: boolean;
  onPlay: () => void;
  canPlay: boolean;
  onSave: (s: Scrap) => void;
  onDelete: () => void;
}) {
  const c = useColors();
  const [text, setText] = useState(scrap.text);
  const [tagsText, setTagsText] = useState(scrap.tags.join(', '));

  const latest = useRef({ text, tagsText, scrap, onSave });
  latest.current = { text, tagsText, scrap, onSave };
  const deleted = useRef(false);
  /**
   * Saves what's typed in both fields, as one change. A scrap with no recording keeps its words rather
   * than going blank (`keptWords`).
   */
  const save = useRef(() => {
    const { text: typed, tagsText: typedTags, scrap: s, onSave: put } = latest.current;
    const words = typed.trim();
    const keptWords = !words && !s.audio;
    const tags = parseTags(typedTags);
    const changes = { ...(words !== s.text && !keptWords ? { text: words } : {}), ...(tags.join(',') !== s.tags.join(',') ? { tags } : {}) };
    if (!deleted.current && Object.keys(changes).length > 0) put(editScrap(s, changes, new Date()));
    return { keptWords, tags };
  }).current;
  // Saved when a field is left, and when the fields go away without being left: the row closed with
  // the keyboard still up, or the screen left. (Not for a scrap just deleted, which the save would bring back.)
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
    Alert.alert('Delete this scrap?', scrap.audio ? 'Its recording will be deleted too. This can’t be undone.' : 'This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);
  }

  return (
    <View style={{ paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        {scrap.audio ? (
          <IconButton
            icon={playing ? 'stop.fill' : 'play.fill'}
            label={playing ? 'Stop the recording' : 'Play the recording'}
            onPress={onPlay}
            disabled={!canPlay}
            color={c.onAccent}
            background={c.accent}
            diameter={36}
            fallback={playing ? '■' : '▶'}
          />
        ) : null}
        <ScrapView scrap={scrap} now={now} lines={open ? undefined : 3} />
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
      {open ? (
        <View style={{ gap: space.md }}>
          <Field
            label="Words"
            optional={!!scrap.audio}
            value={text}
            onChangeText={setText}
            onBlur={saveText}
            multiline
            placeholder="e.g. Every radio I own still plays your songs"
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
          <View style={{ flexDirection: 'row' }}>
            <Button title="Delete" icon="trash" kind="danger" onPress={confirmDelete} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
