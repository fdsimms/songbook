import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { cleanedSource } from '../../core/clean';
import { COLUMN } from '../../core/layout';
import {
  DRIFT_LABELS,
  VIBRATO_LABELS,
  dragNote,
  editOf,
  findNotes,
  noteAbout,
  noteLoop,
  noteLoopSide,
  noteTarget,
  notesTakes,
  placeNotes,
  songTimeOf,
  splitBefore,
  splitPoint,
  stepNote,
  takeTimeAt,
  withNoteEdit,
  withSplit,
  withTakeNotes,
  withoutNoteEdit,
  withoutSplit,
  VIBRATO_AS_SUNG,
  type SungNote,
} from '../../core/notes';
import { editSong, editTrack } from '../../core/song';
import { TUNE_ANALYSIS_RATE, TUNE_HOP, noteCorrections, noteName, scaleNotes, snapOf, tuneOf } from '../../core/tune';
import type { Section, Song, Take, TakeNotes, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { tuneUnavailable } from '../../state/tune';
import { useNotePitch } from '../../state/useNotePitch';
import { useTuneStatus } from '../../state/useTune';
import type { Change } from '../../state/useSong';
import { Body, Button, Chips, NudgeRow } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { radius, size, space, tabular, useColors, useContentMax, weight } from '../theme';
import { DraggableNote } from './DraggableNote';
import { StepLevel } from './EffectParts';
import { NOTE_LOOP_ID, NoteLoopControls, useNoteLoop } from './NoteLoop';
import type { PluginPlayback } from './Plugins';
import { useSongUndo } from './SongUndo';

/**
 * The Notes editor: a track's pitch correction one note at a time (src/core/notes.ts decides what an
 * edit does). Each take the track plays is drawn as notes on rows of pitches, the key's notes plain
 * and the others shaded, with the line each note will be heard at through it, worked out by the same
 * `noteCorrections` that tunes it. A note picked can be moved up or down the key, have its drift taken
 * out and its vibrato scaled, start earlier or later, be made longer or shorter, be split in two or
 * joined back, or go back to plain pitch correction. Notes are drawn where they're heard once moved
 * (`placeNotes`), but picked and edited by where they were sung, which a move doesn't change.
 * Every change is an undo step (Undo in its header is the song screen's, SongUndo.tsx), and the track is tuned again in the background (useTune.ts).
 * A note can also be dragged: up or down for the note, to the next one in the key, and across for when it starts.
 * The picked note can be heard on a loop or as a plain tone (NoteLoop.tsx); a line across the notes shows
 * where the song is while it plays.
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
/** Semitones between two frames past which a note's line breaks instead of joining them. */
const LINE_JUMP = 4;
/** How far before a note Play starts, so it's heard coming in. */
const PLAY_LEAD = 1;

/** Where the editor opens: a take, and a moment in its tuned copy whose note is picked. */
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
  // The note picked, by a moment inside it as sung, so it stays picked when the notes are found again
  // after a split or a move; or, opened from the notes row, by a moment of the tuned copy (`heard`).
  const [pick, setPick] = useState<{ at: number; heard: boolean } | null>(start ? { at: start.at, heard: true } : null);
  const setPickedAt = (at: number | null) => setPick(at === null ? null : { at, heard: false });
  useEffect(() => {
    if (!open) return;
    setTakeId(start?.takeId ?? null);
    setPick(start ? { at: start.at, heard: true } : null);
  }, [open, start?.takeId, start?.at]);
  const take = takes.find((t) => t.id === takeId) ?? takes[0] ?? null;

  const path = open && take && storage ? notesFile(song, track, take, storage) : null;
  const pitchState = useNotePitch(path, take?.duration ?? 0, storage);
  const pitch = pitchState?.kind === 'ready' ? pitchState.pitch : null;

  const tune = tuneOf(track, song.key);
  const takeNotes = take ? tune.notes?.[take.id] : undefined;
  const snap = useMemo(() => snapOf(tune), [tune.tonic, tune.scale]);
  const name = useCallback((m: number) => noteName(m, tune.tonic, tune.scale), [tune.tonic, tune.scale]);
  const notes = useMemo(() => (pitch ? findNotes(pitch, FRAME, takeNotes?.splits) : []), [pitch, takeNotes]);
  const shift = useMemo(() => (pitch ? noteCorrections(pitch, tune, takeNotes, FRAME) : null), [pitch, tune, takeNotes]);
  const placed = useMemo(() => placeNotes(notes, takeNotes, take?.duration ?? 0).placed, [notes, takeNotes, take?.duration]);
  const pickedIndex = pick === null ? -1 : (pick.heard ? placed : notes).findIndex((n) => pick.at >= n.start && pick.at < n.end);
  const picked = pickedIndex >= 0 ? notes[pickedIndex] : null;
  const status = useTuneStatus(track.id);
  const undo = useSongUndo();
  const targets = useMemo(() => notes.map((n) => noteTarget(n.centre, editOf(n, takeNotes), snap)), [notes, takeNotes, snap]);
  const edited = useMemo(() => notes.map((n) => editOf(n, takeNotes) !== null), [notes, takeNotes]);
  const moves = useMemo(() => notes.map((n) => editOf(n, takeNotes)?.move ?? 0), [notes, takeNotes]);

  // Where the picked note is heard in the song, and the stretch its loop goes round.
  const heardAt = picked && take ? songTimeOf(track, take.id, placed[pickedIndex].start, placed[pickedIndex].end) : null;
  const side = noteLoopSide(song);
  const [alone, setAlone] = useState(true);
  const wanted: Section | null =
    picked && heardAt !== null ? { id: NOTE_LOOP_ID, name: `a note on ${track.name}`, ...noteLoop(heardAt, heardAt + placed[pickedIndex].end - placed[pickedIndex].start, side) } : null;
  const loop = useNoteLoop({ open, playback, wanted, alone: alone ? track.id : null, tuning: !!status?.making });
  // The loop's stretch and the playhead, in the take's time, for the notes drawn over it.
  const toTake = heardAt !== null && picked ? placed[pickedIndex].start - heardAt : null;
  const band = loop.looping && wanted && toTake !== null ? { start: wanted.start + toTake, end: wanted.end + toTake } : null;
  const where = playback.at !== null ? takeTimeAt(track, playback.at) : null;
  const playhead = where && take && where.takeId === take.id ? where.at : null;

  /** Changes this take's notes with `edit`, as an undo step, on the song as it is when it's applied. */
  const editNotes = (edit: (notes: TakeNotes | undefined) => TakeNotes) => {
    if (!take) return;
    loop.changed();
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
          <HeaderButton icon="arrow.uturn.backward" label="Undo" disabled={!undo} onPress={() => undo?.()} fallback="↶" />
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
              placed={placed}
              pitch={pitch}
              shift={shift}
              pitchClasses={scaleNotes(tune.tonic, tune.scale)}
              targets={targets}
              edited={edited}
              name={name}
              picked={picked}
              duration={take.duration}
              band={band}
              playhead={playhead}
              moves={moves}
              onPick={(n) => setPickedAt((n.start + n.end) / 2)}
              onMove={(n, to, move) =>
                editNotes((t) => {
                  const e = editOf(n, t);
                  return withNoteEdit(t, n, { ...(to !== noteTarget(n.centre, e, snap) ? { to } : {}), ...(move !== (e?.move ?? 0) ? { move } : {}) });
                })
              }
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
                heardAt={heardAt}
                trackName={track.name}
                playing={playing && !loop.looping}
                playback={playback}
                onEdit={editNotes}
                loop={
                  <NoteLoopControls
                    looping={loop.looping}
                    canLoop={wanted !== null}
                    onLoop={loop.start}
                    onStop={loop.stop}
                    target={targets[pickedIndex]}
                    name={name}
                    side={side}
                    onSide={(next) => change((s) => editSong(s, { noteLoop: next }, new Date()), { history: false })}
                    alone={alone}
                    onAlone={setAlone}
                    trackName={track.name}
                    change={loop.change}
                  />
                }
              />
            ) : (
              <Body soft>Tap a note to change it, or drag it to move it. A note you've changed has a solid outline.</Body>
            )}
          </>
        )}

        {status?.making && !loop.looping ? (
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

/** The take's notes on rows of pitches, scrolled across, with the line each is heard at, the stretch a loop goes round and where the song is. */
function NoteRoll({
  notes,
  placed,
  pitch,
  shift,
  pitchClasses,
  targets,
  edited,
  name,
  picked,
  duration,
  band,
  playhead,
  moves,
  onPick,
  onMove,
}: {
  notes: SungNote[];
  /** Where each note is heard (`placeNotes`). */
  placed: { start: number; end: number }[];
  pitch: Float32Array;
  shift: Float32Array;
  pitchClasses: number[];
  /** The note each is tuned to, and whether it's been changed by hand, one for each of `notes`. */
  targets: number[];
  edited: boolean[];
  name: (midi: number) => string;
  picked: SungNote | null;
  duration: number;
  /** The stretch a note's loop goes round, in the take's seconds; null when nothing loops. */
  band: { start: number; end: number } | null;
  /** Where the song is playing, in the take's seconds; null when it isn't playing this take. */
  playhead: number | null;
  /** How far each note is moved in time, one for each of `notes`. */
  moves: number[];
  onPick: (n: SungNote) => void;
  /** A note was dragged: the note it's now tuned to, and how far it's now moved in time. */
  onMove: (n: SungNote, to: number, move: number) => void;
}) {
  const c = useColors();
  const scroll = useRef<ScrollViewInstance>(null);
  const [viewW, setViewW] = useState(0);
  const pick = useRef(onPick);
  pick.current = onPick;
  // The sideways scroll is held still while a note is held, and the note dragged is drawn where it'll land.
  const [held, setHeld] = useState(false);
  const [drag, setDrag] = useState<{ index: number; to: number; move: number } | null>(null);
  const top = Math.max(...notes.map((n, i) => Math.max(targets[i], Math.ceil(n.centre)))) + ROOM;
  const bottom = Math.min(...notes.map((n, i) => Math.min(targets[i], Math.floor(n.centre)))) - ROOM;
  const count = top - bottom + 1;
  // Smaller rows for a take that covers a wide range, so it isn't taller than the screen.
  const rowH = count > 24 ? 16 : 22;
  const height = count * rowH;
  const width = Math.max(viewW, duration * PPS + space.lg);
  const inKey = (m: number) => pitchClasses.includes(((m % 12) + 12) % 12);
  const rows = Array.from({ length: count }, (_, i) => top - i);
  const dragged = (i: number, dx: number, dy: number) =>
    dragNote({ note: notes[i], target: targets[i], move: moves[i], dx, dy, pps: PPS, rowH, pitchClasses, range: [bottom, top], duration });

  // Brings the picked note into view when it's picked from outside the screen (the notes row).
  const scrolledTo = useRef<number | null>(null);
  const pickedStart = picked ? placed[notes.indexOf(picked)]?.start : undefined;
  useEffect(() => {
    if (pickedStart === undefined || viewW === 0 || scrolledTo.current === pickedStart) return;
    scrolledTo.current = pickedStart;
    scroll.current?.scrollTo({ x: Math.max(0, pickedStart * PPS - viewW / 3), animated: false });
  }, [pickedStart, viewW]);

  // The notes and their lines, drawn again only when they change, not as the playhead moves over them.
  const drawn = useMemo(() => {
    const yOf = (midi: number) => (top - midi) * rowH + rowH / 2;
    return (
      <>
        {notes.map((n, i) => {
          const isPicked = picked?.start === n.start;
          const x = placed[i].start * PPS;
          const w = Math.max(4, (placed[i].end - placed[i].start) * PPS - 2);
          // Where a note being dragged is drawn: shifted to the note and time it would be dropped on.
          const isDragged = drag?.index === i;
          const shownTo = isDragged ? drag.to : targets[i];
          const shiftX = isDragged ? (drag.move - moves[i]) * PPS : 0;
          return (
            <DraggableNote
              key={n.start}
              label={`${name(targets[i])}, at ${placed[i].start.toFixed(1)} seconds`}
              picked={isPicked}
              onHold={(h) => {
                setHeld(h);
                if (h) pick.current(n);
              }}
              onTap={() => pick.current(n)}
              onDrag={(dx, dy) => {
                const to = dragged(i, dx, dy);
                setDrag((d) => (d && d.index === i && d.to === to.to && d.move === to.move ? d : { index: i, ...to }));
              }}
              onDrop={(dx, dy) => {
                const to = dragged(i, dx, dy);
                setDrag(null);
                if (to.to !== targets[i] || to.move !== moves[i]) onMove(n, to.to, to.move);
              }}
              style={{
                position: 'absolute',
                left: x + shiftX,
                top: yOf(shownTo) - rowH / 2 + 3,
                width: w,
                height: rowH - 6,
                borderRadius: radius.sm - 2,
                borderWidth: 1.5,
                borderColor: c.accent,
                borderStyle: edited[i] || isDragged ? 'solid' : 'dashed',
                backgroundColor: isPicked ? c.accent : c.accentSoft,
              }}
            />
          );
        })}
        {notes.map((n, i) => (
          <HeardLine
            key={n.start}
            note={n}
            at={placed[i]}
            pitch={pitch}
            shift={shift}
            yOf={yOf}
            height={height}
            color={picked?.start === n.start ? c.onAccent : c.ink}
            halo={picked?.start === n.start ? c.accent : undefined}
            by={drag?.index === i ? { x: (drag.move - moves[i]) * PPS, y: (targets[i] - drag.to) * rowH } : null}
          />
        ))}
      </>
    );
  }, [notes, placed, pitch, shift, targets, edited, moves, drag, picked, top, bottom, rowH, height, c, name, pitchClasses, duration]);

  return (
    <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, overflow: 'hidden' }}>
      <View style={{ width: KEYS_W, backgroundColor: c.surface, borderRightWidth: 1, borderRightColor: c.border }}>
        {rows.map((m) => (
          <View key={m} style={{ height: rowH, justifyContent: 'center', alignItems: 'flex-end', paddingRight: space.xs + 2 }}>
            {inKey(m) ? <Text style={{ color: m % 12 === pitchClasses[0] ? c.ink : c.inkFaint, fontSize: size.tiny, fontWeight: m % 12 === pitchClasses[0] ? weight.semibold : weight.regular }}>{name(m)}</Text> : null}
          </View>
        ))}
      </View>
      <ScrollView ref={scroll} horizontal scrollEnabled={!held} onLayout={(e) => setViewW(e.nativeEvent.layout.width)} style={{ flex: 1 }}>
        <View style={{ width, height }}>
          {rows.map((m, i) => (
            <View key={m} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: i * rowH, height: rowH, backgroundColor: inKey(m) ? c.bg : c.surface }} />
          ))}
          {band ? (
            <View
              pointerEvents="none"
              style={{ position: 'absolute', top: 0, bottom: 0, left: band.start * PPS, width: Math.max(4, (band.end - band.start) * PPS), backgroundColor: c.accentSoft, opacity: 0.6, borderLeftWidth: 2, borderRightWidth: 2, borderColor: c.accent }}
            />
          ) : null}
          {drawn}
          {playhead !== null ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: playhead * PPS - 1, width: 2, backgroundColor: c.ink }} /> : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** The pitch a note will be heard at, frame by frame, drawn over its block where it's heard (`at`), stretched to fit it; `by` moves it along with a note being dragged. */
