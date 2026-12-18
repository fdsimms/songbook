import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SongAudio } from '../../../modules/song-audio';
import { failureText } from '../../core/failure';
import { COLUMN } from '../../core/layout';
import { skippedMessage, splitPicked, type PickedFile } from '../../core/pickedAudio';
import { onNewTracks, sentStem, trackNameOfFile } from '../../core/roundTrip';
import { formatTime } from '../../core/timeline';
import type { Song } from '../../core/types';
import { canPickAudioFiles, importAsTakes, pickAudioFiles } from '../../state/pickAudio';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Icon, pressedRow } from '../kit';
import { useNoteHelp } from '../TermHelp';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { radius, size, space, useColors, useContentMax, weight } from '../theme';
import { SheetModal } from '../SheetModal';

/**
 * Add tracks from files, on the Tracks tab: audio files picked in Files (or Finder on the Mac), each put on a
 * new track of its own from the song's start (src/core/roundTrip.ts `onNewTracks`), the way Logic exports a
 * project's tracks. The song's own stems, sent out and coming back with the rest, start unpicked
 * (`sentStem`). `useTracksFromFiles` gives the action for the Add menu and the sheet to render.
 */

interface Picked {
  file: PickedFile;
  track: string;
  duration: number | null;
  sent: boolean;
  on: boolean;
}

export function useTracksFromFiles({ song, storage, change }: { song: Song; storage: Storage | null; change: Change }): {
  /** Whether this build can pick files (not the web preview). */
  offered: boolean;
  pick: () => void;
  busy: boolean;
  sheet: React.ReactNode;
} {
  const [picked, setPicked] = useState<Picked[] | null>(null);
  const [skipped, setSkipped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    if (!storage || busy) return;
    setBusy(true);
    setError(null);
    try {
      const files = await pickAudioFiles();
      if (files.length === 0) return;
      const { usable, skipped: left } = splitPicked(files);
      const rows: Picked[] = [];
      for (const file of usable) {
        const sent = sentStem(file.name, song.title);
        const duration = SongAudio ? await SongAudio.duration(file.path).catch(() => null) : null;
        rows.push({ file, track: trackNameOfFile(file.name, song.title), duration, sent, on: !sent });
      }
      setSkipped(skippedMessage(left));
      setPicked(rows);
    } catch (e) {
      setError(failureText("Couldn't open the files.", e));
      setPicked([]);
    } finally {
      setBusy(false);
    }
  }

  // The picker's copies of files that weren't added, so they don't sit in the cache.
  async function forget(rows: Picked[]) {
    if (!storage) return;
    for (const r of rows) await storage.files.remove(r.file.path).catch(() => undefined);
  }

  function close() {
    if (busy) return;
    void forget(picked ?? []);
    setPicked(null);
    setSkipped(null);
    setError(null);
  }

  async function add() {
    if (!storage || !picked || busy) return;
    const chosen = picked.filter((r) => r.on);
    if (chosen.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const names = new Map(chosen.map((r) => [r.file.path, r.track]));
      const now = new Date();
      const takes = await importAsTakes(storage, song.id, chosen.map((r) => r.file), now, (f) => names.get(f.path) ?? trackNameOfFile(f.name, song.title));
      // A change to the song as it is now: the song moved on while the files were copied in.
      change((s) => onNewTracks(s, takes, now), { now: true, history: false });
      await forget(picked.filter((r) => !r.on));
      setPicked(null);
      setSkipped(null);
    } catch (e) {
      setError(failureText("Couldn't add the tracks.", e));
    } finally {
      setBusy(false);
    }
  }

  const sheet = (
    <TracksSheet
      rows={picked}
      skipped={skipped}
      error={error}
      busy={busy}
      onToggle={(i) => setPicked((p) => p && p.map((r, j) => (j === i ? { ...r, on: !r.on } : r)))}
      onAdd={() => void add()}
      onClose={close}
    />
  );
  return { offered: canPickAudioFiles && !!storage, pick: () => void pick(), busy, sheet };
}

function TracksSheet({
  rows,
  skipped,
  error,
  busy,
  onToggle,
  onAdd,
  onClose,
}: {
  rows: Picked[] | null;
  skipped: string | null;
  error: string | null;
  busy: boolean;
  onToggle: (i: number) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const insets = useSafeAreaInsets();
  const count = rows?.filter((r) => r.on).length ?? 0;
  const soft = { color: c.inkSoft, fontSize: size.tiny } as const;
  const help = useNoteHelp('Add tracks from files', 'Each file goes on a new track of its own, starting at the beginning of the song, the way Logic exports them.');
  return (
    <SheetModal visible={rows !== null} onClose={onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>Add tracks from files</BigTitle>
          </View>
          {help.button}
          <HeaderButton icon="xmark" label="Cancel" onPress={onClose} fallback="×" />
        </View>
        {help.panel}
        {rows && rows.length > 0 ? (
          <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>
            {rows.map((r, i) => (
              <Pressable
                key={r.file.path}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: r.on }}
                accessibilityLabel={r.track}
                onPress={() => onToggle(i)}
                style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, padding: space.md, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border, backgroundColor: pressedRow(c, pressed) })}
              >
                <Icon name={r.on ? 'checkmark.circle.fill' : 'circle'} color={r.on ? c.accent : c.inkFaint} size={22} fallback={r.on ? '☑' : '☐'} />
                <View style={{ flex: 1, gap: space.xxs }}>
                  <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{r.track}</Text>
                  <Text style={soft}>{r.file.name}</Text>
                  {r.duration ? <Text style={soft}>{`Length ${formatTime(r.duration)}`}</Text> : null}
                  {r.sent ? <Text style={soft}>One of the tracks you sent. Left out unless you pick it.</Text> : null}
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
        {skipped ? <Body>{skipped}</Body> : null}
        {error ? <Body style={{ color: c.danger }}>{error}</Body> : null}
        {rows && rows.length > 0 ? (
          <Button
            title={count === 0 ? 'Pick a file' : count === 1 ? 'Add 1 track' : `Add ${count} tracks`}
            icon="plus"
            kind="primary"
            busy={busy}
            disabled={count === 0}
            onPress={onAdd}
          />
        ) : null}
      </ScrollView>
    </SheetModal>
  );
}
