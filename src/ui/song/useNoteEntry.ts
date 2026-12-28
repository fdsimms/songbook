import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { barsLoop } from '../../core/barLoop';
import { showChord } from '../../core/chords';
import { ghostTracks } from '../../core/ghostNotes';
import { barIndexAt, barStart } from '../../core/grid';
import { newId } from '../../core/id';
import type { LoopRange } from '../../core/loopRange';
import { addAtTap, DEFAULT_ENTRY_BPM, DEFAULT_SNAP, entryBars, entryKey, entrySong, firstEntryBar, HIGHEST_BOTTOM, LOWEST_BOTTOM, noteAtTap, shiftOctave, startBottom, tapLonger, toggleCell, type RollGeometry } from '../../core/noteEntry';
import { copyNotes, duplicatePicks, loudnessShift, noteCount, notesInBars, pasteNotes, pickedNotes, type Bars } from '../../core/notePicking';
import { deleteNotes, editNotes, notesOf, setVelocities, shiftVelocity, sortNotes, transposeNotes } from '../../core/noteTrack';
import { soundingAt, timedChords } from '../../core/noteView';
import { ZOOM_STEP, type RollZoom } from '../../core/noteZoom';
import { TAPPED_NOTE_MS } from '../../core/playKeys';
import { editTrack } from '../../core/song';
import { songLength } from '../../core/timeline';
import { noteName } from '../../core/tune';
import type { Note, Song, Track } from '../../core/types';
import { wordsRow } from '../../core/wordsRow';
import { useApp } from '../../state/AppState';
import { setNoteBoard, useNoteBoard } from '../../state/clipboard';
import { keyDown, keyUp, keysHeard } from '../../state/keysSound';
import { toggleGhost, useRollLook } from '../../state/rollView';
import type { Storage } from '../../state/storage';
import type { KeysPlayback } from '../../state/useRecordKeys';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import type { MenuItem } from '../menu';
import { songIsPlaying } from './LayerTransport';
import { useBarLoop } from './useBarLoop';
import { useGridMove } from './useGridMove';
import { useNoteKeys } from './useNoteKeys';
import type { PluginPlayback } from './Plugins';

/** The three ways into a Keys track's notes: squares to tap, bars to drag, and a keyboard to play. */
export type NoteView = 'grid' | 'roll' | 'play';
export type RollMode = 'draw' | 'select' | 'erase';

export interface NoteEntryProps {
  song: Song;
  storage: Storage | null;
  track: Track;
  color: string;
  change: Change;
  transport: Transport;
  loopRange: LoopRange | null;
  onLoop: (range: LoopRange | null) => void;
  /** Kept by the Tracks tab, so the next Keys track opens on the same one. */
  view: NoteView;
  onView: (view: NoteView) => void;
  /** Moves the playhead, which the song goes on from while it plays. */
  onSeek: (t: number) => void;
  /** The song's playback for the keyboard to record along with. */
  keys: KeysPlayback;
  /** For a plugin's card among the effects over the keyboard (KeysEffects.tsx). */
  pluginPlayback: PluginPlayback;
}

/**
 * A Keys track's notes, without what they look like: which bar and note are shown and picked, and every edit to them
 * (src/core/noteEntry.ts). The phone's layout is NoteEntryPanel.tsx and a wide window's is NoteEntryTab.tsx, built from
 * the same pieces (NoteEntryParts.tsx). Every edit is `editNotes` through the song's `change`, so it is an undo step and
 * src/state/useNoteSound.ts makes the track's sound again from the new notes. A tapped note is heard at once on the
 * live synth, on the track's sound and through its effects, without waiting for that.
 */
