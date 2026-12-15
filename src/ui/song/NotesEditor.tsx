import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { cleanedSource } from '../../core/clean';
import { COLUMN } from '../../core/layout';
import {
  DRIFT_LABELS,
  VIBRATO_LABELS,
  editOf,
  findNotes,
  noteAbout,
  noteTarget,
  notesTakes,
  songTimeOf,
  splitBefore,
  splitPoint,
  stepNote,
  withNoteEdit,
  withSplit,
  withTakeNotes,
  withoutNoteEdit,
  withoutSplit,
  type SungNote,
} from '../../core/notes';
import { editTrack } from '../../core/song';
import { TUNE_ANALYSIS_RATE, TUNE_HOP, noteCorrections, noteName, scaleNotes, snapOf, tuneOf } from '../../core/tune';
import type { Song, Take, TakeNotes, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { tuneUnavailable } from '../../state/tune';
import { useNotePitch } from '../../state/useNotePitch';
import { useTuneStatus } from '../../state/useTune';
import type { Change } from '../../state/useSong';
import { Body, Button, Chips } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { radius, size, space, tabular, useColors, useContentMax, weight } from '../theme';
import { StepLevel } from './EffectParts';
import type { PluginPlayback } from './Plugins';

/**
 * The Notes editor: a track's pitch correction one note at a time (src/core/notes.ts decides what an
 * edit does). Each take the track plays is drawn as notes on rows of pitches, the key's notes plain
 * and the others shaded, with the line each note will be heard at through it, worked out by the same
 * `noteCorrections` that tunes it. A note picked can be moved up or down the key, have its drift taken
 * out and its vibrato scaled, be split in two or joined back, or go back to plain pitch correction.
 * Every change is an undo step, and the track is tuned again in the background (useTune.ts).
 *
 * Opened from Edit notes under a track's Pitch correction (PitchCorrection.tsx), or by tapping a note
 * in the notes row on the Layers tab (NotesLane.tsx), which opens it at that note.
 */

const FRAME = TUNE_HOP / TUNE_ANALYSIS_RATE;
/** Seconds of the take per point across. */
const PPS = 120;
/** The column of note names beside the rows. */
const KEYS_W = 44;
/** Notes above the highest and below the lowest, so a note can be moved past them and still be seen. */
const ROOM = 2;
/** How far before a note Play starts, so it's heard coming in. */
const PLAY_LEAD = 1;

/** Where the editor opens: a take, and a moment in it whose note is picked. */
export interface NotesStart {
  takeId: string;
  at: number;
}

/** The file a take's notes are read from: the one pitch correction tunes, so its frames line up with the edits. */
export function notesFile(song: Pick<Song, 'id'>, track: Track, take: Take, storage: Storage): string {
  return storage.library.path(song.id, cleanedSource(track, take) ?? take.file);
}

export function NotesEditor({
  open,
  onClose,
  song,
  track,
  storage,
  change,
  playback,
  playing,
  start,
}: {
  open: boolean;
  onClose: () => void;
  song: Song;
  track: Track;
  storage: Storage | null;
  change: Change;
  playback: PluginPlayback;
  /** Whether the song is playing, so Play becomes Stop. */
  playing: boolean;
  start?: NotesStart | null;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const takes = notesTakes(song, track);
  const [takeId, setTakeId] = useState<string | null>(start?.takeId ?? null);
  // The note picked, by a moment inside it, so it stays picked when the notes are found again after a split.
  const [pickedAt, setPickedAt] = useState<number | null>(start?.at ?? null);
  useEffect(() => {
    if (!open) return;
    setTakeId(start?.takeId ?? null);
    setPickedAt(start?.at ?? null);
  }, [open, start?.takeId, start?.at]);
  const take = takes.find((t) => t.id === takeId) ?? takes[0] ?? null;

  const path = open && take && storage ? notesFile(song, track, take, storage) : null;
  const pitchState = useNotePitch(path, take?.duration ?? 0, storage);
  const pitch = pitchState?.kind === 'ready' ? pitchState.pitch : null;

  const tune = tuneOf(track, song.key);
  const takeNotes = take ? tune.notes?.[take.id] : undefined;
  const snap = useMemo(() => snapOf(tune), [tune.tonic, tune.scale]);
  const name = (m: number) => noteName(m, tune.tonic, tune.scale);
  const notes = useMemo(() => (pitch ? findNotes(pitch, FRAME, takeNotes?.splits) : []), [pitch, takeNotes]);
  const shift = useMemo(() => (pitch ? noteCorrections(pitch, tune, takeNotes, FRAME) : null), [pitch, tune, takeNotes]);
  const picked = pickedAt === null ? null : (notes.find((n) => pickedAt >= n.start && pickedAt < n.end) ?? null);
  const status = useTuneStatus(track.id);

  /** Changes this take's notes with `edit`, as an undo step, on the song as it is when it's applied. */
  const editNotes = (edit: (notes: TakeNotes | undefined) => TakeNotes) => {
    if (!take) return;
    change((s) => {
      const t = s.tracks.find((x) => x.id === track.id);
      if (!t) return s;
      const now = tuneOf(t, s.key);
      return editTrack(s, t.id, { tune: withTakeNotes(now, take.id, edit(now.notes?.[take.id])) }, new Date());
    });
  };

  return (
    <Modal visible={open} presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1, gap: space.xs }}>
            <BigTitle>Notes</BigTitle>
            <Body soft>{track.name}</Body>
          </View>
          <HeaderButton icon="xmark" label="Done" onPress={onClose} fallback="×" />
        </View>

        {tuneUnavailable() ? <Body soft>{tuneUnavailable()!}</Body> : null}
        {takes.length > 1 && take ? (
          <Chips
            options={takes.map((t) => ({ value: t.id, title: t.name }))}
            value={take.id}
            onPick={(id) => {
              setTakeId(id);
              setPickedAt(null);
            }}
            label={(n) => `Notes of ${n}`}
          />
        ) : null}

        {!take ? (
          <Body soft>{`Nothing on ${track.name} to tune yet. Record on it, or add a take from the Takes tab.`}</Body>
        ) : pitchState?.kind === 'failed' ? (
          <Body soft>{`Couldn't find the notes in ${take.name}. ${pitchState.reason}`}</Body>
        ) : !pitch || !shift ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <ActivityIndicator size="small" color={c.inkSoft} />
            <Body soft>{`Finding the notes in ${take.name}`}</Body>
          </View>
        ) : notes.length === 0 ? (
          <Body soft>{`No sung notes found in ${take.name}.`}</Body>
        ) : (
          <>
            <NoteRoll
              notes={notes}
              pitch={pitch}
              shift={shift}
              pitchClasses={scaleNotes(tune.tonic, tune.scale)}
              targetOf={(n) => noteTarget(n.centre, editOf(n, takeNotes), snap)}
              edited={(n) => editOf(n, takeNotes) !== null}
              name={name}
              picked={picked}
              duration={take.duration}
              onPick={(n) => setPickedAt((n.start + n.end) / 2)}
            />
            {picked ? (
              <NotePanel
                key={`${take.id}:${picked.start}`}
                note={picked}
                pitch={pitch}
                takeNotes={takeNotes}
                pitchClasses={scaleNotes(tune.tonic, tune.scale)}
                snap={snap}
                name={name}
                heardAt={songTimeOf(track, take.id, picked.start, picked.end)}
                trackName={track.name}
                playing={playing}
                playback={playback}
                onEdit={editNotes}
              />
            ) : (
              <Body soft>Tap a note to change it. A note you've changed has a solid outline.</Body>
            )}
          </>
        )}

        {status?.making ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <ActivityIndicator size="small" color={c.inkSoft} />
            <Body soft>{`Tuning ${track.name}`}</Body>
          </View>
        ) : status && !status.making ? (
          <Body soft>{`Couldn't tune ${track.name}. ${status.failed}`}</Body>
        ) : null}
      </ScrollView>
    </Modal>
  );
}