function HeardLine({ note, at, pitch, shift, yOf, height, color, halo, by }: { note: SungNote; at: { start: number; end: number }; pitch: Float32Array; shift: Float32Array; yOf: (midi: number) => number; height: number; color: string; halo?: string; by: { x: number; y: number } | null }) {
  const x0 = at.start * PPS + (by?.x ?? 0);
  const w = Math.max(2, (at.end - at.start) * PPS);
  const scale = note.end > note.start ? (at.end - at.start) / (note.end - note.start) : 1;
  let d = '';
  let last = NaN;
  for (let j = note.from; j < note.to; j++) {
    const heard = pitch[j] + shift[j];
    // A frame with no pitch, or one a long way from the last (its pitch followed an octave out), starts
    // a new piece, so neither draws a line straight across the rows.
    if (Number.isNaN(heard)) {
      last = NaN;
      continue;
    }
    const x = (j - note.from + 0.5) * FRAME * scale * PPS;
    d += `${Number.isNaN(last) || Math.abs(heard - last) > LINE_JUMP ? 'M' : 'L'}${x.toFixed(1)} ${yOf(heard).toFixed(1)}`;
    last = heard;
  }
  return (
    <Svg pointerEvents="none" width={w} height={height} style={{ position: 'absolute', left: x0, top: by?.y ?? 0 }}>
      {/* The picked note's line is drawn dark to read on its solid block, so where the pitch wanders off the
          block it needs the block's color around it to read on the rows. */}
      {halo ? <Path d={d} stroke={halo} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
      <Path d={d} stroke={color} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** How far Starts and Length move a note in one tap. */
const TIME_STEPS = [-0.05, -0.01, 0.01, 0.05];

/** A note's move or length change as shown: "As sung", "0.04 s later". */
function timing(by: number, more: string, less: string): string {
  return Math.abs(by) < 0.0005 ? 'As sung' : `${Math.abs(by).toFixed(2)} s ${by > 0 ? more : less}`;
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
  loop,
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
  /** Whether the song is playing (not round the note's own loop), so Play becomes Stop. */
  playing: boolean;
  playback: PluginPlayback;
  onEdit: (edit: (notes: TakeNotes | undefined) => TakeNotes) => void;
  /** Looping and hearing the note (NoteLoop.tsx). */
  loop: React.ReactNode;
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
      {loop}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Lower" icon="chevron.down" onPress={() => move(-1)} />
        <Button title="Higher" icon="chevron.up" onPress={() => move(1)} />
        {splitAt !== null ? <Button title="Split" icon="scissors" onPress={() => onEdit((n) => withSplit(n, splitAt))} /> : null}
        {joinAt !== null ? <Button title="Join to the note before" onPress={() => onEdit((n) => withoutSplit(n, joinAt))} /> : null}
        {edit ? <Button title="Reset" icon="arrow.uturn.backward" onPress={() => onEdit((n) => withoutNoteEdit(n, note))} /> : null}
      </View>
      <NudgeRow
        label="Starts"
        value={timing(edit?.move ?? 0, 'later', 'earlier')}
        buttons={TIME_STEPS.map((by) => ({
          title: `${by < 0 ? '−' : '+'}${Math.abs(by)} s`,
          label: `Start ${Math.abs(by)} seconds ${by < 0 ? 'earlier' : 'later'}`,
          onPress: () => onEdit((n) => withNoteEdit(n, note, { move: (editOf(note, n)?.move ?? 0) + by })),
        }))}
      />
      <NudgeRow
        label="Length"
        value={timing(edit?.lengthen ?? 0, 'longer', 'shorter')}
        buttons={TIME_STEPS.map((by) => ({
          title: `${by < 0 ? '−' : '+'}${Math.abs(by)} s`,
          label: `Make it ${Math.abs(by)} seconds ${by < 0 ? 'shorter' : 'longer'}`,
          onPress: () => onEdit((n) => withNoteEdit(n, note, { lengthen: (editOf(note, n)?.lengthen ?? 0) + by })),
        }))}
      />
      <StepLevel label="Drift" names={DRIFT_LABELS} value={edit?.drift ?? 0} low="As sung" high="Flat" resetTo={0} onPick={(drift) => onEdit((n) => withNoteEdit(n, note, { drift }))} />
      <StepLevel label="Vibrato" names={VIBRATO_LABELS} value={edit?.vibrato ?? 2} low="None" high="Twice as much" resetTo={VIBRATO_AS_SUNG} onPick={(vibrato) => onEdit((n) => withNoteEdit(n, note, { vibrato }))} />
      <Body soft>Drift is how the pitch wanders around the note. Flat holds it right on the note.</Body>
    </View>
  );
}
