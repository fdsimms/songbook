import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barsLabel, barsLoop } from '../../core/barLoop';
import { barIndexAt, barOneOf, barStart } from '../../core/grid';
import { isRoomy } from '../../core/layout';
import {
  addAtTap,
  DEFAULT_SNAP,
  entryBars,
  firstEntryBar,
  entryKey,
  DEFAULT_ENTRY_BPM,
  entrySong,
  gridRows,
  HIGHEST_BOTTOM,
  LOWEST_BOTTOM,
  lengthLabel,
  nextLength,
  noteAtTap,
  ROLL_SNAPS,
  shiftOctave,
  startBottom,
  stepTime,
  toggleCell,
  type RollGeometry,
} from '../../core/noteEntry';
import { DEFAULT_VELOCITY, deleteNotes, duplicateNotes, editNotes, notesOf, quantizeNotes, setNoteVoice, setVelocity, transposeNotes, voiceOf } from '../../core/noteTrack';
import { newId } from '../../core/id';
import { SYNTH_VOICES, SYNTH_VOICE_LABEL } from '../../core/synth';
import { songLength } from '../../core/timeline';
import { noteName } from '../../core/tune';
import { beatUnitOf } from '../../core/timeSignature';
import { editTrack } from '../../core/song';
import type { Note, Section, Song } from '../../core/types';
import { TAPPED_NOTE_MS } from '../../core/playKeys';
import { keyDown, keyUp, keysHeard } from '../../state/keysSound';
import { usePlayKeys } from '../../state/usePlayKeys';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { clampTyped } from '../../core/typedValue';
import { Body, Button, Card, Chips, Label, Segmented, Slider } from '../kit';
import { TypedValue } from '../TypedValue';
import { HeaderButton } from '../ScreenHeader';
import { size, space, useColors, useWideScale, weight } from '../theme';
import { LoopSoloBar } from './LoopSoloBar';
import { NotePianoRoll } from './NotePianoRoll';
import { HeldScrollView, ScrollHoldContext, useHoldFlag, type ScrollHolds } from './ScrollHold';
import { NoteStepGrid } from './NoteStepGrid';
import { PlayKeys } from './PlayKeys';
import type { PluginPlayback } from './Plugins';
import type { KeysPlayback } from '../../state/useRecordKeys';
import { useSongUndo } from './SongUndo';
import { SetTempo } from './SetTempo';
import { SongDetailsContext, SongDetailsSheet, type DetailsAt } from './SongDetails';
import type { Transport } from '../../state/useTransport';

/**
 * Entering a note track's notes by hand (src/core/noteEntry.ts): a step grid for a phone, where a tap turns
 * a sixteenth note on or off in the rows of the song's scale, and a piano roll for a roomy window, where a
 * note is a bar to add, move and stretch. Either opens by default for the window and the small switch at the
 * top changes it. Every edit is `editNotes` through the song's `change`, so it is an undo step and
 * src/state/useNoteSound.ts makes the track's sound again from the new notes. A tapped note is heard at once
 * on the live synth the Play view plays (src/state/usePlayKeys.ts), on the track's voice and through its
 * effects, without waiting for that. A third view, Play, is a keyboard to play
 * the track's sound on live (PlayKeys.tsx), the song playing or not.
 */

/** Row height of the roll at the phone's size; a roomy window scales it. */
const ROLL_ROW_H = 16;
const MAX_GRID_WIDTH = 720;
/** The id of the loop this screen goes round, which is no section of the song's. */
const ENTRY_LOOP_ID = 'note-entry';
/** Bars the piano roll has on screen, and so the bars its loop goes round. */
const ROLL_BARS = 2;
/** How long the roll rests after being scrolled before the loop moves to the bars it shows. */
const LOOP_FOLLOW_MS = 400;

export function NoteEntry({
  open,
  onClose,
  song,
  trackId,
  change,
  position,
  running,
  playback,
  keysPlayback,
  storage,
  transport,
}: {
  open: boolean;
  onClose: () => void;
  song: Song;
  trackId: string;
  change: Change;
  /** The playhead, in seconds. */
  position: number;
  /** Whether the song is playing or recording, so Play becomes Stop. */
  running: boolean;
  playback: PluginPlayback;
  /** The song's playback for the Play view's keys to record along with. */
  keysPlayback: KeysPlayback | null;
  /** For the Play view's keys, which load the song to sound through the track's effects. */
  storage: Storage | null;
  /** For Song details, which this screen shows itself: a sheet on the song screen would open behind it. */
  transport: Transport;
}) {
  const track = song.tracks.find((t) => t.id === trackId && t.notes) ?? null;
  return (
    <Modal visible={open && !!track} presentationStyle="fullScreen" animationType="slide" onRequestClose={onClose}>
      {open && track ? <NoteEntryScreen onClose={onClose} song={song} trackId={trackId} change={change} position={position} running={running} playback={playback} keysPlayback={keysPlayback} storage={storage} transport={transport} /> : null}
    </Modal>
  );
}