/** The take's notes on rows of pitches, scrolled across, with the line each is heard at. */
function NoteRoll({
  notes,
  pitch,
  shift,
  pitchClasses,
  targetOf,
  edited,
  name,
  picked,
  duration,
  onPick,
}: {
  notes: SungNote[];
  pitch: Float32Array;
  shift: Float32Array;
  pitchClasses: number[];
  targetOf: (n: SungNote) => number;
  edited: (n: SungNote) => boolean;
  name: (midi: number) => string;
  picked: SungNote | null;
  duration: number;
  onPick: (n: SungNote) => void;
}) {
  const c = useColors();
  const scroll = useRef<ScrollViewInstance>(null);
  const [viewW, setViewW] = useState(0);
  const targets = notes.map(targetOf);
  const top = Math.max(...notes.map((n, i) => Math.max(targets[i], Math.ceil(n.centre)))) + ROOM;
  const bottom = Math.min(...notes.map((n, i) => Math.min(targets[i], Math.floor(n.centre)))) - ROOM;
  const count = top - bottom + 1;
  // Smaller rows for a take that covers a wide range, so it isn't taller than the screen.
  const rowH = count > 24 ? 16 : 22;
  const height = count * rowH;
  const width = Math.max(viewW, duration * PPS + space.lg);
  const yOf = (midi: number) => (top - midi) * rowH + rowH / 2;
  const inKey = (m: number) => pitchClasses.includes(((m % 12) + 12) % 12);
  const rows = Array.from({ length: count }, (_, i) => top - i);

  // Brings the picked note into view when it's picked from outside the screen (the notes row).
  const scrolledTo = useRef<number | null>(null);
  useEffect(() => {
    if (!picked || viewW === 0 || scrolledTo.current === picked.start) return;
    scrolledTo.current = picked.start;
    scroll.current?.scrollTo({ x: Math.max(0, picked.start * PPS - viewW / 3), animated: false });
  }, [picked, viewW]);

  return (
    <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, overflow: 'hidden' }}>
      <View style={{ width: KEYS_W, backgroundColor: c.surface, borderRightWidth: 1, borderRightColor: c.border }}>
        {rows.map((m) => (
          <View key={m} style={{ height: rowH, justifyContent: 'center', alignItems: 'flex-end', paddingRight: space.xs + 2 }}>
            {inKey(m) ? <Text style={{ color: m % 12 === pitchClasses[0] ? c.ink : c.inkFaint, fontSize: size.tiny, fontWeight: m % 12 === pitchClasses[0] ? weight.semibold : weight.regular }}>{name(m)}</Text> : null}
          </View>
        ))}
      </View>
      <ScrollView ref={scroll} horizontal onLayout={(e) => setViewW(e.nativeEvent.layout.width)} style={{ flex: 1 }}>
        <View style={{ width, height }}>
          {rows.map((m, i) => (
            <View key={m} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: i * rowH, height: rowH, backgroundColor: inKey(m) ? c.bg : c.surface }} />
          ))}
          {notes.map((n, i) => {
            const isPicked = picked?.start === n.start;
            const x = n.start * PPS;
            const w = Math.max(4, (n.end - n.start) * PPS - 2);
            return (
              <Pressable
                key={n.start}
                accessibilityRole="button"
                accessibilityLabel={`${name(targets[i])}, at ${n.start.toFixed(1)} seconds`}
                accessibilityState={{ selected: isPicked }}
                onPress={() => onPick(n)}
                // Taller than it's drawn, so a short note is still easy to tap.
                hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                style={{
                  position: 'absolute',
                  left: x,
                  top: yOf(targets[i]) - rowH / 2 + 3,
                  width: w,
                  height: rowH - 6,
                  borderRadius: radius.sm - 2,
                  borderWidth: 1.5,
                  borderColor: c.accent,
                  borderStyle: edited(n) ? 'solid' : 'dashed',
                  backgroundColor: isPicked ? c.accent : c.accentSoft,
                }}
              />
            );
          })}
          {notes.map((n, i) => (
            <HeardLine key={n.start} note={n} pitch={pitch} shift={shift} yOf={yOf} height={height} color={picked?.start === n.start ? c.onAccent : c.ink} />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** The pitch a note will be heard at, frame by frame, drawn over its block. */
function HeardLine({ note, pitch, shift, yOf, height, color }: { note: SungNote; pitch: Float32Array; shift: Float32Array; yOf: (midi: number) => number; height: number; color: string }) {
  const x0 = note.start * PPS;
  const w = Math.max(2, (note.end - note.start) * PPS);
  let d = '';
  for (let j = note.from; j < note.to; j++) {
    if (Number.isNaN(pitch[j])) continue;
    const x = (j - note.from + 0.5) * FRAME * PPS;
    d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${yOf(pitch[j] + shift[j]).toFixed(1)}`;
  }
  return (
    <Svg pointerEvents="none" width={w} height={height} style={{ position: 'absolute', left: x0, top: 0 }}>
      <Path d={d} stroke={color} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** The picked note: what it is, and everything that can be done to it. */
function NotePanel({
  note,
  pitch,
  takeNotes,
  pitchClasses,
  snap,
  name,
  heardAt,
  trackName,
  playing,
  playback,
  onEdit,
}: {
  note: SungNote;
  pitch: Float32Array;
  takeNotes: TakeNotes | undefined;
  pitchClasses: number[];
  snap: (midi: number) => number;
  name: (midi: number) => string;
  /** Where the note is heard in the song, or null when no clip plays it. */
  heardAt: number | null;
  trackName: string;
  playing: boolean;
  playback: PluginPlayback;
  onEdit: (edit: (notes: TakeNotes | undefined) => TakeNotes) => void;
}) {
  const c = useColors();
  const edit = editOf(note, takeNotes);
  const target = noteTarget(note.centre, edit, snap);
  const splitAt = splitPoint(pitch, note, FRAME);
  const joinAt = splitBefore(takeNotes, note, FRAME);
  const move = (dir: 1 | -1) => onEdit((n) => withNoteEdit(n, note, { to: stepNote(target, dir, pitchClasses) }));
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold, ...tabular }}>{name(target)}</Text>
          <Body soft>{noteAbout(note.centre, edit, snap, name)}</Body>
        </View>
        <Button
          title={playing ? 'Stop' : 'Play'}
          icon={playing ? 'stop.fill' : 'play.fill'}
          disabled={!playing && heardAt === null}
          onPress={() => (playing ? playback.stop() : heardAt !== null && playback.play(Math.max(0, heardAt - PLAY_LEAD)))}
        />
      </View>
      {heardAt === null ? <Body soft>{`No clip on ${trackName} plays this note, so a change to it isn't heard.`}</Body> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Lower" icon="chevron.down" onPress={() => move(-1)} />
        <Button title="Higher" icon="chevron.up" onPress={() => move(1)} />
        {splitAt !== null ? <Button title="Split" icon="scissors" onPress={() => onEdit((n) => withSplit(n, splitAt))} /> : null}
        {joinAt !== null ? <Button title="Join to the note before" onPress={() => onEdit((n) => withoutSplit(n, joinAt))} /> : null}
        {edit ? <Button title="Reset" icon="arrow.uturn.backward" onPress={() => onEdit((n) => withoutNoteEdit(n, note))} /> : null}
      </View>
      <StepLevel label="Drift" names={DRIFT_LABELS} value={edit?.drift ?? 0} low="As sung" high="Flat" onPick={(drift) => onEdit((n) => withNoteEdit(n, note, { drift }))} />
      <StepLevel label="Vibrato" names={VIBRATO_LABELS} value={edit?.vibrato ?? 2} low="None" high="Twice as much" onPick={(vibrato) => onEdit((n) => withNoteEdit(n, note, { vibrato }))} />
      <Body soft>Drift is how the pitch wanders around the note. Flat holds it right on the note.</Body>
    </View>
  );
}
