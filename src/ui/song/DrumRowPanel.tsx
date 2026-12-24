import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { HIGHEST_NOTE, LEAST_ROW_DB, LOWEST_NOTE, MOST_ROW_DB, drumNoteName, noteOf, rowDb, soundLabel } from '../../core/drumRows';
import { editRow, moveRowOut, removeRow, rowsShown } from '../../core/drumTracks';
import { clampTyped } from '../../core/typedValue';
import type { DrumRow, DrumSound, Song, Track } from '../../core/types';
import { dbChangeLabel } from '../../core/volume';
import type { Storage } from '../../state/storage';
import type { DrumPlaying } from '../../state/useDrumPlaying';
import type { Change } from '../../state/useSong';
import { Body, Button, IconButton, Label, Slider } from '../kit';
import { TypedValue } from '../TypedValue';
import { rowHasEffects } from '../../core/drumEffects';
import { DrumRowEffects } from './DrumRowEffects';
import { DrumRowSound } from './DrumRowSound';
import { LaneToggle } from './LaneToggle';
import { NotePads } from './NotePads';
import { SheetModal } from '../SheetModal';
import { size, space, tabular, useColors, weight } from '../theme';

/**
 * One row's settings, under the Drums grid on a phone and beside it in the drawer, from tapping its name: mute and solo, the note it plays on another app's
 * drums (a step at a time, on pads or learned from a MIDI pad), how loud it is, and moving it to a track of its own
 * or out of the grid. What each does is src/core/drumRows.ts and src/core/drumTracks.ts.
 */
