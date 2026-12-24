import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rowEffectSummary, rowTrack } from '../../core/drumEffects';
import { soundLabel } from '../../core/drumRows';
import { editRow } from '../../core/drumTracks';
import { effectsOf } from '../../core/effects';
import { COLUMN } from '../../core/layout';
import { beatUnitOf } from '../../core/timeSignature';
import { EFFECT_NAME, addableEffects, stripSteps } from '../../core/trackPanel';
import type { DrumSound, Song, Track, TrackEffects } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Button, Icon, Label, pressDim } from '../kit';
import { SheetHeader } from '../SheetHeader';
import { SheetModal } from '../SheetModal';
import { radius, size, space, useColors, useContentMax } from '../theme';
import { EffectCard } from './EffectCard';
import { SoundChoice, SoundList } from './VoicePicker';

/**
 * The effects on one row of drums, in the row's settings (DrumRowPanel.tsx): each with what it's set to,
 * opening as the same card a track's is, and Add an effect. They're heard on this row alone
 * (src/core/drumEffects.ts).
 */
export function DrumRowEffects({ song, track, sound, change, disabled }: { song: Song; track: Track; sound: DrumSound; change: Change; disabled: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  // The effect whose card is open, or the list to add one from.
  const [open, setOpen] = useState<keyof TrackEffects | 'add' | null>(null);
  // An effect switched off stays listed until the row's settings close, as on a track.
  const seen = useRef(new Set<string>());
  const drums = track.drums;
  if (!drums) return null;
  const row = rowTrack(track, drums, sound);
  const steps = stripSteps(row, seen.current).flatMap((s) => (s.kind === 'effect' ? [s] : []));
  for (const s of steps) seen.current.add(s.step);
  const times = { bpm: song.bpm, beatsPerBar: song.beatsPerBar, beatUnit: beatUnitOf(song) };
  const save = (effects: TrackEffects) => change((s) => editRow(s, track.id, sound, { effects }, new Date()), { now: true });
  const add = (key: keyof TrackEffects) => {
    const e = effectsOf(row);
    seen.current.add(key);
    save({ ...e, [key]: { ...e[key], on: true } });
    setOpen(key);
  };
  const addable = addableEffects(row, seen.current);
  return (
    <View style={{ gap: space.sm }}>
      <Label>{`Effects on ${soundLabel(drums, sound)}`}</Label>
      {steps.length > 0 ? (
        <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>
          {steps.map((s, i) => {
            const summary = rowEffectSummary(row, s.effect, times);
            return (
              <Pressable
                key={s.step}
                accessibilityRole="button"
                accessibilityLabel={`${s.name}, ${summary}`}
                disabled={disabled}
                onPress={() => setOpen(s.effect as keyof TrackEffects)}
                style={pressDim({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderBottomWidth: i < steps.length - 1 ? 1 : 0, borderBottomColor: c.border, cursor: 'pointer' })}
              >
                <Text style={{ color: c.ink, fontSize: size.body }}>{s.name}</Text>
                <Text numberOfLines={1} style={{ flex: 1, textAlign: 'right', color: c.inkSoft, fontSize: size.small }}>{summary}</Text>
                <Icon name="chevron.right" color={c.inkSoft} size={14} fallback="›" />
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {addable.length > 0 ? <Button title="Add an effect" icon="plus" small disabled={disabled} onPress={() => setOpen('add')} /> : null}
      <SheetModal visible={open !== null} onClose={() => setOpen(null)}>
        <SheetHeader title={open && open !== 'add' ? EFFECT_NAME[open] : 'Add an effect'} {...(open === 'add' ? { onCancel: () => setOpen(null) } : { onDone: () => setOpen(null) })} />
        <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
          {open === 'add' ? (
            <SoundList>
              {addable.map((key, i) => (
                <SoundChoice key={key} name={EFFECT_NAME[key]} detail="" opens last={i === addable.length - 1} onPress={() => add(key)} />
              ))}
            </SoundList>
          ) : open ? (
            <EffectCard track={row} effect={open} times={times} onChange={save} spectrum={{ kind: 'row', live: false }} place={{ shape: 'sheet' }} />
          ) : null}
        </ScrollView>
      </SheetModal>
    </View>
  );
}
