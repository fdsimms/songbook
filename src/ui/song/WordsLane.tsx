import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { showChord } from '../../core/chords';
import type { Song } from '../../core/types';
import { ballOf, rowRuns, wordsRow, type Ball, type RowLine } from '../../core/wordsRow';
import { useApp } from '../../state/AppState';
import { useTextScale } from '../AppFont';
import { pressPosition } from '../kit';
import { size, space, useColors, weight } from '../theme';

/**
 * The song's words and chords along the timeline, under its sections, each where it's sung (src/core/wordsRow.ts).
 * A line the app hasn't heard, so only guesses the place of, is in gray. The ball that bounces along the heard ones is
 * drawn with the playhead (Playhead.tsx), in the room kept for it at the top.
 */

/** The room at the top of the row that the ball bounces in, while the song has a line for it to be over. */
export const BALL_LANE = 22;
const CHORD_H = 15;
const WORD_H = 18;
const UNDER = 5;

/** About how wide a letter is drawn, as a share of the text's size: the words', and a chord's bolder and mostly capital ones. */
const LETTER = 0.52;
const CHORD_LETTER = 0.68;

export interface WordsLaneShape {
  /** Whether the song has words that can be placed, so there's a row to show or hide. */
  any: boolean;
  /** 0 when there's no row: no words to place, or it's hidden. */
  height: number;
  lines: readonly RowLine[];
  ball: Ball;
}

const NO_BALL: Ball = { parts: [], stops: [] };

/** The row before the song's words are read, for the Tracks tab's loading shape. */
export const wordsLaneToCome = (textScale: number): WordsLaneShape => ({ any: true, height: rowHeight(NO_BALL, textScale), lines: [], ball: NO_BALL });

const rowHeight = (ball: Ball, textScale: number) => (ball.parts.length > 0 ? BALL_LANE : 0) + Math.ceil((CHORD_H + WORD_H) * textScale) + UNDER;

/** What the row shows for a song and how tall it is; no height when there's nothing for it or it's hidden (`Settings.wordsLane`). */
export function useWordsLane(song: Song): WordsLaneShape {
  const { settings } = useApp();
  const scale = useTextScale();
  const shown = settings.wordsLane;
  const lines = useMemo(() => wordsRow(song), [song]);
  return useMemo(() => {
    const any = lines.length > 0;
    if (!any || !shown) return { any, height: 0, lines: [], ball: NO_BALL };
    const ball = ballOf(song, lines);
    return { any, height: rowHeight(ball, scale), lines, ball };
  }, [song, lines, shown, scale]);
}

/** The row's name, beside it. */
export function WordsLaneHeader({ shape, narrow }: { shape: WordsLaneShape; narrow: boolean }) {
  const c = useColors();
  if (shape.height === 0) return null;
  return (
    <View style={{ height: shape.height, borderBottomWidth: 1, borderBottomColor: c.border, justifyContent: 'flex-end', paddingHorizontal: space.smd, paddingBottom: UNDER }}>
      <Text style={{ color: c.inkSoft, fontSize: size.tiny, lineHeight: WORD_H }}>{narrow ? 'Words' : 'Words and chords'}</Text>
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
  if (shape.height === 0) return null;
  return (
    <Pressable
      accessibilityLabel="Words and chords"
      onPress={(e) => onSeek(pressPosition(e).x / pps)}
      style={{ width, height: shape.height, borderBottomWidth: 1, borderBottomColor: c.border }}
    >
      {runs.map((r, i) => (
        <View key={i} pointerEvents="none" style={{ position: 'absolute', left: r.x, bottom: UNDER, width: r.width }}>
          {r.chord ? (
            <Text numberOfLines={1} style={{ color: r.heard ? c.accent : c.inkSoft, fontSize: size.tiny, lineHeight: CHORD_H, fontWeight: weight.bold }}>
              {r.chord}
            </Text>
          ) : null}
          <Text numberOfLines={1} style={{ color: r.heard ? c.ink : c.inkSoft, fontSize: size.small, lineHeight: WORD_H }}>
            {r.text}
          </Text>
        </View>
      ))}
    </Pressable>
  );
}
