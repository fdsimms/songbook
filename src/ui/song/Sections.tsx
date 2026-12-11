import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { editSection, moveSection, moveSectionEdge, passesOf, removeSection, SECTION_NAMES, sectionStep, snapToBeat, switchPass } from '../../core/loop';
import { replaceClip } from '../../core/song';
import { formatTenths } from '../../core/timeline';
import type { Clip, Section, Song } from '../../core/types';
import { Body, Button, Card, Field, Icon, Label, PanelHeader, tap } from '../kit';
import { radius, size, space, tabular, useColors, weight } from '../theme';
import type { Change } from '../../state/useSong';

export const SECTION_H = 30;

/**
 * The strip of sections above the tracks: one block per section, where it sits on the timeline.
 * Tapping one opens its panel (`SectionPanel`); the one going round has the loop mark.
 */
export function SectionLane({
  song,
  pps,
  width,
  selectedId,
  loopId,
  onSelect,
}: {
  song: Song;
  pps: number;
  width: number;
  selectedId: string | null;
  loopId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityLabel="Sections"
      onPress={() => onSelect(null)}
      style={{ width, height: SECTION_H, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface }}
    >
      {song.sections.map((s) => {
        const selected = s.id === selectedId;
        const looping = s.id === loopId;
        return (
          <Pressable
            key={s.id}
            accessibilityRole="button"
            accessibilityLabel={`${s.name}, ${formatTenths(s.start)} to ${formatTenths(s.end)}${looping ? ', looping' : ''}`}
            onPress={() => onSelect(selected ? null : s.id)}
            style={{
              position: 'absolute',
              left: s.start * pps,
              width: Math.max(6, (s.end - s.start) * pps - 2),
              top: 3,
              bottom: 3,
              borderRadius: 6,
              paddingHorizontal: 6,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              backgroundColor: looping ? c.accent : c.fill,
              borderWidth: selected ? 2 : 0,
              borderColor: looping ? c.ink : c.accent,
              overflow: 'hidden',
            }}
          >
            {looping ? <Icon name="repeat" size={12} color={c.onAccent} fallback="↻" /> : null}
            <Text numberOfLines={1} style={{ flexShrink: 1, color: looping ? c.onAccent : c.ink, fontSize: size.tiny, fontWeight: weight.semibold }}>
              {s.name}
            </Text>
          </Pressable>
        );
      })}
    </Pressable>
  );
}

function StepRow({ label, value, buttons }: { label: string; value: string; buttons: { title: string; label: string; onPress: () => void }[] }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{label}</Text>
        <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{value}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {buttons.map((b) => (
          <Button key={b.title} title={b.title} accessibilityLabel={b.label} onPress={b.onPress} style={{ flex: 1, paddingHorizontal: space.xs }} />
        ))}
      </View>
    </View>
  );
}

