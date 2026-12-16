import React, { useState } from 'react';
import { View } from 'react-native';
import { editTrack } from '../../core/song';
import { emptyTab, slotSeconds, withNotes } from '../../core/tab';
import { parseAsciiTab } from '../../core/tabText';
import type { Song, Track } from '../../core/types';
import type { Change } from '../../state/useSong';
import { PanelSheet } from '../FloatingPanel';
import { Body, Button, Field } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { space } from '../theme';

/**
 * Paste tab (opened from a track's Tab section): text copied from a tab site or a file, six lines a
 * string, read into notes from the bar asked for. Notes go in place of what's in their cells and the rest
 * of the tab stays; what couldn't be placed is said after, and the whole paste is one undo step.
 * Reading the text is src/core/tabText.ts.
 */
export function TabPaste({ open, onClose, song, track, change }: { open: boolean; onClose: () => void; song: Song; track: Track; change: Change }) {
  const [text, setText] = useState('');
  const [bar, setBar] = useState('1');
  const [said, setSaid] = useState<string[]>([]);
  const noTempo = slotSeconds(song) === 0;
  const startBar = Math.max(1, Math.round(Number(bar)) || 1);

  const write = () => {
    const parsed = parseAsciiTab(text, song, startBar - 1, new Date());
    if (parsed.notes.length > 0) {
      change((s) => {
        const t = s.tracks.find((x) => x.id === track.id);
        if (!t) return s;
        return editTrack(s, t.id, { tab: { ...withNotes(t.tab ?? emptyTab(), s, parsed.notes), on: true } }, new Date());
      });
    }
    const lines = [parsed.notes.length === 0 ? "Didn't find any tab to write. Paste six lines, one for each string, with the highest string on top." : `Wrote ${parsed.notes.length} ${parsed.notes.length === 1 ? 'note' : 'notes'} in ${parsed.bars} ${parsed.bars === 1 ? 'bar' : 'bars'}, from bar ${startBar}.`];
    if (parsed.skippedSystems > 0) lines.push(`Left out ${parsed.skippedSystems} ${parsed.skippedSystems === 1 ? 'part' : 'parts'} that weren't six strings.`);
    if (parsed.crowded > 0) lines.push(`Left out ${parsed.crowded} ${parsed.crowded === 1 ? 'note' : 'notes'} with no room in their bar.`);
    setSaid(lines);
  };

  return (
    <PanelSheet
      id="tabPaste"
      open={open}
      onClose={onClose}
      size={{ width: 560, height: 640 }}
      header={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1, gap: space.xs }}>
            <BigTitle>Paste tab</BigTitle>
            <Body soft>{track.name}</Body>
          </View>
          <HeaderButton icon="checkmark" label="Done" onPress={onClose} fallback="✓" />
        </View>
      }
    >
      {noTempo ? (
        <Body soft>Set the song's tempo to paste tab. The notes are placed on its bars.</Body>
      ) : (
        <View style={{ gap: space.md }}>
          <Field label="Tab" value={text} onChangeText={setText} multiline numberOfLines={8} placeholder={'e|--0--3--|\nB|--1--0--|\nG|--0--0--|\nD|--2--0--|\nA|--3--2--|\nE|-----3--|'} autoCapitalize="none" autoCorrect={false} />
          <Field label="Start at bar" value={bar} onChangeText={setBar} keyboardType="number-pad" />
          <Body soft>Each bar's width is spread over the song's beats, so the spacing in the text becomes the timing.</Body>
          <Button title="Write tab" kind="primary" disabled={text.trim().length === 0} onPress={write} />
          {said.map((line) => (
            <Body key={line} soft>
              {line}
            </Body>
          ))}
        </View>
      )}
    </PanelSheet>
  );
}
