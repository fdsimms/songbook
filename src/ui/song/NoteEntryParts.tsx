import React from 'react';
import { Text, View } from 'react-native';
import { keysSoundOf } from '../../core/instruments';
import { DEFAULT_ENTRY_BPM, ROLL_SNAPS } from '../../core/noteEntry';
import { loudnessControls } from '../../core/noteView';
import { clampTyped } from '../../core/typedValue';
import { usePlayKeys } from '../../state/usePlayKeys';
import { Body, Button, Icon, IconButton, Segmented } from '../kit';
import { MenuPill } from '../MenuPill';
import { radius, size, space, tabular, useColors, useWideScale, weight } from '../theme';
import { TypedReadout } from '../TypedValue';
import { Dial, PlainInk, useCardControls } from './EffectCardParts';
import { typedLoudness } from './EffectParts';
import { NotePianoRoll } from './NotePianoRoll';
import { PickedNotes } from './NotesPicking';
import { BarTabs, NoteStepGrid } from './NoteStepGrid';
import { SetTempo } from './SetTempo';
import type { NoteEntry, RollMode } from './useNoteEntry';

/**
 * What a Keys track's notes are entered with, laid out by the phone's panel (NoteEntryPanel.tsx) and the drawer's Notes
 * tab (NoteEntryTab.tsx): the switch between the three views, the roll's tools, the grid's, and the picked note.
 */

/** Room for the roll or the grid: the keyboard's width, how tall their rows are, and how tall the row of loudness bars is (0 for none). */
export interface StageSize {
  keysW: number;
  rowH: number;
  loudness: number;
  squares: { least: number; most: number };
  /** How tall the grid's bars are. */
  tabH: number;
}

/** The piano roll or the step grid, whichever is shown. */
export function NoteStage({ entry: e, sizes }: { entry: NoteEntry; sizes: StageSize }) {
  return (
    <View style={{ flex: 1, gap: space.sm }}>
      <LiveNotes entry={e} />
      {e.view === 'grid' ? (
        <>
          <BarTabs entry={e} height={sizes.tabH} />
          <NoteStepGrid entry={e} least={sizes.squares.least} most={sizes.squares.most} />
        </>
      ) : (
        <NotePianoRoll entry={e} rowH={sizes.rowH} keysW={sizes.keysW} loudness={sizes.loudness} />
      )}
    </View>
  );
}

/** Keeps the synth open so a tapped note sounds as the finger lands. A part of its own, since the Play view opens it for itself (PlayKeys.tsx). */
function LiveNotes({ entry: e }: { entry: NoteEntry }) {
  usePlayKeys(e.song, e.storage, e.track.id, keysSoundOf(e.track), 'asMixed');
  return null;
}

export function ViewSwitch({ entry: e, compact, snug, disabled }: { entry: NoteEntry; compact?: boolean; /** On the narrowest phones (`Segmented`). */ snug?: boolean; disabled?: boolean }) {
  return (
    <Segmented
      fit={!compact}
      snug={snug}
      compact={compact}
      disabled={disabled}
      options={[
        { value: 'grid', label: 'Step grid' },
        { value: 'roll', label: 'Piano roll' },
        { value: 'play', label: 'Play' },
      ]}
      value={e.view}
      onChange={e.setView}
    />
  );
}

/** What a tap does on the roll. */
export function ModeSwitch({ entry: e }: { entry: NoteEntry }) {
  return (
    <Segmented
      compact
      options={[
        { value: 'draw', label: 'Draw' },
        { value: 'select', label: 'Select' },
        { value: 'erase', label: 'Erase' },
      ]}
      value={e.mode}
      onChange={e.setMode}
    />
  );
}

/** What notes snap to on the roll. */
export function SnapPill({ entry: e }: { entry: NoteEntry }) {
  const title = ROLL_SNAPS.find((s) => s.grid === e.snap)?.title ?? 'Off';
  return (
    <MenuPill
      text={e.snap === 0 ? 'Snap off' : title}
      label={e.snap === 0 ? 'Snap is off. Pick what notes snap to.' : `Notes snap to: ${title}. Pick another.`}
      title="Snap notes to"
      items={ROLL_SNAPS.map((s) => ({ title: s.title, checked: s.grid === e.snap, onPress: () => e.setSnap(s.grid) }))}
    />
  );
}

