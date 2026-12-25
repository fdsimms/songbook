import React, { useMemo } from 'react';
import type { SnapGrid } from '../../core/grid';
import { Pressable, Text, View } from 'react-native';
import { moveTargets } from '../../core/arrange';
import { editSection, moveSection, moveSectionEdge, passesOf, passLengthOf, removeSection, SECTION_NAMES, sectionStep, snapToBeat, switchPass } from '../../core/loop';
import { replaceClip } from '../../core/song';
import { sectionColorIndexes } from '../../core/sectionColor';
import type { TrackColumn } from '../../core/layout';
import { formatTenths, songLength } from '../../core/timeline';
import type { Clip, Section, Song } from '../../core/types';
import { Body, Button, Chips, Icon, Label, NudgeRow, PanelBody, PanelHeader, pressDim } from '../kit';
import { NameField } from '../NameField';
import { useNoteHelp } from '../TermHelp';
import { dim, radius, sectionColors, size, space, useColors } from '../theme';
import type { Change } from '../../state/useSong';
import { SectionArrange } from './SectionArrange';
import { SectionBlock } from './SectionHandles';

export const SECTION_H = 30;

const NO_TARGETS: { at: number; title: string }[] = [];
const NO_NEIGHBORS: number[] = [];

/** The row's buttons: as tall as fits in it, boxed like a track's mute and solo (LaneToggle.tsx). */
const KEY_H = 24;
const KEY_W = { wide: 34, narrow: 26, tiles: 34 } as const;

/**
 * The row's name, beside it, and the button that adds a section at the playhead. `words` is the button that shows and
 * hides the words and chords row under this one, where nothing else does; null where a menu has it.
 */
