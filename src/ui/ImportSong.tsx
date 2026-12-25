import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showChord, usableView } from '../core/chords';
import { sheetFacts } from '../core/chordSheetText';
import { failureText } from '../core/failure';
import { COLUMN } from '../core/layout';
import { readSongText, songFromText, writtenAsShapes } from '../core/songText';
import { useApp } from '../state/AppState';
import { pickTextFile } from '../state/textFiles';
import { Body, Button, Card, Field, Group, Label, Notice, Row, Switch } from './kit';
import { SheetHeader } from './SheetHeader';
import { SettledScrollView } from './SettledScrollView';
import { SheetModal } from './SheetModal';
import { ChordSheet } from './song/ChordSheet';
import { VIEW_LABEL } from './song/LyricsView';
import { size, space, useColors, useContentMax } from './theme';
import { useBusy } from './useBusy';

/**
 * Import lyrics and chords, from the song list's + (Songs.tsx): a song written somewhere else, pasted or opened
 * from a file, as ChordPro or with the chords typed over the words (src/core/songText.ts). What was read shows
 * under the text as it will be in the app before anything is saved, with what couldn't be brought in.
 */
export function ImportSong({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <SheetModal visible={open} onClose={onClose}>
      <SheetHeader title="Import a song" onCancel={onClose} />
      {/* Mounted with each opening, so it starts empty. */}
      {open ? <ImportForm onClose={onClose} /> : null}
    </SheetModal>
  );
}

function ImportForm({ onClose }: { onClose: () => void }) {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.form);
  const { storage, settings, refresh } = useApp();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  // Null until it's typed over, so the name follows the text.
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const [cover, setCover] = useState(true);
  const [shapes, setShapes] = useState(true);
  const [busy, setBusy] = useState(false);
  const reading = useBusy();
  const [failed, setFailed] = useState<string | null>(null);

  const read = useMemo(() => readSongText(text, fileName), [text, fileName]);
  const title = typedTitle ?? read.title;
  const asShapes = writtenAsShapes(read);
  const song = useMemo(() => songFromText(read, { title, cover, shapes: asShapes && shapes }, new Date()), [read, title, cover, asShapes, shapes]);
  const facts = sheetFacts({ ...song, kind: undefined });

  const fill = (next: string, name: string) => {
    setText(next);
    setFileName(name);
    setTypedTitle(null);
    setFailed(null);
  };
  const openFile = async () => {
    try {
      const picked = await pickTextFile();
      if (picked) fill(picked.text, picked.name);
    } catch (e) {
      setFailed(failureText("Couldn't read the file.", e));
    }
  };
  const paste = async () => {
    try {
      const copied = await Clipboard.getStringAsync();
      if (copied.trim()) fill(copied, '');
      else setFailed('There are no words to paste. Copy the song first.');
    } catch (e) {
      setFailed(failureText("Couldn't paste.", e));
    }
  };
  const save = async () => {
    if (!storage || busy) return;
    setBusy(true);
    setFailed(null);
    try {
      const saved = await storage.library.saveSong(song, null);
      void refresh();
      onClose();
      router.push({ pathname: '/song/[id]', params: { id: saved.id } });
    } catch (e) {
      setFailed(failureText("Couldn't make the song.", e));
      setBusy(false);
    }
  };

  const empty = !text.trim();
  return (
    <SettledScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Paste" icon="doc.on.clipboard" busy={reading.busy.has('paste')} onPress={() => void reading.run('paste', paste)} />
        <Button title="Open a file" icon="folder" busy={reading.busy.has('file')} onPress={() => void reading.run('file', openFile)} />
      </View>
      {failed ? <Notice text={failed} onDismiss={() => setFailed(null)} /> : null}
      <Field
        label="Words and chords"
        value={text}
        onChangeText={(t) => {
          setText(t);
          setFileName('');
        }}
        multiline
        numberOfLines={6}
        autoCorrect={false}
        placeholder={'e.g.\nG                     Em\nLeave the porch light on for me'}
      />
      {empty ? (
        <Body soft>A ChordPro file, or a page with the chords typed over the words.</Body>
      ) : (
        <>
          <Field label="Title" value={title} onChangeText={setTypedTitle} />
          {read.artist || asShapes ? (
            <Group>
              {read.artist ? (
                <Row title="This is a cover" subtitle={`By ${read.artist}`}>
                  <Switch value={cover} onValueChange={setCover} accessibilityLabel="This is a cover" />
                </Row>
              ) : null}
              {asShapes ? (
                <Row title="Chords are the shapes you play" subtitle={read.capo > 0 ? `With the capo on ${read.capo}. Turn it off if they're the chords you hear.` : "In this tuning. Turn it off if they're the chords you hear."}>
                  <Switch value={shapes} onValueChange={setShapes} accessibilityLabel="Chords are the shapes you play" />
                </Row>
              ) : null}
            </Group>
          ) : null}
          {read.leftOut.length > 0 ? <Notice text={['Not imported:', ...read.leftOut].join('\n')} /> : null}
          <Button title="Make the song" kind="primary" busy={busy} disabled={!storage} onPress={() => void save()} />
          <View style={{ gap: space.sm }}>
            <Label>How it will look</Label>
            <Card style={{ padding: space.lg, gap: space.lg }}>
              {facts.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs }}>
                  {facts.map((f) => (
                    <Text key={f} style={{ color: c.inkSoft, fontSize: size.small }}>
                      {f}
                    </Text>
                  ))}
                </View>
              ) : null}
              <ChordSheet lyrics={song.lyrics} songKey={song.key} chordText={(chord, key) => showChord(chord, settings.chordView, { ...song, key })} />
              {asShapes && shapes && usableView(settings.chordView, song) === 'chords' ? <Body soft>These are the chords as they sound.{` To see the shapes you play, pick ${VIEW_LABEL.shapes} in View on the Lyrics tab.`}</Body> : null}
              {song.notes ? (
                <View style={{ gap: space.xs }}>
                  <Label>Notes</Label>
                  <Body soft>{song.notes}</Body>
                </View>
              ) : null}
            </Card>
          </View>
        </>
      )}
    </SettledScrollView>
  );
}