/** The roll's zoom in a wide window's bar: fewer or more bars, and shorter or taller rows. A phone has a pinch, and More. */
export function ZoomButtons({ entry: e }: { entry: NoteEntry }) {
  return (
    <>
      <ZoomPair icon="arrow.left.and.right" fallback="↔" less="Zoom the notes out" more="Zoom the notes in" onPress={(more) => e.zoomBy('across', more)} />
      <ZoomPair icon="arrow.up.and.down" fallback="↕" less="Shorter rows" more="Taller rows" onPress={(more) => e.zoomBy('tall', more)} />
    </>
  );
}

function ZoomPair({ icon, fallback, less, more, onPress }: { icon: 'arrow.left.and.right' | 'arrow.up.and.down'; fallback: string; less: string; more: string; onPress: (more: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, backgroundColor: c.fill }}>
      <IconButton icon="minus" label={less} color={c.ink} diameter={30} fallback="−" onPress={() => onPress(false)} />
      <Icon name={icon} color={c.inkSoft} size={14} fallback={fallback} />
      <IconButton icon="plus" label={more} color={c.ink} diameter={30} fallback="+" onPress={() => onPress(true)} />
    </View>
  );
}

/** Longer notes on the grid: on, a note is two taps, where it starts and where it ends. */
export function LongerNotes({ entry: e }: { entry: NoteEntry }) {
  return <Button title="Longer notes" small on={e.longer} onPress={e.toggleLonger} />;
}

/** The grid's rows an octave down or up. */
export function OctaveRows({ entry: e, diameter }: { entry: NoteEntry; diameter?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <OctaveButton by={-1} label="Show the octave below" diameter={diameter} onPress={e.lower} />
      <OctaveButton by={1} label="Show the octave above" diameter={diameter} onPress={e.higher} />
    </View>
  );
}

export function OctaveButton({ by, label, diameter = 36, onPress }: { by: 1 | -1; label: string; diameter?: number; onPress: (() => void) | null }) {
  const c = useColors();
  return <IconButton icon={by > 0 ? 'chevron.up' : 'chevron.down'} label={label} color={c.ink} background={c.fill} diameter={diameter} square disabled={!onPress} fallback={by > 0 ? '▴' : '▾'} onPress={() => onPress?.()} />;
}

const MODE_HINT: Record<Exclude<RollMode, 'select'>, string> = {
  draw: 'Tap an empty square to add a note. Drag a note to move it, or drag its right end to change its length.',
  erase: 'Tap a note to delete it. Switch to Draw to add notes.',
};

/** What a tap on the grid does now. */
export function hintOf(e: NoteEntry): string {
  if (!e.longer) return 'Tap a square to turn a note on or off.';
  return e.waiting ? 'Tap where the note should end.' : 'Tap where the note should start.';
}

/** How tall the picked note's row is on a phone, whether it has a note or its hint: under a roll with loudness bars, where its loudness is a number, and with a knob as tall as itself, and that in a short panel. */
const PICKED_ROW = { number: 44, knob: 52, short: 40 } as const;
export type PickedRow = keyof typeof PICKED_ROW;
export const pickedRowH = (row: PickedRow): number => PICKED_ROW[row];