export function useNoteEntry({ song, storage, track, color, change, transport, loopRange, onLoop, view, onView, onSeek, keys }: NoteEntryProps) {
  const { settings } = useApp();
  const saved = notesOf(track);
  // A song with no tempo still gets a grid, at a default one (notes are stored in seconds, so the song is untouched).
  const gridSong = useMemo(() => entrySong(song), [song]);
  const key = useMemo(() => entryKey(song.key), [song.key]);
  const nameOf = useCallback((pitch: number) => noteName(pitch, key.tonic, key.scale), [key]);
  const chordView = settings.chordView;
  const chords = useMemo(() => timedChords(wordsRow(song)).map(({ at, chord, key: k }) => ({ at, text: showChord(chord, chordView, { ...song, key: k }) })), [song, chordView]);

  const [bottom, setBottom] = useState(() => startBottom(saved));
  const [snap, setSnap] = useState<number>(DEFAULT_SNAP);
  const [mode, setMode] = useState<RollMode>('draw');
  const edit = (fn: (notes: Note[]) => Note[], opts?: { history: false }) => change((s) => editNotes(s, track.id, fn, new Date()), opts);
  const gridMove = useGridMove({ notes: saved, song: gridSong, snap, edit });
  // The loudness being drawn under the roll, shown on the notes and beside the picked one until the finger lifts.
  const [drawn, drawLoudness] = useState<ReadonlyMap<string, number> | null>(null);
  const onGrid = gridMove.shown;
  const notes = useMemo(() => (drawn ? setVelocities(onGrid, drawn) : onGrid), [onGrid, drawn]);
  // The notes picked: one at a time in Draw, any number in Select. A note picked and then taken out (by undo, or on the other device) isn't any more.
  const [picked, setPicked] = useState<readonly string[]>([]);
  const picks = useMemo(() => pickedNotes(notes, picked), [notes, picked]);
  const pick = picks.length === 1 ? picks[0]! : null;
  // The bars picked by a drag along their numbers, for as long as their notes are what's picked.
  const [barsPicked, setBarsPicked] = useState<{ bars: Bars; ids: string } | null>(null);
  const pickedBars = barsPicked && barsPicked.ids === picked.join() ? barsPicked.bars : null;
  // Copied in Select, with nothing picked since: what's shown still has Paste in it.
  const [collecting, setCollecting] = useState(false);
  const board = useNoteBoard();
  const [copied, setCopied] = useState<{ text: string; n: number } | null>(null);
  // Notes an edit put somewhere that may be out of view, for the roll to go to.
  const [moved, setMoved] = useState<{ notes: readonly Note[]; n: number } | null>(null);
  const goTo = (to: readonly Note[]) => setMoved((m) => ({ notes: to, n: (m?.n ?? 0) + 1 }));
  // Longer notes on the grid: two taps a note, and the note the second one ends (`tapLonger`).
  const [longer, setLonger] = useState(false);
  const [waiting, setWaiting] = useState<string | null>(null);
  // A note waiting for its end and then taken out leaves none waiting.
  const waits = waiting !== null && notes.some((n) => n.id === waiting) ? waiting : null;

  // ==== The bar shown ====
  const bars = entryBars(gridSong, notes, songLength(song));
  // A pickup before bar 1 has bars of its own (-1, shown as bar 0), as the timeline counts them.
  const first = firstEntryBar(gridSong);
  const inRange = (b: number) => Math.max(first, Math.min(b, Math.max(0, bars - 1)));
  const headBar = barIndexAt(gridSong, transport.position);
  const [shown, setShown] = useState(headBar);
  const bar = inRange(shown);
  const stopped = transport.mode === 'stopped';
  const running = songIsPlaying(transport) || transport.mode === 'recording';
  // It goes with the playhead until the person picks a bar while the song plays; the next Play follows again.
  const following = useRef(true);
  useEffect(() => {
    if (running) following.current = true;
  }, [running]);
  useEffect(() => {
    if ((stopped || running) && following.current) setShown(headBar);
    // Only the playhead reaching another bar turns it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headBar]);
  // The bars the roll has come to rest on, which its loop goes round.
  const [rest, setRest] = useState({ first: headBar, count: 1 });

  // ==== Hearing a note ====
  const recording = transport.mode === 'recording';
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
    if (recording || !keysHeard()) return;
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

  // ==== Edits ====
  // In Select it's the picked notes that are moved onto the grid, and with none picked every note.
  const some = mode === 'select' && picks.length > 0;
  const moveOntoGrid = () => gridMove.start(some ? picks.map((n) => n.id) : null);
  /** Adds the notes `make` returns, and picks them. */
  const addAndPick = (make: (ns: readonly Note[]) => { notes: Note[]; added: Note[] }) => {
    const out = make(notes);
    if (out.added.length === 0) return [];
    edit((ns) => sortNotes([...ns, ...out.added]));
    setPicked(out.added.map((n) => n.id));
    goTo(out.added);
    return out.added;
  };
  const duplicate = () => {
    const added = addAndPick((ns) => duplicatePicks(ns, picked, gridSong, pickedBars, new Date()));
    // The bars after are the ones picked now, so Duplicate again goes on from there.
    if (pickedBars) setBarsPicked({ bars: { ...pickedBars, first: pickedBars.first + pickedBars.count }, ids: added.map((n) => n.id).join() });
  };
  const paste = () => {
    if (!board) return;
    setMode('select');
    addAndPick((ns) => pasteNotes(ns, board, gridSong, transport.position, new Date()));
  };
  const remove = () => {
    edit((ns) => deleteNotes(ns, picked));
    setPicked([]);
  };
  const copy = () => {
    const next = copyNotes(notes, picked, gridSong, pickedBars);
    if (!next) return;
    setNoteBoard(next);
    setCopied((was) => ({ text: `${noteCount(next.notes.length)} copied`, n: (was?.n ?? 0) + 1 }));
    if (mode !== 'select') return;
    // Nothing is left picked, so the row under the roll says where to paste them.
    setPicked([]);
    setCollecting(true);
  };
  const transpose = (semitones: number) => {
    const to = transposeNotes(picks, semitones);
    if (to.length === 0) return;
    edit((ns) => transposeNotes(ns, semitones, picked));
    goTo(to);
    hear(to[0]!.pitch, to[0]!.velocity);
  };
  const pickMode = (m: RollMode) => {
    gridMove.done();
    setMode(m);
    setCollecting(false);
    // Draw has one picked at a time, and in Erase a tap takes a note out.
    if (m === 'erase' || (m === 'draw' && picks.length > 1)) setPicked([]);
  };
  // The roll itself zooms, since it keeps what's in the middle there (useRollZoom.ts).
  const zoomer = useRef<((by: RollZoom) => void) | null>(null);
  const zoomBy = useCallback((way: keyof RollZoom, more: boolean) => zoomer.current?.({ across: 1, tall: 1, [way]: more ? ZOOM_STEP[way] : 1 / ZOOM_STEP[way] }), []);
  useNoteKeys({
    active: view === 'roll',
    moving: gridMove.open,
    cancelMove: gridMove.cancel,
    zoomBy,
    picked: picks.length > 0,
    copied: !!board,
    pickAll: () => {
      setMode('select');
      setPicked(notes.map((n) => n.id));
    },
    pickNone: () => setPicked([]),
    duplicate, copy, paste, remove, transpose,
    cut: () => {
      copy();
      remove();
    },
  });

  const loop = useBarLoop(view === 'grid' ? barsLoop(gridSong, bar, 1) : view === 'roll' ? barsLoop(gridSong, Math.max(first, rest.first), rest.count) : null, loopRange, onLoop, !stopped && !songIsPlaying(transport));
  const canMoveOntoGrid = view === 'roll' && notes.length > 0 && !gridMove.open;
  const { ghosts } = useRollLook();
  const others = useMemo(() => ghostTracks(song, track.id), [song.tracks, track.id]);
  /** What's in the editor's More; `fold` puts Move notes onto the grid and the zoom there, where their buttons have no room. */
  const actions = (fold: { zoom: boolean; grid: boolean }): MenuItem[] => [
    ...(view === 'play' ? [] : [{ title: loop.title, icon: 'repeat' as const, checked: loop.on, disabled: loop.disabled, onPress: loop.toggle }]),
    { title: `Play only ${track.name}`, icon: 'headphones', checked: track.solo, onPress: () => change((s) => editTrack(s, track.id, { solo: !track.solo }, new Date())) },
    ...(view === 'roll' && fold.grid ? [{ title: some ? 'Move the picked notes onto the grid' : 'Move notes onto the grid', icon: 'square.grid.3x3' as const, group: true, disabled: !canMoveOntoGrid, onPress: moveOntoGrid }] : []),
    ...(view === 'roll' ? [{ title: picks.length > 1 ? 'Duplicate the picked notes' : 'Duplicate the picked note', icon: 'plus.square.on.square' as const, group: !fold.grid, disabled: picks.length === 0 || gridMove.open, onPress: duplicate }] : []),
    ...(view === 'roll' && board ? [{ title: `Paste ${noteCount(board.notes.length)} at the playhead`, icon: 'doc.on.clipboard' as const, disabled: gridMove.open, onPress: paste }] : []),
    ...(view === 'roll' ? others.map((t, i) => ({ title: t.name, ...(i === 0 ? { heading: 'Show notes from' } : {}), checked: ghosts.includes(t.id), onPress: () => toggleGhost(t.id) })) : []),
    ...(view === 'roll' && fold.zoom
      ? [
          { title: 'Zoom in', icon: 'plus.magnifyingglass' as const, group: true, onPress: () => zoomBy('across', true) },
          { title: 'Zoom out', icon: 'minus.magnifyingglass' as const, onPress: () => zoomBy('across', false) },
          { title: 'Taller rows', icon: 'arrow.up.and.down' as const, onPress: () => zoomBy('tall', true) },
          { title: 'Shorter rows', icon: 'arrow.down.and.line.horizontal.and.arrow.up' as const, onPress: () => zoomBy('tall', false) },
        ]
      : []),
  ];

  return {
    song, gridSong, storage, track, color, change, transport, keys, notes, entryKey: key, nameOf, chords, hear, edit, view, onSeek, running, recording,
    setView: (to: NoteView) => {
      gridMove.done();
      setWaiting(null);
      onView(to);
    },
    /** Whether the song has no tempo, so the grid is at one of its own. */
    noTempo: !song.bpm,
    /** The pitches the song is playing now, whose keys light up. */
    sounding: songIsPlaying(transport) ? soundingAt(notes, transport.position) : NONE,
    bars, first, bar,
    pickBar: (b: number) => {
      const to = inRange(b);
      if (running) following.current = false;
      setShown(to);
      if (stopped) onSeek(Math.max(0, barStart(gridSong, to)));
    },
    setRest: useCallback((at: { first: number; count: number }) => setRest((r) => (r.first === at.first && r.count === at.count ? r : at)), []),
    loopShown: loop.on ? loopRange : null,
    /** The rows of the grid, and moving them an octave. */
    bottom,
    lower: bottom > LOWEST_BOTTOM ? () => setBottom(shiftOctave(bottom, -1)) : null,
    higher: bottom < HIGHEST_BOTTOM ? () => setBottom(shiftOctave(bottom, 1)) : null,
    longer, waiting: waits,
    toggleLonger: () => {
      setLonger((on) => !on);
      setWaiting(null);
    },
    /** A square of the bar shown was tapped. */
    onSquare: (pitch: number, step: number) => {
      const at = { bar, step, pitch };
      const now = new Date();
      const id = newId(now);
      if (longer) {
        const made = tapLonger(notes, gridSong, waits, at, now, id);
        edit((ns) => tapLonger(ns, gridSong, waits, at, now, id).notes);
        setWaiting(made.waiting);
        return hear(pitch, notes.find((n) => n.id === made.waiting)?.velocity ?? made.added?.velocity);
      }
      const { added } = toggleCell(notes, gridSong, at, now, id);
      edit((ns) => toggleCell(ns, gridSong, at, now, id).notes);
      if (added) hear(pitch, added.velocity);
    },
    snap, setSnap, mode,
    setMode: pickMode,
    /** The notes picked, and the one there is when it's just one. */
    picked, picks, pick,
    /** Changes when other notes are picked, not when the picked ones do. */
    pickedKey: picked.join(),
    /** Whether the bar for the picked notes is over the roll on a phone. */
    picking: view === 'roll' && mode === 'select' && (picks.length > 0 || collecting),
    setPicked,
    /** Whole bars picked, in Select: the notes that start in them. */
    pickedBars,
    pickBars: (bars: Bars) => {
      const ids = notesInBars(notes, gridSong, bars);
      if (mode !== 'select') pickMode('select');
      setPicked(ids);
      setBarsPicked({ bars, ids: ids.join() });
    },
    /** Picks this note alone. */
    pickOnly: (id: string) => {
      setPicked([id]);
      const n = notes.find((x) => x.id === id);
      if (n) hear(n.pitch, n.velocity);
    },
    donePicking: () => {
      pickMode('draw');
      setPicked([]);
    },
    /** How many notes Paste has, and what Copy just said it copied. */
    copiedCount: board?.notes.length ?? 0,
    copied, copy, paste, duplicate, remove, moved,
    /** A tap on empty space in Draw, where the roll was touched and how it's drawn. */
    addAt: (x: number, y: number, g: RollGeometry) => {
      const id = newId(new Date());
      edit((ns) => addAtTap(ns, gridSong, g, snap, x, y, new Date(), id).notes);
      setPicked([id]);
      hear(noteAtTap(gridSong, g, snap, x, y).pitch);
    },
    erase: (id: string) => edit((ns) => deleteNotes(ns, [id])),
    /** The notes shown with this loudness while a finger draws it, or as they are again with null. */
    drawLoudness,
    /** A finger on a note's bar in Draw picks the note, so its number is there to see; one drawing across several leaves none picked. */
    pickToTurn: (id: string) => mode === 'draw' && setPicked([id]),
    pickToDraw: () => mode === 'draw' && setPicked([]),
    /** Sets the loudness of these notes, drawn under the roll, and plays the one whose bar was dragged. */
    setLoudness: (to: ReadonlyMap<string, number>, id: string | null) => {
      edit((ns) => setVelocities(ns, to));
      const n = notes.find((x) => x.id === id);
      if (n) hear(n.pitch, to.get(n.id));
    },
    /** Turns the picked notes together until they average `loudness`: one note has just that. */
    turnPicks: (loudness: number) => {
      const by = loudnessShift(picks, loudness);
      edit((ns) => shiftVelocity(ns, picked, by));
      const first = shiftVelocity(picks, picked, by)[0];
      if (first) hear(first.pitch, first.velocity);
    },
    octave: (by: 1 | -1) => transpose(by * 12),
    canMoveOntoGrid, moveOntoGrid, gridMove, actions, zoomer, zoomBy,
  };
}

export type NoteEntry = ReturnType<typeof useNoteEntry>;

/** The notes turned with `id` when its loudness is dragged: every picked one when it's among them, else it alone. */
export function turnedWith(picked: readonly string[], id: string): readonly string[] {
  return picked.includes(id) ? picked : [id];
}

const NONE: readonly number[] = [];