export function SectionLaneHeader({
  column,
  disabled,
  onAdd,
  words,
}: {
  column: TrackColumn;
  disabled: boolean;
  onAdd: () => void;
  words: { on: boolean; disabled: boolean; onPress: () => void } | null;
}) {
  const c = useColors();
  // The narrow column has room for the name or a second button, and a column of tiles for neither.
  const named = column === 'wide' || (column === 'narrow' && !words);
  const key = { width: KEY_W[column], height: KEY_H, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' } as const;
  // Taller to a finger than the row, mostly below: the playhead's buttons are just above.
  const slop = { top: 3, bottom: 13, left: 2, right: 2 };
  return (
    <View
      style={{
        height: SECTION_H,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: named ? 'flex-start' : 'center',
        gap: space.xs,
        paddingHorizontal: named ? space.smd : 0,
      }}
    >
      {named ? (
        <Text numberOfLines={1} style={{ flex: 1, color: c.inkSoft, fontSize: size.tiny }}>
          Sections
        </Text>
      ) : null}
      {words ? (
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Words and chords"
          accessibilityState={{ checked: words.on, disabled: words.disabled }}
          disabled={words.disabled}
          hitSlop={slop}
          onPress={words.onPress}
          style={pressDim({ ...key, backgroundColor: words.on ? c.accentSoft : c.key, opacity: words.disabled ? dim.disabled : 1 })}
        >
          <Icon name="text.quote" size={14} color={words.on ? c.accent : c.inkSoft} fallback="❝" />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add a section at the playhead"
        accessibilityState={{ disabled }}
        disabled={disabled}
        hitSlop={words ? slop : { ...slop, left: 12, right: space.smd }}
        onPress={onAdd}
        style={pressDim({ ...key, backgroundColor: c.key, opacity: disabled ? dim.disabled : 1 })}
      >
        <Icon name="plus" size={14} color={c.inkSoft} fallback="+" />
      </Pressable>
    </View>
  );
}

/**
 * The strip of sections above the tracks: one block per section, where it sits on the timeline.
 * Tapping one selects it: it gets handles to drag its ends, can be dragged to move it, and gets a bar to loop it (`SectionBlock`,
 * `SectionBar`), and the bar's More opens its panel (`SectionPanel`). The one going round has the loop mark.
 */
export function SectionLane({
  song,
  pps,
  width,
  selectedId,
  loopId,
  snap,
  locked,
  onSelect,
  onEdit,
  onMove,
  onDragging,
}: {
  song: Song;
  pps: number;
  width: number;
  selectedId: string | null;
  loopId: string | null;
  /** What an edge dragged lands on while Snap is on (`snapGridFor`); null otherwise. */
  snap: SnapGrid | null;
  /** While recording, an edge can't be dragged. */
  locked: boolean;
  onSelect: (id: string | null) => void;
  onEdit: (id: string, changes: Pick<Section, 'start' | 'end'>) => void;
  /** A section dragged to start before `at` (a start of another section, or the song's end). */
  onMove: (id: string, at: number) => void;
  onDragging: (on: boolean) => void;
}) {
  const c = useColors();
  const colors = useMemo(() => sectionColorIndexes(song.sections, sectionColors.length), [song.sections]);
  const targets = useMemo(() => (selectedId ? moveTargets(song, selectedId, songLength(song)) : []), [song, selectedId]);
  const neighbors = useMemo(() => song.sections.flatMap((s) => (s.id === selectedId ? [] : [s.start, s.end])), [song.sections, selectedId]);
  return (
    <Pressable
      accessibilityLabel="Sections"
      onPress={() => onSelect(null)}
      style={{ width, height: SECTION_H, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface }}
    >
      {song.sections.map((s) => (
        <SectionBlock
          key={s.id}
          section={s}
          tint={sectionColors[colors.get(s.id) ?? 0]}
          pps={pps}
          selected={s.id === selectedId}
          looping={s.id === loopId}
          snap={snap}
          locked={locked}
          bpm={song.bpm}
          targets={s.id === selectedId ? targets : NO_TARGETS}
          neighbors={s.id === selectedId ? neighbors : NO_NEIGHBORS}
          onSelect={() => onSelect(s.id === selectedId ? null : s.id)}
          onEdit={(changes) => onEdit(s.id, changes)}
          onMove={(at) => onMove(s.id, at)}
          onDragging={onDragging}
        />
      ))}
    </Pressable>
  );
}

/** Naming, moving and resizing a section, looping it, and removing it. */
export function SectionPanel({
  song,
  section,
  change,
  position,
  looping,
  onLoop,
  loopDisabled,
  onDone,
  disabled,
  punchTrack,
  onPunch,
}: {
  song: Song;
  section: Section;
  change: Change;
  position: number;
  looping: boolean;
  onLoop: (on: boolean) => void;
  /** Whether the loop button is locked: it can be switched while the song plays, but not while a take or the click does. */
  loopDisabled: boolean;
  onDone: () => void;
  disabled: boolean;
  /** The name of the track whose record button is on, when it's an existing track; null otherwise. */
  punchTrack: string | null;
  /** Records over this section on that track, replacing what's there (src/core/punch.ts). */
  onPunch: () => void;
}) {
  const step = sectionStep(song.bpm);
  // With no tempo there are no beats to step by, so the edges move by half a second.
  const by = song.bpm ? '1 beat' : '0.5 s';
  const aStep = song.bpm ? 'a beat' : 'half a second';
  const set = (changes: Partial<Section>) => change((s) => editSection(s, section.id, changes, new Date()));
  const edge = (which: 'start' | 'end', by: number) => {
    const next = moveSectionEdge(section, which, by, song.bpm);
    set({ start: next.start, end: next.end });
  };
  const toPlayhead = (which: 'start' | 'end') => {
    const t = snapToBeat(position, song);
    if (which === 'start' && t < section.end - step / 2) set({ start: t });
    if (which === 'end' && t > section.start + step / 2) set({ end: t });
  };
  const bar = song.bpm ? (song.beatsPerBar * 60) / song.bpm : 2;
  const help = useNoteHelp(
    'Sections',
    `While a section loops, Play and Record go round it until you stop. Each time around you record is kept as its own take, and the last full one goes on the track. Removing a section keeps the recordings.${
      punchTrack ? ` Record over this replaces just this part of ${punchTrack}. It plays from the count-in's bars before it (at least one), records, and stops by itself a bar after the end (3 seconds without a tempo). The whole recording is kept in Takes.` : ''
    }`,
  );
  return (
    <PanelBody>
      <PanelHeader kind="Section" title={section.name} mark={help.button} onClose={onDone} />
      {help.panel}
      <Button
        title="Loop this section"
        icon="repeat"
        on={looping}
        disabled={loopDisabled}
        onPress={() => onLoop(!looping)}
      />
      <View style={{ gap: space.xs }}>
        <Button title={punchTrack ? `Record over this on ${punchTrack}` : 'Record over this on a track'} icon="record.circle" disabled={disabled || !punchTrack} onPress={onPunch} />
        {punchTrack ? null : <Body soft>Turn on a track's record button first, then this replaces just this part of it.</Body>}
      </View>
      <NameField key={section.id} value={section.name} onName={(name) => set({ name })} autoCapitalize="words" />
      <Chips
        options={SECTION_NAMES.map((n) => ({ value: n as string, title: n }))}
        value={section.name}
        onPick={(name) => set({ name })}
        label={(t) => `Name it ${t}`}
      />
      <NudgeRow
        disabled={disabled}
        label="Starts at"
        value={formatTenths(section.start)}
        buttons={[
          { title: `−${by}`, label: `Start ${aStep} earlier`, onPress: () => edge('start', -step) },
          { title: `+${by}`, label: `Start ${aStep} later`, onPress: () => edge('start', step) },
          { title: 'Playhead', label: 'Start at the playhead', onPress: () => toPlayhead('start') },
        ]}
      />
      <NudgeRow
        disabled={disabled}
        label="Ends at"
        value={formatTenths(section.end)}
        buttons={[
          { title: `−${by}`, label: `End ${aStep} earlier`, onPress: () => edge('end', -step) },
          { title: `+${by}`, label: `End ${aStep} later`, onPress: () => edge('end', step) },
          { title: 'Playhead', label: 'End at the playhead', onPress: () => toPlayhead('end') },
        ]}
      />
      <SectionArrange song={song} section={section} change={change} disabled={disabled} />
      <NudgeRow
        disabled={disabled}
        label="Move the marker only"
        value={`${formatTenths(section.end - section.start)} long`}
        buttons={[
          { title: song.bpm ? '−1 bar' : '−2 s', label: song.bpm ? 'Move the marker a bar earlier' : 'Move the marker two seconds earlier', onPress: () => set(moveSection(section, -bar)) },
          { title: song.bpm ? '+1 bar' : '+2 s', label: song.bpm ? 'Move the marker a bar later' : 'Move the marker two seconds later', onPress: () => set(moveSection(section, bar)) },
        ]}
      />
      <View style={{ flexDirection: 'row' }}>
        <Button
          title="Remove section"
          icon="trash"
          kind="danger"
          small
          disabled={disabled}
          onPress={() => {
            if (looping) onLoop(false);
            change((s) => removeSection(s, section.id, new Date()), { now: true });
            onDone();
          }}
        />
      </View>
    </PanelBody>
  );
}

/** For a clip from a loop recording: switching it to another pass of the same recording. */
export function PassPicker({ song, clip, change, disabled }: { song: Song; clip: Clip; change: Change; disabled?: boolean }) {
  const passes = passesOf(song, clip.takeId);
  const current = song.takes.find((t) => t.id === clip.takeId);
  if (passes.length < 2 || !current?.loop) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Label>Pass</Label>
      <Chips
        options={passes.map((t) => ({ value: t.id, title: String(t.loop!.pass) }))}
        value={clip.takeId}
        disabled={disabled}
        label={(n) => `Use pass ${n}`}
        onPick={(takeId) => {
          const to = passes.find((t) => t.id === takeId);
          const next = to ? switchPass(clip, current, to, passLengthOf(passes)) : null;
          if (next) change((s) => replaceClip(s, next, new Date()), { now: true });
        }}
      />
    </View>
  );
}
