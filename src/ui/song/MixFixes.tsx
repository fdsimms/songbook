import React from 'react';
import { View } from 'react-native';
import { DEFAULT_EFFECTS, effectsOf } from '../../core/effects';
import { lineIsOn, panLabel } from '../../core/lines';
import { fixDone, type MixFix } from '../../core/mixCheck';
import { editSong, editTrack } from '../../core/song';
import type { Song, TrackEffects } from '../../core/types';
import { WIDTH_MOST, widthName } from '../../core/width';
import { DEFAULT_WHOLE_MIX, wholeMixOf, type WholeMix } from '../../core/wholeMix';
import type { AppliedFixes } from '../../state/mixCheck';
import { Body, Button } from '../kit';
import { dim, radius, size, space, useColors } from '../theme';
import { Level, strengthReadout, Toggle } from './EffectParts';

/**
 * What a flagged check's fix becomes once it's made (src/core/mixCheck.ts `applyFix`), in the Check the mix
 * panel's own row: a cut says so, and the rest show the controls they set, so nothing takes the person out of
 * the check. Open EQ, Open Track and Open Whole mix are there for anything else.
 */

/** Where Open goes from a fix's row: a track's panel or the whole mix. */
export type OpenFromCheck = { kind: 'track'; id: string } | { kind: 'wholeMix' };

type Edit = (fn: (s: Song) => Song) => void;

/** A row's fix and what to do with it: its button until it's made, then what it did. */
export function FixSlot({
  fix,
  id,
  song,
  applied,
  disabled,
  primary,
  onApply,
  onUndo,
  edit,
  onOpen,
}: {
  fix: MixFix;
  id: string;
  song: Song;
  applied: AppliedFixes;
  /** The fix isn't offered, and a made one's controls are dimmed: the song is recording, or the mix has changed since the check. */
  disabled: boolean;
  primary?: boolean;
  onApply: (fix: MixFix, id: string) => void;
  onUndo: (id: string) => void;
  edit: Edit;
  onOpen: (target: OpenFromCheck) => void;
}) {
  const made = id in applied;
  // A fix is only offered when it matches the mix as it is (not after the mix changed, or while recording).
  if (!made && disabled) return null;
  if (!made) return <Button title={fix.label} kind={primary ? 'primary' : 'secondary'} small disabled={disabled} onPress={() => (fix.kind === 'track' ? onOpen({ kind: 'track', id: fix.trackId }) : onApply(fix, id))} />;
  const done = fixDone(fix, song);
  const open = openFrom(fix, song);
  return (
    <View style={{ gap: space.sm, alignSelf: 'stretch' }}>
      {done ? <Body style={{ fontSize: size.small }}>{done}</Body> : null}
      <FixControls fix={fix} song={song} edit={edit} disabled={disabled} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {applied[id] ? <Button title="Undo" small disabled={disabled} onPress={() => onUndo(id)} /> : null}
        {open ? <Button title={open.title} small onPress={() => onOpen(open.target)} /> : null}
      </View>
    </View>
  );
}

/** Where a made fix's Open button goes, or nothing for one with nowhere more to go. */
function openFrom(fix: MixFix, song: Song): { title: string; target: OpenFromCheck } | null {
  switch (fix.kind) {
    case 'cut':
      return { title: 'Open EQ', target: { kind: 'track', id: fix.trackId } };
    case 'width':
    case 'pan':
    case 'track': {
      const name = song.tracks.find((t) => t.id === fix.trackId)?.name;
      return name ? { title: `Open ${name}`, target: { kind: 'track', id: fix.trackId } } : null;
    }
    case 'glue':
    case 'mixWidth':
      return { title: 'Open Whole mix', target: { kind: 'wholeMix' } };
    case 'cuts':
      return null;
  }
}

/** The controls a made fix sets, the same ones its effect has in the track's panel or Whole mix. */
function FixControls({ fix, song, edit, disabled }: { fix: MixFix; song: Song; edit: Edit; disabled: boolean }) {
  const c = useColors();
  const box = (children: React.ReactNode) => (
    <View pointerEvents={disabled ? 'none' : 'auto'} style={{ gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: c.fill, opacity: disabled ? dim.disabled : 1 }}>
      {children}
    </View>
  );
  if (fix.kind === 'width') {
    const track = song.tracks.find((t) => t.id === fix.trackId);
    if (!track) return null;
    const set = (changes: Partial<TrackEffects['width']>) =>
      edit((s) => {
        const t = s.tracks.find((x) => x.id === fix.trackId);
        if (!t) return s;
        const e = effectsOf(t);
        return editTrack(s, t.id, { effects: { ...e, width: { ...e.width, ...changes } } }, new Date());
      });
    return box(<WidthControls width={effectsOf(track).width} resetTo={DEFAULT_EFFECTS.width.amount} onChange={set} />);
  }
  if (fix.kind === 'mixWidth') {
    const set = (changes: Partial<WholeMix['width']>) =>
      edit((s) => {
        const m = wholeMixOf(s);
        return editSong(s, { wholeMix: { ...m, width: { ...m.width, ...changes } } }, new Date());
      });
    return box(<WidthControls width={wholeMixOf(song).width} resetTo={DEFAULT_WHOLE_MIX.width.amount} onChange={set} />);
  }
  if (fix.kind === 'glue') {
    const glue = wholeMixOf(song).glue;
    const set = (changes: Partial<WholeMix['glue']>) =>
      edit((s) => {
        const m = wholeMixOf(s);
        return editSong(s, { wholeMix: { ...m, glue: { ...m.glue, ...changes } } }, new Date());
      });
    return box(
      <>
        <Toggle title="Glue" help="glue" on={glue.on} onToggle={(on) => set({ on })} strong />
        {glue.on ? <Level label="Amount" value={glue.amount} shown={strengthReadout} resetTo={DEFAULT_WHOLE_MIX.glue.amount} onDone={(amount) => set({ amount })} /> : null}
      </>,
    );
  }
  if (fix.kind === 'pan') {
    const track = song.tracks.find((t) => t.id === fix.trackId);
    if (!track) return null;
    const follows = lineIsOn(track, 'pan');
    return box(
      <Level
        label={`${track.name} pan`}
        value={track.pan}
        min={-1}
        max={1}
        shown={follows ? () => 'Follows the line' : panLabel}
        disabled={follows}
        resetTo={0}
        onDone={(pan) => edit((s) => editTrack(s, fix.trackId, { pan }, new Date()))}
      />,
    );
  }
  return null;
}

/** Stereo width as its effect shows it: the switch, then the slider while it's on. */
function WidthControls({ width, resetTo, onChange }: { width: { on: boolean; amount: number }; resetTo: number; onChange: (changes: { on?: boolean; amount?: number }) => void }) {
  return (
    <>
      <Toggle title="Stereo width" help="width" on={width.on} onToggle={(on) => onChange({ on })} strong />
      {width.on ? <Level label="Width" value={width.amount} max={WIDTH_MOST} shown={widthName} resetTo={resetTo} onDone={(amount) => onChange({ amount: Math.abs(amount - 1) < 0.03 ? 1 : amount })} /> : null}
    </>
  );
}
