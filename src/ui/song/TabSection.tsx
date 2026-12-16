import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { errorDetail } from '../../core/failure';
import { editTrack } from '../../core/song';
import { emptyTab, slotSeconds, tuningOf } from '../../core/tab';
import { fingerNotes } from '../../core/tabFinger';
import { capoOf } from '../../core/chords';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { pitchedNotesOf } from '../../state/tabFromTrack';
import type { Change } from '../../state/useSong';
import { Body, Button } from '../kit';
import { space } from '../theme';
import { Toggle } from './EffectParts';
import { TabEditor } from './TabEditor';
import { TabPaste } from './TabPaste';

/**
 * A track's Tab section in its panel: whether its tab is shown as a row on the Tracks tab, the tuning it's
 * written in, the button that opens the Tab editor (TabEditor.tsx), and three ways to fill it without
 * typing every fret: from a Keys track's notes or the notes heard in a recording (src/core/tabFinger.ts
 * chooses the strings and frets), or from tab pasted as text (TabPaste.tsx).
 */
export function TabSection({ song, track, storage, change }: { song: Song; track: Track; storage: Storage | null; change: Change }) {
  const [editing, setEditing] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string[]>([]);
  const tab = track.tab ?? emptyTab();
  const edit = (next: typeof tab) => change((s) => editTrack(s, track.id, { tab: next }, new Date()));
  const noTempo = slotSeconds(song) === 0;
  const fromNotes = !!track.notes;
  const canRead = fromNotes ? track.notes!.notes.length > 0 : track.clips.length > 0 && !!storage;

  const write = async () => {
    setBusy(true);
    setSaid([]);
    try {
      const heard = await pitchedNotesOf(song, track, storage);
      const r = fingerNotes(song, tuningOf(song), capoOf(song.capo), heard, new Date());
      const lines: string[] = [];
      if (r.notes.length === 0) lines.push(heard.length === 0 ? `Didn't find any notes on ${track.name}.` : `None of the notes on ${track.name} fit the guitar's strings.`);
      else {
        // The track and the song as they are now, not as they were when the notes were being read.
        change((s) => {
          const t = s.tracks.find((x) => x.id === track.id);
          return t ? editTrack(s, t.id, { tab: { ...(t.tab ?? emptyTab()), on: true, notes: r.notes } }, new Date()) : s;
        });
        lines.push(`Wrote ${r.notes.length} ${r.notes.length === 1 ? 'note' : 'notes'}.`);
      }
      if (r.outOfRange > 0) lines.push(`Left out ${r.outOfRange} ${r.outOfRange === 1 ? 'note' : 'notes'} too low or too high for the strings.`);
      if (r.crowded > 0) lines.push(`Left out ${r.crowded} ${r.crowded === 1 ? 'note' : 'notes'} that landed on the same beat as another.`);
      setSaid(lines);
    } catch (e) {
      setSaid([`Couldn't read the notes on ${track.name}. ${errorDetail(e)}`.trim()]);
    } finally {
      setBusy(false);
    }
  };

  const ask = () => {
    if (tab.notes.length === 0) {
      void write();
      return;
    }
    Alert.alert('Replace the tab?', `The ${tab.notes.length} ${tab.notes.length === 1 ? 'note' : 'notes'} written now will be replaced. Undo brings them back.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Replace', style: 'destructive', onPress: () => void write() },
    ]);
  };

  return (
    <View style={{ gap: space.md }}>
      <Toggle title="Show tab on the Tracks tab" help="showTab" on={tab.on} onToggle={(on) => edit({ ...tab, on })} />
      <Body soft>{`Tuning: ${tuningOf(song).name}`}</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          title="Open Tab editor"
          icon="guitars"
          onPress={() => {
            // Opening it to write is a decision to see it, so the row comes on with it.
            if (!tab.on) edit({ ...tab, on: true });
            setEditing(true);
          }}
        />
        <Button title="Paste tab" icon="doc.on.clipboard" onPress={() => setPasting(true)} />
        <Button title={fromNotes ? 'Write from the notes' : 'Write from the recording'} icon="wand.and.stars" busy={busy} disabled={noTempo || !canRead || busy} onPress={ask} />
      </View>
      {fromNotes ? null : <Body soft>Writing from a recording hears one note at a time, so a melody or a single-note riff works best. A chord comes out as a few notes in a row.</Body>}
      {noTempo ? <Body soft>Set the song's tempo to write tab. The notes are placed on its bars.</Body> : null}
      {said.map((line) => (
        <Body key={line} soft>
          {line}
        </Body>
      ))}
      <TabEditor open={editing} onClose={() => setEditing(false)} song={song} track={track} storage={storage} change={change} startBar={0} />
      <TabPaste open={pasting} onClose={() => setPasting(false)} song={song} track={track} change={change} />
    </View>
  );
}