export function DrumRowPanel({
  song,
  storage,
  track,
  sound,
  change,
  playing,
  disabled,
  onClose,
  onTold,
}: {
  song: Song;
  storage: Storage | null;
  track: Track;
  sound: DrumSound;
  change: Change;
  playing: DrumPlaying;
  disabled: boolean;
  onClose: () => void;
  /** Says what moving the row did, once it's gone from here. */
  onTold: (line: string) => void;
}) {
  const c = useColors();
  const [dragged, setDragged] = useState<number | null>(null);
  const [pads, setPads] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  const drums = track.drums;
  if (!drums) return null;
  const name = soundLabel(drums, sound);
  const row = drums.rows?.[sound];
  const set = (patch: DrumRow) => change((s) => editRow(s, track.id, sound, patch, new Date()), { now: true });
  const note = noteOf(drums, sound);
  const setNote = (n: number) => {
    set({ note: n });
    playing.hearNote(n);
  };
  const app = drums.instrument?.on ? drums.instrument : null;
  const db = dragged ?? rowDb(drums, sound);
  const learning = playing.learning === sound;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{name}</Text>
        <RowToggles name={name} row={row} disabled={disabled} onSet={set} />
        <IconButton icon="xmark" label={`Close ${name}'s settings`} color={c.inkSoft} diameter={34} fallback="×" onPress={onClose} />
      </View>

      {app ? (
        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Label>Note</Label>
              <Text style={{ color: c.ink, fontSize: size.body, ...tabular }}>{note}</Text>
              {/* Kept when a note has no usual name, so the buttons stay where they are. */}
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{drumNoteName(note) ?? ' '}</Text>
            </View>
            <Button title="Lower" small disabled={disabled || note <= LOWEST_NOTE} accessibilityLabel={`Lower note for ${name}`} onPress={() => setNote(note - 1)} />
            <Button title="Higher" small disabled={disabled || note >= HIGHEST_NOTE} accessibilityLabel={`Higher note for ${name}`} onPress={() => setNote(note + 1)} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Button title="Choose on pads" small disabled={disabled} onPress={() => setPads(true)} />
            <Button
              title={learning ? 'Stop learning' : 'Learn from a MIDI pad'}
              small
              on={learning}
              disabled={disabled}
              onPress={() => {
                if (learning) return playing.learn(null);
                setTold(playing.midi.length === 0 ? 'No MIDI pad or keyboard is connected. Connect one, then try again.' : null);
                if (playing.midi.length > 0) playing.learn(sound);
              }}
            />
          </View>
          {learning ? <Body style={{ fontSize: size.small }}>{`Hit the pad for ${name}.`}</Body> : told && playing.midi.length === 0 ? <Body soft style={{ fontSize: size.small }}>{told}</Body> : null}
        </View>
      ) : null}

      {app && (row?.sample || rowHasEffects(row)) ? <Body soft style={{ fontSize: size.small }}>{`${app.name} plays this row, so ${row?.sample ? "your file isn't" : "its effects aren't"} heard. Pick Tinpan kit under Sound to hear ${row?.sample ? 'it' : 'them'}.`}</Body> : null}
      {app ? null : <DrumRowSound song={song} storage={storage} track={track} sound={sound} change={change} playing={playing} disabled={disabled} />}

      {app ? null : <DrumRowEffects key={sound} song={song} track={track} sound={sound} change={change} disabled={disabled} />}

      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label>Loudness</Label>
          <TypedValue label={`Loudness of ${name}`} unit="dB" shown={dbChangeLabel(db)} initial={String(Math.round(db * 10) / 10)} disabled={disabled} onCommit={(v) => set({ db: clampTyped(v, LEAST_ROW_DB, MOST_ROW_DB) })} />
        </View>
        <Slider
          label={`Loudness of ${name}`}
          value={db}
          min={LEAST_ROW_DB}
          max={MOST_ROW_DB}
          resetTo={0}
          disabled={disabled}
          onChange={(v) => setDragged(Math.round(v * 2) / 2)}
          onDone={(v) => {
            setDragged(null);
            set({ db: v });
          }}
        />
        {app ? <Body soft style={{ fontSize: size.small }}>{`${app.name} is told to play these hits harder or softer, up to as hard as a hit can be.`}</Body> : null}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          title="Move to its own track"
          small
          disabled={disabled || rowsShown(drums).length < 2}
          onPress={() => {
            const made = moveRowOut(song, track.id, sound, new Date());
            if (!made) return;
            change((s) => moveRowOut(s, track.id, sound, new Date())?.song ?? s, { now: true });
            onTold(`${name} moved to a new track, ${made.track.name}.`);
            onClose();
          }}
        />
        <Button
          title="Remove"
          small
          disabled={disabled}
          accessibilityLabel={`Remove ${name} and its hits`}
          onPress={() => {
            change((s) => removeRow(s, track.id, sound, new Date()), { now: true });
            onTold(`${name} and its hits were removed. Undo puts them back.`);
            onClose();
          }}
        />
      </View>

      {app ? (
        <SheetModal visible={pads} onClose={() => setPads(false)}>
          <NotePads
            name={name}
            appName={app.name}
            note={note}
            heard={playing.onApp}
            onHear={playing.hearNote}
            onUse={(n) => {
              set({ note: n });
              setPads(false);
            }}
            onClose={() => setPads(false)}
          />
        </SheetModal>
      ) : null}
    </View>
  );
}

/** A row's M and S, in its settings and beside its name where there's room. */
export function RowToggles({ name, row, disabled, onSet, small }: { name: string; row: DrumRow | undefined; disabled: boolean; onSet: (patch: DrumRow) => void; small?: boolean }) {
  const sized = small ? { width: 24, height: 22 } : {};
  return (
    <View pointerEvents={disabled ? 'none' : 'auto'} style={{ flexDirection: 'row', gap: small ? space.xxs : space.xs }}>
      <LaneToggle letter="M" label={row?.muted ? `Unmute ${name}` : `Mute ${name}`} on={!!row?.muted} kind="mute" onPress={() => onSet({ muted: !row?.muted })} {...sized} />
      <LaneToggle letter="S" label={row?.solo ? `Stop playing ${name} alone` : `Play only ${name}`} on={!!row?.solo} kind="solo" onPress={() => onSet({ solo: !row?.solo })} {...sized} />
    </View>
  );
}
