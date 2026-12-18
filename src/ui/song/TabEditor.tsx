import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { editTrack } from '../../core/song';
import {
  MOST_FRET,
  STRINGS,
  TECHNIQUES,
  TECHNIQUE_LABEL,
  barCount,
  cellInSong,
  firstTabBar,
  emptyTab,
  eraseNote,
  noteIn,
  noteLabel,
  notesInBar,
  noteText,
  pitchOf,
  slotSeconds,
  slotsPerBar,
  slotsPerBeat,
  startAt,
  stepCell,
  stringAtRow,
  stringLetters,
  toggleTechnique,
  tuningOf,
  writeFret,
} from '../../core/tab';
import { capoOf } from '../../core/chords';
import { TAPPED_NOTE_MS } from '../../core/playKeys';
import type { Song, TabTechnique, Track } from '../../core/types';
import { keyDown, keyUp, keysHeard } from '../../state/keysSound';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { usePlayKeys } from '../../state/usePlayKeys';
import { PanelSheet } from '../FloatingPanel';
import { Body, Button, pressDim, tap } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { useSongUndo } from './SongUndo';

/**
 * The Tab editor, opened from a track's Tab section (TabSection.tsx) or by tapping its row on the Tracks tab
 * (TabLane.tsx): one bar at a time as six strings by the bar's slots. Tap a cell, then tap a fret on the pad
 * under it; a note sounds as it's written, and Play this bar plays the bar through the synth a Keys track
 * uses (src/state/keysSound.ts). Every change is an undo step (Undo in its header is the song screen's,
 * SongUndo.tsx). What the cells mean, and every edit, is src/core/tab.ts.
 */

const CELL_H = 28;
const LABEL_W = 22;
const VELOCITY = 90;
/** The synth sound a tab plays on. */
const VOICE = 'warm';

export function TabEditor({ open, onClose, song, track, storage, change, startBar }: { open: boolean; onClose: () => void; song: Song; track: Track; storage: Storage | null; change: Change; startBar: number }) {
  const undo = useSongUndo();
  return (
    <PanelSheet
      id="tab"
      open={open}
      onClose={onClose}
      size={{ width: 560, height: 720 }}
      header={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1, gap: space.xs }}>
            <BigTitle>Tab</BigTitle>
            <Body soft>{track.name}</Body>
          </View>
          <HeaderButton icon="arrow.uturn.backward" label="Undo" disabled={!undo} onPress={() => undo?.()} fallback="↶" />
          <HeaderButton icon="checkmark" label="Done" onPress={onClose} fallback="✓" />
        </View>
      }
    >
      {open ? <TabBody song={song} track={track} storage={storage} change={change} startBar={startBar} /> : null}
    </PanelSheet>
  );
}

type Cell = { slot: number; string: number };