function NoteEntryScreen({ onClose, song, trackId, change, position, running, playback, keysPlayback, storage, transport }: Omit<React.ComponentProps<typeof NoteEntry>, 'open'>) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const wide = useWideScale();
  const undo = useSongUndo();
  const track = song.tracks.find((t) => t.id === trackId)!;
  const notes = notesOf(track);
  const key = entryKey(song.key);
  // A song with no tempo still gets a grid, at a default one (notes are stored in seconds, so the song is untouched).
  const defaulted = !song.bpm;
  const [details, setDetails] = useState<{ open: boolean; at: DetailsAt | null }>({ open: false, at: null });
  // A note dragged in the roll or the grid holds the page still (ScrollHold.tsx): iOS gives the touch to the scroll view once the finger moves up or down.
  const pageHeld = useHoldFlag();
  const pageHolds = useMemo<ScrollHolds>(() => ({ down: pageHeld.set, across: () => undefined }), [pageHeld]);
  const gridSong = entrySong(song);
  const voice = voiceOf(track);
  const roomy = isRoomy(win.width, win.height);
  const [view, setView] = useState<'grid' | 'roll' | 'play'>(roomy ? 'roll' : 'grid');
  const [bottom, setBottom] = useState(() => startBottom(notes));
  const [lengthSteps, setLengthSteps] = useState(1);
  const [snap, setSnap] = useState<number>(DEFAULT_SNAP);
  const [mode, setMode] = useState<'draw' | 'select' | 'erase'>('draw');
  const [selected, setSelected] = useState<string | null>(null);
  const [bar, setBar] = useState(0);
  const scrolled = useRef(0);
  // The bar at the roll's left edge, which the roll's loop starts at.
  const [rollBar, setRollBar] = useState(0);
  const [loopOn, setLoopOn] = useState(false);
  const bars = entryBars(gridSong, notes, songLength(song));
  // A pickup before bar 1 has bars of its own (-1, shown as bar 0), as the timeline counts them.
  const first = firstEntryBar(gridSong);
  const shownBar = Math.max(first, Math.min(bar, Math.max(0, bars - 1)));
  const name = (pitch: number) => noteName(pitch, key.tonic, key.scale);
  const pick = notes.find((n) => n.id === selected) ?? null;

  // A note picked and then taken out (by undo, or on the other device) leaves nothing picked.
  useEffect(() => {
    if (selected && !pick) setSelected(null);
  }, [selected, pick]);

  const edit = (fn: (notes: Note[]) => Note[]) => change((s) => editNotes(s, trackId, fn, new Date()));
  // The synth stays open while the editor is, so a tapped note sounds as the finger lands.
  usePlayKeys(song, storage, trackId, voice);
  // Each note sounding now, with the timer that lets it go.
  const held = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  useEffect(
    () => () => {
      for (const [pitch, timer] of held.current) {
        clearTimeout(timer);
        keyUp(pitch);
      }
      held.current.clear();
    },
    [],
  );
  const hear = (pitch: number, velocity = 90) => {
    // Heard over the song too, but not into a recording, where the microphone would take it in from the speaker.
    if (transport.mode === 'recording' || !keysHeard()) return;
    // The same note again starts over, and is let go a full length after this tap rather than the last.
    const was = held.current.get(pitch);
    if (was) clearTimeout(was);
    keyDown(pitch, velocity);
    held.current.set(
      pitch,
      setTimeout(() => {
        held.current.delete(pitch);
        keyUp(pitch);
      }, TAPPED_NOTE_MS),
    );
  };

  const onCell = (pitch: number, step: number) => {
    const at = { bar: shownBar, step, pitch };
    const result = toggleCell(notes, gridSong, at, lengthSteps, new Date());
    edit((ns) => toggleCell(ns, gridSong, at, lengthSteps, new Date()).notes);
    if (result.added) hear(pitch, result.added.velocity);
  };
  const onTap = (x: number, y: number, g: RollGeometry) => {
    const id = newId(new Date());
    const placed = noteAtTap(gridSong, g, snap, x, y);
    edit((ns) => addAtTap(ns, gridSong, g, snap, x, y, new Date(), id).notes);
    setSelected(id);
    hear(placed.pitch);
  };
  // The bars Loop goes round: the bar shown in the step grid, the bars on screen in the piano roll (src/core/barLoop.ts).
  const loopWin = view === 'grid' ? barsLoop(gridSong, shownBar, 1) : view === 'roll' ? barsLoop(gridSong, Math.max(first, rollBar), ROLL_BARS) : null;
  const loopSection = (w: NonNullable<typeof loopWin>): Section => ({ id: ENTRY_LOOP_ID, name: barsLabel(w), start: w.start, end: w.end });
  // The latest of what the timer and the cleanup below read when they fire.
  const latestLoop = useRef({ playback, loopWin, loopOn, running });
  latestLoop.current = { playback, loopWin, loopOn, running };
  const goingRound = (w: NonNullable<typeof loopWin>) => {
    const now = playback.looping?.section;
    return !!now && now.id === ENTRY_LOOP_ID && Math.abs(now.start - w.start) < 1e-6 && Math.abs(now.end - w.end) < 1e-6;
  };
  // While it loops, the loop moves to the bar shown (the step grid) or to the bars the roll comes to rest on.
  useEffect(() => {
    if (!loopOn || !running || !loopWin) return;
    const timer = setTimeout(() => {
      const now = latestLoop.current;
      if (now.loopOn && now.running && now.loopWin && !goingRound(now.loopWin)) now.playback.loop(loopSection(now.loopWin), null);
    }, LOOP_FOLLOW_MS);
    return () => clearTimeout(timer);
    // goingRound and loopSection only read what is current when the timer fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loopWin?.start, loopWin?.end, loopOn, running]);
  // Leaving the screen lets go of a loop it started: nothing is left to stop it but the transport.
  useEffect(
    () => () => {
      const { playback: pb } = latestLoop.current;
      if (pb.looping?.section.id === ENTRY_LOOP_ID) pb.stop();
    },
    [],
  );
  const toggleLoop = () => {
    const on = !loopOn;
    setLoopOn(on);
    if (!running) return;
    // Switched while the song plays: it goes round from its first bar, or carries on from where it is.
    if (on && loopWin) playback.loop(loopSection(loopWin), null);
    else if (!on) playback.play(position);
  };
  const duplicatePick = () => {
    if (!pick) return;
    const copy = duplicateNotes(notes, [pick.id], pick.length, new Date());
    edit(() => copy.notes);
    setSelected(copy.added[0]?.id ?? pick.id);
  };
  const deletePick = () => {
    if (!pick) return;
    edit((ns) => deleteNotes(ns, [pick.id]));
    setSelected(null);
  };
  const play = () => {
    if (running) return playback.stop();
    if (loopOn && loopWin) return playback.loop(loopSection(loopWin), null);
    // Play from the playhead, to play along from where the song is.
    if (view === 'play') return playback.play();
    const from = view === 'grid' ? Math.max(0, stepTime(gridSong, shownBar, 0)) : Math.max(0, barStart(gridSong, barIndexAt(gridSong, scrolled.current)));
    playback.play(from);
  };

  // The bar along the bottom. The Play view's has the keyboard's Record button on it (PlayKeys.tsx `frame`).
  const transportBar = (record: React.ReactNode) => (
    <View style={{ paddingTop: space.md, paddingBottom: insets.bottom + space.md, paddingHorizontal: space.lg, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: 480 }}>
        <LoopSoloBar
          linesAbove
          above={record}
          solo={track.solo}
          onSolo={() => change((s) => editTrack(s, trackId, { solo: !track.solo }, new Date()))}
          soloLabel={track.solo ? `Stop playing ${track.name} alone` : `Play only ${track.name}`}
          soloLine={`Playing ${track.name} alone`}
          loop={loopOn && !!loopWin}
          onLoop={toggleLoop}
          loopLabel={loopOn ? 'Loop is on. Turn it off.' : loopWin ? `Loop ${barsLabel(loopWin)}` : 'Loop'}
          loopLine={loopWin ? `Looping ${barsLabel(loopWin)}` : ''}
          loopDisabled={!loopWin}
          playing={running}
          onPlay={play}
          playLabel={running ? 'Stop' : loopOn && loopWin ? `Play ${barsLabel(loopWin)} on a loop` : view === 'play' ? 'Play from the playhead' : view === 'grid' ? `Play from bar ${shownBar + 1}` : 'Play from the bar at the left'}
          playDisabled={false}
        />
      </View>
    </View>
  );

  const switcher = (
    <Segmented
      options={[
        { value: 'grid', label: 'Step grid' },
        { value: 'roll', label: 'Piano roll' },
        { value: 'play', label: 'Play' },
      ]}
      value={view}
      onChange={setView}
    />
  );

  return (
    <SongDetailsContext.Provider value={(at) => setDetails({ open: true, at: at ?? null })}>
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ backgroundColor: c.song, paddingTop: insets.top + space.sm, paddingBottom: space.md, paddingHorizontal: space.md, borderBottomLeftRadius: 26, borderBottomRightRadius: 26, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <HeaderButton icon="checkmark" label="Done" text="Done" onBand onPress={onClose} fallback="✓" />
        <View style={{ flex: 1, paddingHorizontal: space.xs }}>
          <Text numberOfLines={1} accessibilityRole="header" style={{ color: c.onSong, fontSize: size.heading, fontWeight: weight.bold }}>
            {track.name}
          </Text>
          <Text numberOfLines={1} style={{ color: c.onSong, fontSize: size.small, opacity: 0.85 }}>Notes track</Text>
        </View>
        <HeaderButton icon="arrow.uturn.backward" label="Undo" disabled={!undo} onBand onPress={() => undo?.()} fallback="↶" />
      </View>

      {view === 'play' ? (
        <PlayKeys
          song={song}
          storage={storage}
          track={track}
          change={change}
          hint
          playback={keysPlayback}
          frame={(keys, record) => (
            <>
              <View style={{ flex: 1, padding: space.lg, gap: space.md }}>
                {switcher}
                {keys}
              </View>
              {transportBar(record)}
            </>
          )}
        />
      ) : (
      <ScrollHoldContext.Provider value={pageHolds}>
      <HeldScrollView flag={pageHeld} style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl, width: '100%', maxWidth: view === 'grid' ? MAX_GRID_WIDTH : undefined, alignSelf: 'center' }}>
        {switcher}
        {defaulted ? (
          <>
            <Body soft>This song has no tempo yet, so notes are entered at {DEFAULT_ENTRY_BPM} BPM. Set the song's tempo to enter them at it.</Body>
            <SetTempo song={song} change={change} />
          </>
        ) : null}
          <>
            {view === 'grid' ? (
              <>
                {bars - first > 1 ? (
                  <Chips options={Array.from({ length: bars - first }, (_, i) => ({ value: first + i, title: `Bar ${first + i + 1}` }))} value={shownBar} onPick={setBar} label={(t) => `Show ${t}`} />
                ) : null}
                <NoteStepGrid song={gridSong} notes={notes} rows={gridRows(key, bottom, notes)} entryKey={key} bar={shownBar} position={position} onCell={onCell} onRow={(p) => hear(p)} />
              </>
            ) : (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
                  <View style={{ width: 230 }}>
                    <Segmented
                      options={[{ value: 'draw', label: 'Draw' }, { value: 'select', label: 'Select' }, { value: 'erase', label: 'Erase' }]}
                      value={mode}
                      onChange={(m) => {
                        setMode(m);
                        // Nothing is picked in Erase, so no bubble is left over a note.
                        if (m === 'erase') setSelected(null);
                      }}
                    />
                  </View>
                  <Button title="Move notes onto the grid" small disabled={snap === 0 || notes.length === 0} onPress={() => edit((ns) => quantizeNotes(ns, { bpm: gridSong.bpm ?? DEFAULT_ENTRY_BPM, unit: beatUnitOf(gridSong), grid: snap, swing: 0, strength: 1, origin: barOneOf(gridSong) }))} />
                </View>
                <Chips options={ROLL_SNAPS.map((s) => ({ value: s.grid, title: s.title }))} value={snap} onPick={setSnap} label={(t) => (t === 'Off' ? 'Snap off' : `Snap to ${t}`)} />
                <NotePianoRoll
                  song={gridSong}
                  notes={notes}
                  bottom={bottom}
                  rowH={Math.round(ROLL_ROW_H * wide)}
                  bars={bars}
                  snap={snap}
                  mode={mode}
                  selected={selected}
                  position={position}
                  running={running}
                  nameOf={name}
                  onSelect={(id) => {
                    setSelected(id);
                    const n = notes.find((x) => x.id === id);
                    if (n) hear(n.pitch, n.velocity);
                  }}
                  onTap={onTap}
                  onErase={(id) => edit((ns) => deleteNotes(ns, [id]))}
                  onDuplicate={duplicatePick}
                  onDelete={deletePick}
                  onDragEnd={(apply, pitch) => {
                    edit((ns) => apply(ns));
                    hear(pitch);
                  }}
                  onKey={(p) => hear(p)}
                  onScroll={(s) => {
                    scrolled.current = s;
                    setRollBar(barIndexAt(gridSong, s));
                  }}
                  loop={loopOn && loopWin ? loopWin : null}
                />
              </>
            )}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Button title="Lower" small disabled={bottom <= LOWEST_BOTTOM} onPress={() => setBottom(shiftOctave(bottom, -1))} accessibilityLabel="Show the octave below" />
              <Button title="Higher" small disabled={bottom >= HIGHEST_BOTTOM} onPress={() => setBottom(shiftOctave(bottom, 1))} accessibilityLabel="Show the octave above" />
              {view === 'grid' ? <Button title="Longer notes" small onPress={() => setLengthSteps(nextLength(lengthSteps))} accessibilityLabel={`New notes are ${lengthLabel(lengthSteps)} long. Make them longer.`} /> : null}
              <Button title={SYNTH_VOICE_LABEL[voice]} icon="pianokeys" small accessibilityLabel={`Sound: ${SYNTH_VOICE_LABEL[voice]}. Change it.`} onPress={() => change((s) => setNoteVoice(s, trackId, SYNTH_VOICES[(SYNTH_VOICES.indexOf(voice) + 1) % SYNTH_VOICES.length], new Date()))} />
            </View>

            {view === 'grid' ? (
              <View style={{ gap: space.xs }}>
                <Body soft style={{ fontSize: size.small }}>Tap a square to turn a note on or off. Each square is one sixteenth note.</Body>
                <Body soft style={{ fontSize: size.small }}>{`New notes are ${lengthLabel(lengthSteps)} long.`}</Body>
              </View>
            ) : pick ? (
              <PickedNote key={pick.id} name={name(pick.pitch)} velocity={pick.velocity} onVelocity={(v) => edit((ns) => setVelocity(ns, [pick.id], v))} onOctave={(by) => edit((ns) => transposeNotes(ns, by * 12, [pick.id]))} />
            ) : (
              <Body soft style={{ fontSize: size.small }}>
                {mode === 'draw' ? 'Tap an empty square to add a note. Drag a note to move it, or drag its right end to change its length.' : mode === 'erase' ? 'Tap a note to delete it. Switch to Draw to add notes.' : 'Tap a note to pick it. Drag it to move it, or drag its right end to change its length.'}
              </Body>
            )}
          </>
      </HeldScrollView>
      </ScrollHoldContext.Provider>
      )}

      {view === 'play' ? null : transportBar(null)}
    </View>
    <SongDetailsSheet open={details.open} at={details.at} onClose={() => setDetails((d) => ({ ...d, open: false }))} song={song} change={change} transport={transport} />
    </SongDetailsContext.Provider>
  );
}

/** What a picked note on the roll has: its loudness and octave. Duplicate and Delete are in the bubble over it (NoteBubble). */
function PickedNote({ name, velocity, onVelocity, onOctave }: { name: string; velocity: number; onVelocity: (v: number) => void; onOctave: (by: 1 | -1) => void }) {
  const [level, setLevel] = useState(velocity);
  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <Label>{`Note ${name}`}</Label>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Body soft style={{ fontSize: size.small }}>Loudness</Body>
        <TypedValue
          label="Loudness"
          unit="1 to 127"
          shown={String(Math.round(level))}
          initial={String(Math.round(level))}
          example="90"
          onCommit={(n) => {
            const v = Math.round(clampTyped(n, 1, 127));
            setLevel(v);
            onVelocity(v);
          }}
        />
      </View>
      <Slider value={level} min={1} max={127} label="Loudness" resetTo={DEFAULT_VELOCITY} onChange={setLevel} onDone={(v) => onVelocity(Math.round(v))} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Octave up" small onPress={() => onOctave(1)} />
        <Button title="Octave down" small onPress={() => onOctave(-1)} />
      </View>
    </Card>
  );
}
