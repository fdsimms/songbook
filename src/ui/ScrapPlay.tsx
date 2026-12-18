import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { capoOf } from '../core/chords';
import { diagramOf, withChord, type ScrapChord, type ScrapPlayChanges } from '../core/scrapPlay';
import type { Scrap } from '../core/scraps';
import { TEMPO_RANGE, typedTempo } from '../core/timeline';
import { Field, Label, NudgeRow, pressDim } from './kit';
import { ScrapChordSheet } from './ScrapChordSheet';
import { Diagram } from './song/ChordDiagramCard';
import { KeyField } from './song/KeyPicker';
import { TuningField } from './song/TuningPicker';
import { radius, size, space, useColors, weight } from './theme';

/**
 * What an open scrap needs to be played again later: the tuning, capo, key and tempo, a note on how it goes,
 * and the chords written down as frets (src/core/scrapPlay.ts). Each part is optional, and starting a song from the
 * scrap carries the tuning, capo, key, tempo and note over. `edit` saves one change at a time on the scrap.
 */
export function ScrapPlay({ scrap, edit }: { scrap: Scrap; edit: (changes: ScrapPlayChanges) => void }) {
  const c = useColors();
  const capo = capoOf(scrap.capo);
  const [tempo, setTempo] = useState(scrap.bpm ? String(scrap.bpm) : '');
  const [tempoProblem, setTempoProblem] = useState<string | null>(null);
  const [howTo, setHowTo] = useState(scrap.howTo ?? '');
  // The chord being written or changed: its place in the list, which is the end for a new one.
  const [writing, setWriting] = useState<number | null>(null);
  const chords = scrap.chords ?? [];

  function saveTempo() {
    if (!tempo.trim()) {
      setTempoProblem(null);
      if (scrap.bpm) edit({ bpm: null });
      return;
    }
    const bpm = typedTempo(tempo, { beatsPerBar: 4 });
    setTempoProblem(bpm === null ? TEMPO_RANGE : null);
    if (bpm !== null && bpm !== scrap.bpm) edit({ bpm });
  }

  return (
    <View style={{ gap: space.md, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>How it's played</Text>
      <TuningField value={scrap.tuning} onChange={(tuning) => edit({ tuning })} />
      <NudgeRow
        inline
        label="Capo"
        value={capo > 0 ? `Fret ${capo}` : 'None'}
        buttons={[
          { title: '\u2212', label: 'Move the capo down a fret', onPress: () => edit({ capo: capo - 1 }) },
          { title: '+', label: 'Move the capo up a fret', onPress: () => edit({ capo: capo + 1 }) },
        ]}
      />
      <KeyField label="Key" value={scrap.key ?? ''} onChange={(key) => edit({ key })} placeholder="None" />
      <View style={{ gap: space.xs }}>
        <Field label="Tempo" optional value={tempo} onChangeText={setTempo} onBlur={saveTempo} placeholder="e.g. 92" keyboardType="number-pad" />
        {tempoProblem ? <Text style={{ color: c.danger, fontSize: size.small }}>{tempoProblem}</Text> : null}
      </View>
      <Field label="How to play it" optional value={howTo} onChangeText={setHowTo} onBlur={() => howTo.trim() !== (scrap.howTo ?? '') && edit({ howTo })} placeholder="e.g. Fingerpicked, thumb on the low string" multiline />
      <View style={{ gap: space.xs }}>
        <Label>Chords (optional)</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {chords.map((chord, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`${chord.name}, change this chord`}
              onPress={() => setWriting(i)}
              style={pressDim({ alignItems: 'center', gap: space.xs, backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: radius.md, padding: space.sm })}
            >
              <Text style={{ color: c.chord, fontSize: size.body, fontWeight: weight.bold }}>{chord.name}</Text>
              <Diagram diagram={diagramOf(chord.frets)} label={chord.name} />
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a chord"
            onPress={() => setWriting(chords.length)}
            style={pressDim({ alignItems: 'center', justifyContent: 'center', minWidth: 96, minHeight: 64, borderColor: c.border, borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.md, padding: space.sm })}
          >
            <Text style={{ color: c.inkSoft, fontSize: size.body }}>+ Add chord</Text>
          </Pressable>
        </ScrollView>
      </View>
      {writing !== null ? (
        <ScrapChordSheet
          chord={chords[writing] ?? null}
          tuning={scrap.tuning}
          capo={capo}
          onClose={() => setWriting(null)}
          onSave={(chord: ScrapChord) => {
            edit({ chords: withChord(chords, writing, chord) });
            setWriting(null);
          }}
          onDelete={chords[writing] ? () => {
            edit({ chords: chords.filter((_, i) => i !== writing) });
            setWriting(null);
          } : undefined}
        />
      ) : null}
    </View>
  );
}

