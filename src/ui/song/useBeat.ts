import { useCallback, useEffect, useRef, useState } from 'react';
import { beatLoop } from '../../core/barLoop';
import { beatParts } from '../../core/beatParts';
import { HIT_VELOCITY } from '../../core/drumRows';
import {
  OTHER_BARS,
  STARTER_BEATS,
  addBar,
  barOfBeat,
  barsOf,
  beatFor,
  drumBars,
  drumPlayhead,
  drumsRefusal,
  editBar,
  editBeat,
  playingStep,
  removeBar,
  starterOf,
  stepGroups,
  stepsPerBar,
  tidySteps,
  withBars,
  withFill,
} from '../../core/drums';
import { editRow, rowsShown, rowsToAdd } from '../../core/drumTracks';
import type { LoopRange } from '../../core/loopRange';
import { editTrack } from '../../core/song';
import type { DrumBeat, DrumRow, DrumSound, DrumSteps, Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { useDrumPlaying } from '../../state/useDrumPlaying';
import { drumsUnavailable, useDrumsStatus } from '../../state/useDrums';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import type { MenuItem } from '../menu';
import { useTermHelp } from '../TermHelp';
import { songIsPlaying } from './LayerTransport';
import { useBarLoop } from './useBarLoop';

export interface BeatProps {
  song: Song;
  storage: Storage | null;
  track: Track;
  color: string;
  change: Change;
  transport: Transport;
  disabled: boolean;
  loopRange: LoopRange | null;
  onLoop: (range: LoopRange | null) => void;
}

/** What the middle of the editor shows: the steps, the pads to tap a beat in on, or beatboxing one. */
export type BeatView = 'grid' | 'pads' | 'beatbox';

/**
 * A Drums track's beat editor, without what it looks like: which beat, bar and fill are shown, and every edit to them
 * (src/core/drums.ts). The phone's layout is BeatPanel.tsx and a wide window's is BeatTab.tsx, built from the same
 * pieces (BeatGrid.tsx, BeatParts.tsx). While the song plays it follows the playhead (the part, the fill, the bar, and
 * the grid's half of a bar) until the person picks one themselves; the next Play follows again.
 */
export function useBeat({ song, storage, track, color, change, transport, disabled, loopRange, onLoop }: BeatProps) {
  const status = useDrumsStatus(track.id);
  // A beatbox that was recorded while this was closed is waiting to be listened to.
  const [view, setView] = useState<BeatView>(transport.beatboxed?.trackId === track.id ? 'beatbox' : transport.padsFor?.trackId === track.id ? 'pads' : 'grid');
  // The track's record button brings up the pads, and letting it go puts them away.
  useEffect(() => {
    setView((v) => (transport.padsFor?.trackId === track.id ? 'pads' : v === 'pads' && transport.padsFor === null ? 'grid' : v));
  }, [transport.padsFor]);
  const [section, setSection] = useState<string>(song.sections[0]?.id ?? OTHER_BARS);
  const [part, setPart] = useState<'beat' | 'fill'>('beat');
  const [shownBar, setShownBar] = useState(0);
  // The pads, a row's name and a MIDI pad play a hit at once while this is open.
  const hands = useDrumPlaying({ song, storage, track, change, transport, onLearn: (sound, note) => change((s) => editRow(s, track.id, sound, { note }, new Date()), { now: true }) });
  // The row whose settings are open, and the hit whose loudness and roll are: one or the other.
  const [row, setRow] = useState<DrumSound | null>(null);
  const [hit, setHit] = useState<{ sound: DrumSound; step: number } | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const drums = track.drums ?? NO_DRUMS;
  const key = section === OTHER_BARS || song.sections.some((s) => s.id === section) ? section : OTHER_BARS;
  const parts = beatParts(song, drums);
  const shownPart = parts.find((p) => p.key === key)!;
  const n = stepsPerBar(song);
  // The grid groups its steps by beat, or by the song's groups of beats (the two threes of 6/8).
  const starts = stepGroups(song).reduce((a, g) => [...a, a[a.length - 1] + g], [0]);

  const beat = beatFor(drums, key);
  const bars = barsOf(beat);
  const bar = Math.min(shownBar, bars.length - 1);
  const noFill = part === 'fill' && !beat.fill;
  const steps = part === 'fill' ? (beat.fill ?? beat.steps) : bars[bar];

  // The step the playhead is on, while the song or a recording runs (not a take playing on its own).
  const running = transport.mode !== 'stopped';
  const playing = running && transport.playingTakeId === null;
  const now = playing ? playingStep(song, drums, key, transport.position) : null;
  // The bar the song is in, whichever beat it plays.
  const head = playing ? drumPlayhead(song, drums, transport.position) : null;
  // Only on the grid being shown: the main beat's marker waits while the fill plays, and the other way round, and waits for its bar.
  const marker = now && now.fill === (part === 'fill') && (now.fill || now.bar === shownBar) ? now.step : null;

  const following = useRef(true);
  /** The person picked what's shown, so it stops following the playhead until the next Play. */
  const stay = () => {
    if (running) following.current = false;
  };
  useEffect(() => {
    if (!running) following.current = true;
  }, [running]);
  const headKey = head ? head.key : null;
  const headFill = head ? head.fill : null;
  useEffect(() => {
    if (headKey === null || !following.current) return;
    setSection(headKey);
    setPart(headFill ? 'fill' : 'beat');
  }, [headKey, headFill]);
  const playingBar = now && !now.fill ? now.bar : null;
  useEffect(() => {
    if (playingBar !== null && following.current) setShownBar(playingBar);
  }, [playingBar]);
  // A hit's loudness and roll are for one hit: another bar, part or fill is another grid.
  useEffect(() => setHit(null), [shownBar, part, section]);
  const showPart = useCallback((k: string) => {
    setSection(k);
    setPart('beat');
    setShownBar(0);
  }, []);
  const help = useTermHelp('drums', bars.length > 1 ? barsHint(sectionNameOf(song, key), bars.length) : null);

  // The bars Loop goes round: all of the beat shown (src/core/barLoop.ts), its fill included while the fill is shown.
  const win = beatLoop(song, drums, key, part === 'fill');
  const loop = useBarLoop(win, loopRange, onLoop, running && !songIsPlaying(transport));
  // Closing a row's settings stops waiting for its pad.
  const { learn } = hands;
  useEffect(() => learn(null), [row, learn]);

  const rows = rowsShown(drums);
  const edit = (fn: (b: DrumBeat) => DrumBeat) => change((s) => editBeat(s, track.id, key, fn, new Date()), { now: true });
  const editSteps = (fn: (steps: DrumSteps) => DrumSteps) => edit((b) => (part === 'fill' && b.fill ? { ...b, fill: fn(b.fill) } : editBar(b, bar, fn)));
  const setRowTo = (sound: DrumSound, patch: DrumRow) => change((s) => editRow(s, track.id, sound, patch, new Date()), { now: true });
  /** Plays a row and opens its settings. */
  const openRow = (sound: DrumSound) => {
    setTold(null);
    setHit(null);
    setRow(sound);
    hands.hear(sound, HIT_VELOCITY[2]);
  };

  const starter = bars.length === 1 ? starterOf(beat.steps, n) : null;
  const readyMade: MenuItem[] = STARTER_BEATS.map((st) => ({
    title: st.name,
    checked: st.name === starter,
    onPress: () => {
      setPart('beat');
      edit((b) => ({ ...withBars(b, [tidySteps(st.steps, n)]), swing: st.swing }));
      setShownBar(0);
    },
  }));
  /** What's in the editor's More, besides what each layout puts there. */
  const actions: MenuItem[] = [
    { title: 'Replace with a ready-made beat', icon: 'music.note.list', group: true, disabled, onPress: () => {}, items: readyMade },
    ...(part === 'beat' && bars.length > 1
      ? [{ title: `Remove bar ${bar + 1}`, icon: 'trash' as const, destructive: true, disabled, onPress: () => {
          edit((b) => removeBar(b, bar));
          setShownBar(Math.max(0, bar - 1));
        } }]
      : []),
    ...(beat.fill
      ? [{ title: 'Remove fill', icon: 'trash' as const, destructive: true, disabled, onPress: () => {
          setPart('beat');
          edit((b) => withFill(b, false));
        } }]
      : []),
  ];

  return {
    song, storage, track, color, change, transport, disabled, drums, hands, status, help, view, setView,
    /** Not while recording: what's shown is what's being recorded. */
    viewLocked: transport.mode === 'recording',
    refusal: drumsRefusal(song) ?? drumsUnavailable(),
    /** The other app its drums are, or null on Tinpan's kit, which has the 808. */
    app: drums.instrument?.on ? drums.instrument.name : null,
    parts, shownPart, part, beat, bars, bar, noFill, steps, n, starts, rows, running, head, marker,
    /** Whether it follows the playhead now, for the grid's own half of a bar. */
    isFollowing: () => following.current,
    /** The step the song is on in this beat, whether or not its bar is the one shown. */
    playingAt: now ? now.step : null,
    stay,
    edit, editSteps, setRow: setRowTo, openRow, readyMade, actions,
    /** A row gone since (removed, undone, moved by the other device) closes its settings. */
    row: row && rows.includes(row) ? row : null,
    closeRow: () => setRow(null),
    hit,
    openHit: (sound: DrumSound, step: number) => {
      setRow(null);
      setHit({ sound, step });
    },
    closeHit: () => setHit(null),
    told, setTold,
    showPart,
    pickPart: (k: string) => {
      stay();
      showPart(k);
    },
    pickBar: (b: number) => {
      stay();
      setPart('beat');
      setShownBar(b);
    },
    pickFill: () => {
      stay();
      setPart('fill');
    },
    addBar: () => {
      setPart('beat');
      edit((b) => addBar(b, bar));
      setShownBar(bars.length);
    },
    addFill: () => edit((b) => withFill(b, true)),
    /** A bar of the song: its part, its bar of the beat, and its fill when it plays one. */
    openBar: (i: number) => {
      const b = drumBars(song)[i];
      if (!b) return;
      const opened = beatFor(drums, b.beat);
      stay();
      setSection(b.beat);
      setPart(b.last && opened.fill ? 'fill' : 'beat');
      setShownBar(barOfBeat(opened, b.index));
    },
    toAdd: rowsToAdd(drums),
    addRow: (sound: DrumSound) => {
      setRowTo(sound, { shown: true });
      openRow(sound);
    },
    loop,
    solo: {
      on: track.solo,
      title: `Play only ${track.name}`,
      toggle: () => change((s) => editTrack(s, track.id, { solo: !track.solo }, new Date())),
    },
  };
}

export type Beat = ReturnType<typeof useBeat>;

const NO_DRUMS: NonNullable<Track['drums']> = { beats: {} };

/** What a beat is called in a sentence: the section's name, or the bars outside every section. */
function sectionNameOf(song: Song, key: string): string {
  const section = song.sections.find((s) => s.id === key);
  return section ? `The ${section.name}` : song.sections.length > 0 ? 'The bars outside parts' : 'The song';
}

/** How a beat of `count` bars plays through its stretch, e.g. "The Verse plays bar 1, then bar 2, and starts over." */
function barsHint(who: string, count: number): string {
  const plays = who === 'The bars outside parts' ? 'play' : 'plays';
  const start = who === 'The bars outside parts' ? 'start' : 'starts';
  return count === 2 ? `${who} ${plays} bar 1, then bar 2, and ${start} over.` : `${who} ${plays} bars 1 to ${count} in turn, then ${start} over.`;
}
