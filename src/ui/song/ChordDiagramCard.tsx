import React from 'react';
import { Text, View } from 'react-native';
import { hasDiagram, songChordDiagrams, type ChordDiagram, type NoDiagram } from '../../core/chordShapes';
import type { Tuning } from '../../core/tuning';
import { Body, Button, Card, Label } from '../kit';
import { size, space, useColors, weight } from '../theme';

const STRING_GAP = 18;
const FRET_GAP = 24;
const DOT = 14;

/**
 * One chord's fingering as a diagram: the six strings lowest on the left, an X over a string that isn't
 * played, an O over an open one, a dot for each finger and a bar where one finger lays across the
 * strings. Shapes up the neck say which fret they start at (src/core/chordShapes.ts).
 */
export function Diagram({ diagram, label }: { diagram: ChordDiagram; label: string }) {
  const c = useColors();
  const held = diagram.frets.filter((f): f is number => f !== null && f > 0);
  const rows = Math.max(4, ...held.map((f) => f - diagram.baseFret + 1));
  const width = STRING_GAP * 5;
  const played = diagram.frets.flatMap((f, i) => (f === null ? [] : [i]));
  return (
    <View accessible accessibilityLabel={label} style={{ alignItems: 'center', gap: space.xs }}>
      {/* From the top: the fret number belongs beside the first row, however many rows the shape takes. */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ width: 28, height: FRET_GAP + 16 }}>
          {diagram.baseFret > 1 ? <Text style={{ position: 'absolute', right: space.xs, top: 16 + (FRET_GAP - size.tiny) / 2 - 2, color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.bold }}>{diagram.baseFret}fr</Text> : null}
        </View>
        <View style={{ width: width + DOT, paddingHorizontal: DOT / 2 }}>
          <View style={{ height: 16, flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -DOT / 2 + (DOT - 10) / 2 }}>
            {diagram.frets.map((f, i) => (
              <Text key={i} style={{ width: 10, textAlign: 'center', color: c.inkSoft, fontSize: size.tiny, lineHeight: 14 }}>
                {f === null ? '×' : f === 0 ? '○' : ''}
              </Text>
            ))}
          </View>
          <View style={{ width, height: FRET_GAP * rows }}>
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: diagram.baseFret === 1 ? 4 : 1, backgroundColor: c.ink }} />
            {Array.from({ length: rows }, (_, r) => (
              <View key={r} style={{ position: 'absolute', left: 0, right: 0, top: FRET_GAP * (r + 1), height: 1, backgroundColor: c.border }} />
            ))}
            {diagram.frets.map((_, i) => (
              <View key={i} style={{ position: 'absolute', top: 0, bottom: 0, left: STRING_GAP * i, width: 1, backgroundColor: c.inkFaint }} />
            ))}
            {diagram.barre !== null && played.length > 0 ? (
              <View
                style={{
                  position: 'absolute',
                  top: FRET_GAP * (diagram.barre - diagram.baseFret) + (FRET_GAP - DOT) / 2,
                  left: STRING_GAP * played[0] - DOT / 2,
                  width: STRING_GAP * (5 - played[0]) + DOT,
                  height: DOT,
                  borderRadius: DOT / 2,
                  backgroundColor: c.accent,
                }}
              />
            ) : null}
            {diagram.frets.map((f, i) =>
              f !== null && f > 0 && f !== diagram.barre ? (
                <View key={i} style={{ position: 'absolute', top: FRET_GAP * (f - diagram.baseFret) + (FRET_GAP - DOT) / 2, left: STRING_GAP * i - DOT / 2, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: c.accent }} />
              ) : null,
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

function Result({ title, name, result }: { title: string; name: string; result: ChordDiagram | NoDiagram }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs, alignItems: 'center', minWidth: 140 }}>
      <Label>{title}</Label>
      <Text style={{ color: c.chord, fontSize: size.body, fontWeight: weight.bold }}>{name}</Text>
      {hasDiagram(result) ? (
        <Diagram diagram={result} label={`${name}: ${result.frets.map((f) => (f === null ? 'not played' : f === 0 ? 'open' : `fret ${f}`)).join(', ')}, lowest string first`} />
      ) : (
        <View style={{ gap: space.xs }}>
          <Body>No diagram for this chord yet.</Body>
          <Body soft>Why: {result.reason}.</Body>
        </View>
      )}
    </View>
  );
}

/**
 * Under a line in the chord sheet, opened by tapping a chord: how to play it. With a capo, the shape
 * the fingers make comes first ("Play this, capo 2", fingered from the capo) and the chord as written
 * sits beside it (`songChordDiagrams`). Tuned down with no capo, only the shape is shown, since the
 * chord as written is held with the same fingers.
 */
export function ChordDiagramCard({ chord, capo, tuning, onDone }: { chord: string; capo: number; tuning: Tuning; onDone: () => void }) {
  const shown = songChordDiagrams(chord, capo, tuning);
  return (
    <Card style={{ padding: space.md, gap: space.md, marginVertical: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Button title="Done" kind="ghost" onPress={onDone} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: space.lg }}>
        {shown.capo && shown.capo.fret === 0 ? (
          // Tuned down with no capo: the standard shape the fingers make is all there is to show.
          <Result title="Play this shape" name={shown.capo.shape} result={shown.capo.diagram} />
        ) : shown.capo ? (
          <>
            <Result title={`Play this, capo ${shown.capo.fret}`} name={shown.capo.shape} result={shown.capo.diagram} />
            <Result title="Chord as written" name={shown.chord} result={shown.diagram} />
          </>
        ) : (
          <Result title="Play this" name={shown.chord} result={shown.diagram} />
        )}
      </View>
    </Card>
  );
}