/** The picked note's name, loudness and octave, and Remove (in Select, what's picked and can be done with it, NotesPicking.tsx): in a row on a phone, two rows in a column beside the roll (`stacked`), or down a card in a wide window. */
export function PickedNote({ entry: e, card, stacked, row: kind = 'knob' }: { entry: NoteEntry; card?: boolean; stacked?: boolean; /** What the row has its loudness as, and how tall it is. */ row?: PickedRow }) {
  const c = useColors();
  const scale = useWideScale();
  const { pick } = e;
  const tall = PICKED_ROW[kind];
  if (e.mode === 'select') return <PickedNotes entry={e} row={kind} card={card} stacked={stacked} />;
  if (!pick)
    return (
      <View style={{ minHeight: card ? undefined : tall, justifyContent: 'center' }}>
        <Body soft style={{ fontSize: size.caption }}>{MODE_HINT[e.mode]}</Body>
      </View>
    );
  const name = (
    <Text numberOfLines={1} style={{ minWidth: card ? undefined : 36, color: c.ink, fontSize: card ? size.heading : size.lead, fontWeight: weight.bold }}>{e.nameOf(pick.pitch)}</Text>
  );
  if (card)
    return (
      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
          {name}
          <Button title="Remove" small onPress={e.remove} />
        </View>
        <View style={{ flexDirection: 'row' }}>
          <LoudnessDial key={pick.id} value={pick.velocity} of={`${e.nameOf(pick.pitch)} note`} color={e.color} diameter={Math.round(72 * scale)} onChange={e.turnPicks} />
        </View>
        <View style={{ gap: space.sm }}>
          <Button title="Octave up" small disabled={pick.pitch > 115} onPress={() => e.octave(1)} />
          <Button title="Octave down" small disabled={pick.pitch < 12} onPress={() => e.octave(-1)} />
        </View>
      </View>
    );
  const loudness = (
    <View style={{ flex: 1 }}>
      <RowLoudness key={pick.id} row={kind} value={pick.velocity} of={`${e.nameOf(pick.pitch)} note`} color={e.color} onChange={e.turnPicks} />
    </View>
  );
  const octaves = (
    <View style={{ flexDirection: 'row', gap: space.xsm }}>
      <OctaveButton by={-1} label="Move the note down an octave" onPress={pick.pitch < 12 ? null : () => e.octave(-1)} />
      <OctaveButton by={1} label="Move the note up an octave" onPress={pick.pitch > 115 ? null : () => e.octave(1)} />
    </View>
  );
  const remove = <Button title="Remove" small onPress={e.remove} />;
  const row = { flexDirection: 'row', alignItems: 'center', gap: space.md } as const;
  if (stacked)
    return (
      <View style={{ gap: space.sm }}>
        <View style={[row, { minHeight: tall }]}>
          {name}
          {loudness}
        </View>
        <View style={[row, { justifyContent: 'space-between' }]}>
          {octaves}
          {remove}
        </View>
      </View>
    );
  return (
    <View style={[row, { minHeight: tall }]}>
      {name}
      {loudness}
      {octaves}
      {remove}
    </View>
  );
}

/** The loudness of the picked notes as a knob (what they average, when there's more than one). */
export function LoudnessDial({ value, of, color, diameter, beside, onChange }: { value: number; /** The notes it's for, read before its name. */ of: string; color: string; diameter: number; beside?: boolean; onChange: (loudness: number) => void }) {
  const turns = useCardControls(value, loudnessControls, onChange);
  return (
    <PlainInk tone={color}>
      <Dial knob={turns.controls.knobs[0]!} of={of} turns={turns} diameter={diameter} beside={beside} />
    </PlainInk>
  );
}

/** Its loudness in the picked notes' row: a knob, or under a roll that has it as bars a number, which a tap types over. */
export function RowLoudness({ row, value, of, color, onChange }: { row: PickedRow; value: number; of: string; color: string; onChange: (loudness: number) => void }) {
  const c = useColors();
  if (row !== 'number') return <LoudnessDial value={value} of={of} color={color} diameter={PICKED_ROW[row]} beside onChange={onChange} />;
  const knob = loudnessControls(value).knobs[0]!;
  const { unit, hint, example } = typedLoudness;
  return (
    <View style={{ alignItems: 'flex-start', gap: space.xxs }}>
      <TypedReadout shown={knob.shown(value)} initial={typedLoudness.initial(value)} unit={unit} hint={hint} example={example} label={`${of}, ${knob.label}`} onCommit={(n) => onChange(clampTyped(typedLoudness.toValue(n), knob.min, knob.max))} textStyle={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }} />
      <Text accessible={false} numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.medium }}>{knob.label}</Text>
    </View>
  );
}

/** For a song with no tempo, whose grid is at one of its own. */
export function NoTempo({ entry: e }: { entry: NoteEntry }) {
  if (!e.noTempo) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Body soft style={{ fontSize: size.small }}>This song has no tempo yet, so notes are entered at {DEFAULT_ENTRY_BPM} BPM. Set the song's tempo to enter them at it.</Body>
      <SetTempo song={e.song} change={e.change} />
    </View>
  );
}