/** A row of small choices that scrolls sideways when there are many. */
function Chips<T extends string | number>({ options, value, onPick, label }: { options: { value: T; title: string }[]; value: T | null; onPick: (v: T) => void; label: (title: string) => string }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={label(o.title)}
            onPress={() => {
              tap();
              onPick(o.value);
            }}
            style={{ minHeight: 34, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: on ? c.accent : c.fill }}
          >
            <Text style={{ color: on ? c.onAccent : c.ink, fontSize: size.small, fontWeight: weight.medium }}>{o.title}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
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
  onDone: () => void;
  disabled: boolean;
  /** The name of the track whose record button is on, when it's an existing track; null otherwise. */
  punchTrack: string | null;
  /** Records over this section on that track, replacing what's there (src/core/punch.ts). */
  onPunch: () => void;
}) {
  const step = sectionStep(song.bpm);
  const unit = song.bpm ? 'beat' : '0.5 s';
  const set = (changes: Partial<Section>) => change((s) => editSection(s, section.id, changes, new Date()));
  const edge = (which: 'start' | 'end', by: number) => {
    const next = moveSectionEdge(section, which, by, song.bpm);
    set({ start: next.start, end: next.end });
  };
  const toPlayhead = (which: 'start' | 'end') => {
    const t = snapToBeat(position, song.bpm);
    if (which === 'start' && t < section.end - step / 2) set({ start: t });
    if (which === 'end' && t > section.start + step / 2) set({ end: t });
  };
  const bar = song.bpm ? (song.beatsPerBar * 60) / song.bpm : 2;
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Section" title={section.name} onClose={onDone} />
      <Button
        title={looping ? 'Stop looping' : 'Loop this section'}
        icon="repeat"
        kind={looping ? 'secondary' : 'primary'}
        disabled={disabled}
        onPress={() => onLoop(!looping)}
      />
      <View style={{ gap: space.xs }}>
        <Button title={punchTrack ? `Record over this on ${punchTrack}` : 'Record over this on a track'} icon="record.circle" disabled={disabled || !punchTrack} onPress={onPunch} />
        <Body soft>
          {punchTrack
            ? `Replaces just this part of ${punchTrack}. It plays from a little before, records, and stops by itself at the end. The whole recording is kept in Takes.`
            : "Turn on a track's record button first, then this replaces just this part of it."}
        </Body>
      </View>
      <Field label="Name" value={section.name} onChangeText={(name) => set({ name })} autoCapitalize="words" returnKeyType="done" />
      <Chips
        options={SECTION_NAMES.map((n) => ({ value: n as string, title: n }))}
        value={section.name}
        onPick={(name) => set({ name })}
        label={(t) => `Name it ${t}`}
      />
      <StepRow
        label="Starts at"
        value={formatTenths(section.start)}
        buttons={[
          { title: `−1 ${unit}`, label: `Start a ${unit} earlier`, onPress: () => edge('start', -step) },
          { title: `+1 ${unit}`, label: `Start a ${unit} later`, onPress: () => edge('start', step) },
          { title: 'Playhead', label: 'Start at the playhead', onPress: () => toPlayhead('start') },
        ]}
      />
      <StepRow
        label="Ends at"
        value={formatTenths(section.end)}
        buttons={[
          { title: `−1 ${unit}`, label: `End a ${unit} earlier`, onPress: () => edge('end', -step) },
          { title: `+1 ${unit}`, label: `End a ${unit} later`, onPress: () => edge('end', step) },
          { title: 'Playhead', label: 'End at the playhead', onPress: () => toPlayhead('end') },
        ]}
      />
      <StepRow
        label="Move the whole section"
        value={`${formatTenths(section.end - section.start)} long`}
        buttons={[
          { title: song.bpm ? '−1 bar' : '−2 s', label: song.bpm ? 'Move a bar earlier' : 'Move two seconds earlier', onPress: () => set(moveSection(section, -bar)) },
          { title: song.bpm ? '+1 bar' : '+2 s', label: song.bpm ? 'Move a bar later' : 'Move two seconds later', onPress: () => set(moveSection(section, bar)) },
        ]}
      />
      <Button
        title="Remove section"
        icon="trash"
        kind="danger"
        disabled={disabled}
        onPress={() => {
          if (looping) onLoop(false);
          change((s) => removeSection(s, section.id, new Date()), { now: true });
          onDone();
        }}
      />
      <Body soft>While a section loops, Play and Record go round it until you stop. Each pass you record is kept as its own take, and the last full pass goes on the track. Removing a section keeps the recordings.</Body>
    </Card>
  );
}

/** For a clip from a loop recording: switching it to another pass of the same recording. */
export function PassPicker({ song, clip, change }: { song: Song; clip: Clip; change: Change }) {
  const passes = passesOf(song, clip.takeId);
  const current = song.takes.find((t) => t.id === clip.takeId);
  if (passes.length < 2 || !current?.loop) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Label>Pass</Label>
      <Chips
        options={passes.map((t) => ({ value: t.id, title: String(t.loop!.pass) }))}
        value={clip.takeId}
        label={(n) => `Use pass ${n}`}
        onPick={(takeId) => {
          const to = passes.find((t) => t.id === takeId);
          const next = to ? switchPass(clip, current, to) : null;
          if (next) change((s) => replaceClip(s, next, new Date()), { now: true });
        }}
      />
    </View>
  );
}
