import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecordingsOnGrid } from '../../core/gridChange';
import { failureText } from '../../core/failure';
import { COLUMN } from '../../core/layout';
import { readMidiFile, type BringInHow, type MidiRead } from '../../core/midiFile';
import { asksFirst, bringInFile, broughtInFileLines, emptyKeys, fileGrid, partNames, planText, type MidiPlan } from '../../core/midiParts';
import type { Song, Track } from '../../core/types';
import { askRecordings } from '../../state/askRecordings';
import { pickMidiFile } from '../../state/midiFiles';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, Label, Mark, Notice, pressedRow, Row, Segmented, Switch } from '../kit';
import { SheetHeader } from '../SheetHeader';
import { SheetModal } from '../SheetModal';
import { size, space, useColors, useContentMax, weight } from '../theme';
import { useBusy } from '../useBusy';

/**
 * Bring in a MIDI file, from a Keys track's Notes card (MidiFileButtons.tsx) or the Tracks tab's Add menu: a file is
 * picked, and a sheet shows its parts to tick, whether each goes on a track of its own, and its tempo (every one of those
 * is decided in src/core/midiParts.ts). A file with nothing to ask about goes straight in (`asksFirst`). It's all one
 * change, so one Undo takes it back.
 */

/** The file being brought in and what's picked so far; `grid` is null until the tempo's switch is touched. */
interface Open {
  read: MidiRead;
  name: string;
  picked: number[];
  to: MidiPlan['to'];
  how: BringInHow;
  grid: boolean | null;
}

export interface MidiTold {
  lines: string[];
  failed: boolean;
}

/** `track` is the Keys track it's opened from, null on the Tracks tab. `onTold` hears what the file did or why it couldn't be read; without it, a file that can't be read says so in the sheet. */
export function useMidiFile({ song, track, change, onTold }: { song: Song; track: Track | null; change: Change; onTold?: (told: MidiTold | null) => void }): { pick: () => void; busy: boolean; sheet: React.ReactNode } {
  const [open, setOpen] = useState<Open | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { busy, run } = useBusy();
  const trackId = track?.id ?? null;

  const pick = async () => {
    onTold?.(null);
    let name = 'the MIDI file';
    try {
      const file = await pickMidiFile();
      if (!file) return;
      name = file.name;
      const read = readMidiFile(file.bytes);
      const next: Open = { read, name, picked: read.parts.map((_, i) => i), to: read.parts.length > 1 || !track ? 'tracks' : 'track', how: 'add', grid: null };
      if (asksFirst(song, read, trackId)) setOpen(next);
      else bring(next, planOf(next, song, trackId), 'stay');
    } catch (e) {
      const why = failureText(`Couldn't bring in ${name}.`, e);
      if (onTold) onTold({ lines: [why], failed: true });
      else setFailed(why);
    }
  };

  const bring = (file: Open, plan: MidiPlan, recordings: RecordingsOnGrid) => {
    const now = new Date();
    // The song as it is now, in case it changed while the picker or a question was open.
    change((s) => bringInFile(s, file.read, plan, recordings, now), { now: true });
    onTold?.({ lines: broughtInFileLines(song, file.read, plan, file.name, now), failed: false });
    setOpen(null);
  };

  const add = (file: Open) => {
    const plan = planOf(file, song, trackId);
    if (!plan.grid) return bring(file, plan, 'stay');
    askRecordings(song, plan.grid, (recordings) => bring(file, plan, recordings), () => setOpen({ ...file, grid: false }));
  };

  const close = () => {
    setOpen(null);
    setFailed(null);
  };
  const sheet = (
    <SheetModal visible={open !== null || failed !== null} onClose={close}>
      <SheetHeader title="Bring in a MIDI file" subtitle={open?.name} onCancel={close} />
      {open ? <MidiChoices song={song} track={track} open={open} onChange={setOpen} onAdd={() => add(open)} /> : failed ? <Notice text={failed} style={{ margin: space.lg }} /> : null}
    </SheetModal>
  );
  return { pick: () => void run('pick', pick), busy: busy.has('pick'), sheet };
}

function planOf(file: Open, song: Song, trackId: string | null): MidiPlan {
  const grid = fileGrid(file.read, song);
  return { picked: file.picked, to: file.to, trackId, how: file.how, grid: grid && (file.grid ?? grid.on) ? grid.changes : null };
}

/** Longer than this, the track's name doesn't fit beside "A track for each part" on a phone. */
const SHORT_NAME = 12;

function MidiChoices({ song, track, open, onChange, onAdd }: { song: Song; track: Track | null; open: Open; onChange: (open: Open) => void; onAdd: () => void }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const insets = useSafeAreaInsets();
  const { read, picked } = open;
  const trackId = track?.id ?? null;
  const grid = useMemo(() => fileGrid(read, song), [read, song]);
  const plan = planOf(open, song, trackId);
  const said = planText(song, read, plan, open.name, new Date());
  // On one track the parts name no tracks, so they're as the file has them.
  const names = open.to === 'track' ? partNames({ tracks: [] }, read.parts, null) : partNames(song, read.parts, trackId);
  const has = track?.notes?.notes.length ?? 0;
  const toggle = (i: number) => onChange({ ...open, picked: picked.includes(i) ? picked.filter((p) => p !== i) : [...picked, i].sort((a, b) => a - b) });
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
    >
      {track && read.parts.length > 1 ? (
        <Segmented
          options={[
            { value: 'tracks', label: 'A track for each part' },
            { value: 'track', label: `All on ${track.name.length > SHORT_NAME ? 'this track' : track.name}` },
          ]}
          value={open.to}
          onChange={(to) => onChange({ ...open, to })}
        />
      ) : null}
      {read.parts.length > 0 ? (
        <Card>
          {read.parts.map((part, i) => {
            const on = picked.includes(i);
            const notes = part.notes.length === 1 ? '1 note' : `${part.notes.length} notes`;
            return (
              <Pressable
                key={i}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${names[i]}, ${notes}`}
                onPress={() => toggle(i)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border, backgroundColor: pressedRow(c, pressed) })}
              >
                <Mark kind="check" on={on} />
                <View style={{ flex: 1, gap: space.xxs }}>
                  <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{names[i]}</Text>
                  <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{notes}</Text>
                </View>
              </Pressable>
            );
          })}
        </Card>
      ) : null}
      {track && open.to === 'track' && !emptyKeys(song, track.id) ? (
        <View style={{ gap: space.xsm }}>
          <Label>{`${track.name} has ${has === 1 ? '1 note' : `${has} notes`}`}</Label>
          <Segmented
            options={[
              { value: 'add', label: 'Add to them' },
              { value: 'replace', label: 'Replace them' },
            ]}
            value={open.how}
            onChange={(how) => onChange({ ...open, how })}
          />
        </View>
      ) : null}
      {grid && read.notes.length > 0 ? (
        grid.changes ? (
          <Card>
            <Row title="Use the file's tempo" subtitle={grid.lines.join('\n')}>
              <Switch accessibilityLabel="Use the file's tempo" value={plan.grid !== null} onValueChange={(on) => onChange({ ...open, grid: on })} />
            </Row>
          </Card>
        ) : (
          <Notice text={["Can't use the file's tempo.", ...grid.lines].join('\n')} />
        )
      ) : null}
      {said.lines.map((line) => (
        <Body key={line} soft style={{ fontSize: size.small }}>
          {line}
        </Body>
      ))}
      {read.parts.length > 0 ? <Button title={said.button} icon="plus" kind="primary" disabled={!said.ready} onPress={onAdd} /> : null}
    </ScrollView>
  );
}