function TabBody({ song, track, storage, change, startBar }: { song: Song; track: Track; storage: Storage | null; change: Change; startBar: number }) {
  const c = useColors();
  const tab = track.tab ?? emptyTab();
  const tuning = tuningOf(song);
  const capo = capoOf(song.capo);
  const per = slotsPerBar(song);
  const perBeat = slotsPerBeat(song);
  const seconds = slotSeconds(song);
  const bars = barCount(song, tab);
  // A pickup before bar 1 has bars of its own (-1, shown as bar 0), as the timeline counts them.
  const first = firstTabBar(song);
  const [bar, setBar] = useState(Math.max(first, Math.min(startBar, Math.max(0, bars - 1))));
  // The first cell of a bar at or after the song's start: 0, or later in a pickup bar that starts before it.
  const firstCellIn = (b: number) => Array.from({ length: per }, (_, i) => i).find((i) => cellInSong(song, b, i)) ?? 0;
  const [cell, setCell] = useState<Cell | null>({ slot: firstCellIn(bar), string: STRINGS - 1 });
  const [high, setHigh] = useState(false);
  const [width, setWidth] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  usePlayKeys(song, storage, track.id, VOICE);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /** Changes this track's tab as an undo step, on the song as it is when it's applied. */
  const edit = (f: (now: ReturnType<typeof emptyTab>) => ReturnType<typeof emptyTab>) => {
    change((s) => {
      const t = s.tracks.find((x) => x.id === track.id);
      if (!t) return s;
      const now = t.tab ?? emptyTab();
      const next = f(now);
      return next === now ? s : editTrack(s, t.id, { tab: next }, new Date());
    });
  };

  const hear = (string: number, fret: number, muted: boolean) => {
    const pitch = pitchOf(tuning, { string, fret, muted: muted || undefined }, capo);
    if (pitch === null || !keysHeard()) return;
    keyDown(pitch, VELOCITY);
    timers.current.push(setTimeout(() => keyUp(pitch), TAPPED_NOTE_MS));
  };

  const write = (fret: number | 'x') => {
    if (!cell) return;
    edit((t) => writeFret(t, song, bar, cell.slot, cell.string, fret, new Date()));
    hear(cell.string, fret === 'x' ? 0 : fret, fret === 'x');
  };

  /** Shows bar `b`, keeping the picked cell on a cell a note can go in. */
  const goTo = (b: number) => {
    setBar(b);
    if (cell && !cellInSong(song, b, cell.slot)) setCell({ ...cell, slot: firstCellIn(b) });
  };

  const move = (by: 1 | -1) => {
    const at = stepCell(song, { bar, slot: cell?.slot ?? 0 }, by);
    setBar(Math.min(at.bar, bars));
    setCell({ slot: at.slot, string: cell?.string ?? STRINGS - 1 });
  };

  const playBar = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    for (const n of notesInBar(tab, song, bar)) {
      const pitch = pitchOf(tuning, n, capo);
      if (pitch === null) continue;
      const at = Math.max(0, n.start - startAt(song, bar, 0)) * 1000;
      timers.current.push(setTimeout(() => keyDown(pitch, VELOCITY), at), setTimeout(() => keyUp(pitch), at + TAPPED_NOTE_MS));
    }
  };

  const picked = cell ? noteIn(tab, song, bar, cell.slot, cell.string) : undefined;
  const letters = stringLetters(tuning);
  const cellW = width > 0 ? (width - LABEL_W) / per : 0;

  if (seconds === 0) {
    return <Body soft>Set the song's tempo to write tab. The notes are placed on its bars.</Body>;
  }

  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.sm }}>
        <Body soft>{`Tuning: ${tuning.name}`}</Body>
        <Body soft>{capo > 0 ? `Capo on fret ${capo}. Frets are written as played with it.` : 'No capo.'}</Body>
        <Body soft>Tuning and capo come from Song details.</Body>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button title="Previous bar" icon="chevron.left" onPress={() => goTo(Math.max(first, bar - 1))} disabled={bar <= first} small />
        <Text accessibilityRole="header" style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>{bar < 0 ? `Bar ${bar + 1}, before bar 1` : `Bar ${bar + 1} of ${bars}`}</Text>
        <Button title="Next bar" icon="chevron.right" onPress={() => goTo(bar + 1)} small />
      </View>

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2 * space.md)} style={{ backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: space.md, gap: space.xs }}>
        <View style={{ flexDirection: 'row', paddingLeft: LABEL_W, height: 16 }}>
          {Array.from({ length: per }, (_, slot) => (
            <View key={slot} style={{ width: cellW, alignItems: 'center' }}>
              {slot % perBeat === 0 ? <Text style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>{slot / perBeat + 1}</Text> : null}
            </View>
          ))}
        </View>
        {Array.from({ length: STRINGS }, (_, row) => {
          const string = stringAtRow(row);
          return (
            <View key={row} style={{ flexDirection: 'row', height: CELL_H }}>
              <Text style={{ width: LABEL_W, lineHeight: CELL_H, color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>{letters[string]}</Text>
              {Array.from({ length: per }, (_, slot) => {
                const note = noteIn(tab, song, bar, slot, string);
                const on = cell?.slot === slot && cell.string === string;
                // A pickup bar's cells before the song's start can't hold a note.
                const inSong = cellInSong(song, bar, slot);
                return (
                  <Pressable
                    key={slot}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on, disabled: !inSong }}
                    disabled={!inSong}
                    accessibilityLabel={`${note ? noteLabel(tuning, note) : `String ${STRINGS - string}, ${letters[string]}, empty`}, beat ${Math.floor(slot / perBeat) + 1}`}
                    onPress={() => {
                      tap();
                      setCell({ slot, string });
                    }}
                    style={pressDim({ width: cellW, height: CELL_H, alignItems: 'center', justifyContent: 'center', opacity: inSong ? 1 : 0.3 })}
                  >
                    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: CELL_H / 2, height: 1, backgroundColor: c.border }} />
                    {on || note ? (
                      <View style={{ minWidth: 22, height: 22, paddingHorizontal: space.xxs, borderRadius: radius.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surface, borderWidth: on ? 0 : 0 }}>
                        <Text numberOfLines={1} style={{ color: on ? c.onAccent : c.ink, fontSize: size.caption, fontWeight: weight.bold }}>
                          {note ? noteText(note) : ' '}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </View>

      <Body soft>{cell ? `String ${STRINGS - cell.string} (${letters[cell.string]}), beat ${Math.floor(cell.slot / perBeat) + 1}` : 'Tap a string and a beat.'}</Body>

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {TECHNIQUES.map((t: TabTechnique) => (
          <Pressable
            key={t}
            accessibilityRole="button"
            accessibilityState={{ selected: picked?.technique === t, disabled: !picked }}
            disabled={!picked}
            onPress={() => {
              tap();
              if (cell) edit((x) => toggleTechnique(x, song, bar, cell.slot, cell.string, t));
            }}
            style={pressDim({ flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: picked?.technique === t ? c.accent : c.fill, opacity: picked ? 1 : 0.4 })}
          >
            <Text style={{ color: picked?.technique === t ? c.onAccent : c.ink, fontSize: size.tiny, fontWeight: weight.semibold }}>{TECHNIQUE_LABEL[t]}</Text>
          </Pressable>
        ))}
      </View>

      <Frets
        high={high}
        picked={picked ? (picked.muted ? 'x' : picked.fret) : null}
        disabled={!cell}
        onFret={write}
        onClear={() => cell && edit((t) => eraseNote(t, song, bar, cell.slot, cell.string))}
        onMove={move}
        onMore={() => setHigh(!high)}
      />

      <Button title="Play this bar" icon="play.fill" onPress={playBar} disabled={!keysHeard() || notesInBar(tab, song, bar).length === 0} />
      {!keysHeard() ? <Body soft>This device can't play the notes. Notes written here still show on the Tracks tab.</Body> : null}
    </View>
  );
}

/** The pad of frets: 0 to 12, or 12 to 24, with x, Clear, and a step back or on. */
function Frets({ high, picked, disabled, onFret, onClear, onMove, onMore }: { high: boolean; picked: number | 'x' | null; disabled: boolean; onFret: (f: number | 'x') => void; onClear: () => void; onMove: (by: 1 | -1) => void; onMore: () => void }) {
  const c = useColors();
  const first = high ? 12 : 0;
  const keys: { t: string; label: string; on?: boolean; danger?: boolean; press: () => void }[] = [
    ...Array.from({ length: 13 }, (_, i) => ({ t: String(first + i), label: first + i === 0 ? 'Open string' : `Fret ${first + i}`, on: picked === first + i, press: () => onFret(first + i) })),
    { t: 'x', label: 'Deadened note', on: picked === 'x', press: () => onFret('x') },
    { t: 'Clear', label: 'Clear this note', danger: true, press: onClear },
    { t: 'Back', label: 'Previous beat', press: () => onMove(-1) },
    { t: 'Next', label: 'Next beat', press: () => onMove(1) },
    { t: high ? '0 to 12' : '12 to 24', label: high ? 'Frets 0 to 12' : `Frets 12 to ${MOST_FRET}`, press: onMore },
  ];
  const homeKey = high ? '0 to 12' : '12 to 24';
  const rows = Array.from({ length: Math.ceil(keys.length / 6) }, (_, i) => keys.slice(i * 6, i * 6 + 6));
  return (
    <View style={{ gap: space.xsm }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.xsm }}>
          {row.map((k) => {
            const off = disabled && k.t !== homeKey;
            return (
              <Pressable
                key={k.t}
                accessibilityRole="button"
                accessibilityLabel={k.label}
                accessibilityState={{ selected: !!k.on, disabled: off }}
                disabled={off}
                onPress={() => {
                  tap();
                  k.press();
                }}
                style={pressDim({ flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: k.on ? c.accent : c.fill, opacity: off ? dim.disabled : 1 })}
              >
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: k.on ? c.onAccent : k.danger ? c.danger : c.ink, fontSize: size.small, fontWeight: weight.bold }}>
                  {k.t}
                </Text>
              </Pressable>
            );
          })}
          {/* The last row is shorter: the empty space keeps its keys as wide as the others. */}
          {Array.from({ length: 6 - row.length }, (_, n) => (
            <View key={`gap${n}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}
