import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { showChord } from '../../core/chords';
import { songLength } from '../../core/timeline';
import type { Song } from '../../core/types';
import { ballStops, rowRuns, wordsLaneKind, wordsRow, type RowLine, type WordsLaneKind } from '../../core/wordsRow';
import { useApp } from '../../state/AppState';
import { useTextScale } from '../AppFont';
import { pressPosition } from '../kit';
import { size, space, useColors, weight } from '../theme';

/**
 * The song's words and chords along the timeline, under its sections, each where it's sung (src/core/wordsRow.ts).
 * The ball that bounces along them is drawn with the playhead (Playhead.tsx), in the room kept for it at the top.
 */

/** The room at the top of the row that the ball bounces in. */
export const BALL_LANE = 22;
const CHORD_H = 15;
const WORD_H = 18;
const UNDER = 5;

/** About how wide a letter is drawn, as a share of the text's size: the words', and a chord's bolder and mostly capital ones. */
const LETTER = 0.52;
const CHORD_LETTER = 0.68;

export interface WordsLaneShape {
  kind: WordsLaneKind;
  height: number;
  lines: readonly RowLine[];
  /** When the ball lands. */
  stops: readonly number[];
}

/** What the row shows for a song and how tall it is; no height when there's nothing for it or it's hidden (`Settings.wordsLane`). */
export function useWordsLane(song: Song): WordsLaneShape {
  const { settings } = useApp();
  const scale = useTextScale();
  const shown = settings.wordsLane;
  return useMemo(() => {
    const lines = shown ? wordsRow(song) : [];
    const kind = wordsLaneKind(lines, song.bpm, shown);
    const height = kind === 'none' ? 0 : BALL_LANE + (kind === 'words' ? Math.ceil((CHORD_H + WORD_H) * scale) + UNDER : 4);
    return { kind, height, lines, stops: kind === 'none' ? [] : ballStops(song, lines, songLength(song)) };
  }, [song, shown, scale]);
}

/** The row's name, beside it. */
export function WordsLaneHeader({ shape, narrow }: { shape: WordsLaneShape; narrow: boolean }) {
  const c = useColors();
  if (shape.kind === 'none') return null;
  return (
    <View style={{ height: shape.height, borderBottomWidth: 1, borderBottomColor: c.border, justifyContent: 'flex-end', paddingHorizontal: space.smd, paddingBottom: UNDER }}>
      {shape.kind === 'words' ? <Text style={{ color: c.inkSoft, fontSize: size.tiny, lineHeight: WORD_H }}>{narrow ? 'Words' : 'Words and chords'}</Text> : null}
    </View>
  );
}

export function WordsLane({ song, shape, pps, width, onSeek }: { song: Song; shape: WordsLaneShape; pps: number; width: number; /** A tap on the row puts the playhead there, as on a track's lane. */ onSeek: (t: number) => void }) {
  const c = useColors();
  const { settings } = useApp();
  const scale = useTextScale();
  const { lines } = shape;
  const view = settings.chordView;
  const runs = useMemo(
    () =>
      rowRuns(
        lines,
        pps,
        (chord, key) => showChord(chord, view, { ...song, key }),
        (s) => s.length * size.small * LETTER * scale,
        (s) => s.length * size.tiny * CHORD_LETTER * scale,
      ),
    [lines, pps, view, song, scale],
  );
  if (shape.kind === 'none') return null;
  return (
    <Pressable
      accessibilityLabel={shape.kind === 'words' ? 'Words and chords' : 'Bouncing ball'}
      onPress={(e) => onSeek(pressPosition(e).x / pps)}
      style={{ width, height: shape.height, borderBottomWidth: 1, borderBottomColor: c.border }}
    >
      {runs.map((r, i) => (
        <View key={i} pointerEvents="none" style={{ position: 'absolute', left: r.x, bottom: UNDER, width: r.width }}>
          {r.chord ? (
            <Text numberOfLines={1} style={{ color: c.accent, fontSize: size.tiny, lineHeight: CHORD_H, fontWeight: weight.bold }}>
              {r.chord}
            </Text>
          ) : null}
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.small, lineHeight: WORD_H }}>
            {r.text}
          </Text>
        </View>
      ))}
    </Pressable>
  );
}
