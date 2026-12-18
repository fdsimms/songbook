import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chordNameOf, diagramOf, fretsProblem, fretsText, parseFrets, soundedText, standardShape, tapFret, tapString, MOST_SPAN, type Frets, type ScrapChord } from '../core/scrapPlay';
import { MOST_FRET } from '../core/tab';
import { STRING_COUNT, noteName, tuningOf, type Tuning } from '../core/tuning';
import { Button, Field, NudgeRow, Segmented, tap } from './kit';
import { SheetHeader } from './SheetHeader';
import { SheetModal } from './SheetModal';
import { Diagram } from './song/ChordDiagramCard';
import { size, space, useColors, weight } from './theme';

const CELL = 44;
const DOT = 30;
/** The nut's thickness, as the diagram draws it. */
const NUT = 4;
const NONE: Frets = Array.from({ length: STRING_COUNT }, () => null);

/**
 * Writing down one chord of a scrap as the fret held on each string, two ways that edit the same six
 * frets: typing them ("x00230", the way a guitarist writes a chord) and tapping them on a small fretboard.
 * Switching keeps what's there. The diagram is the one a song draws. Frets count from the capo, as the
 * chord sheet's shapes do, and "Standard shape" fills in the fingering the app already has for the name.
 */
export function ScrapChordSheet({ chord, tuning, capo, onSave, onDelete, onClose }: { chord: ScrapChord | null; tuning: Tuning | undefined; capo: number; onSave: (chord: ScrapChord) => void; onDelete?: () => void; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const open = tuningOf(tuning);
  const [name, setName] = useState(chord?.name ?? '');
  const [text, setText] = useState(chord ? fretsText(chord.frets) : '');
  const [mode, setMode] = useState<'type' | 'tap'>('type');
  const [refused, setRefused] = useState<string | null>(null);
  const parsed = parseFrets(text);
  const frets = 'frets' in parsed ? parsed.frets : null;
  const problem = 'problem' in parsed ? parsed.problem : fretsProblem(parsed.frets);
  const [base, setBase] = useState(frets ? diagramOf(frets).baseFret : 1);

  const change = (next: Frets) => {
    setText(fretsText(next));
    setRefused(null);
  };
  function fill() {
    const shape = standardShape(name, capo, open);
    if ('problem' in shape) return setRefused(shape.problem);
    change(shape.frets);
    setBase(diagramOf(shape.frets).baseFret);
  }
  function done() {
    const nameOk = chordNameOf(name);
    if (!nameOk) return setRefused('Name the chord, e.g. Dsus2.');
    if (!frets) return setRefused(problem ?? 'Write the frets first, e.g. x00230.');
    if (problem) return setRefused(problem);
    onSave({ name: nameOk, frets });
  }
  const shown = frets && !fretsProblem(frets) ? frets : null;
  const stringNames = open.map((n) => noteName(n));

  return (
    <SheetModal visible onClose={onClose}>
      <SheetHeader title={chord ? 'Change chord' : 'New chord'} onCancel={onClose} onDone={done} />
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg }}>
        <Field label="Name" value={name} onChangeText={(t) => { setName(t); setRefused(null); }} placeholder="e.g. Dsus2" autoCapitalize="none" autoCorrect={false} />
        <Segmented
          options={[
            { value: 'type', label: 'Type the frets' },
            { value: 'tap', label: 'Tap the fretboard' },
          ]}
          value={mode}
          onChange={setMode}
        />
        {mode === 'type' ? (
          <Field label="Frets, lowest string first" value={text} onChangeText={(t) => { setText(t); setRefused(null); }} placeholder="e.g. x00230" autoCapitalize="none" autoCorrect={false} />
        ) : (
          <View style={{ gap: space.sm }}>
            <NudgeRow
              inline
              label="Shows frets from"
              value={`Fret ${base}`}
              buttons={[
                { title: '\u2212', label: 'Show lower frets', onPress: () => setBase(Math.max(1, base - 1)) },
                { title: '+', label: 'Show higher frets', onPress: () => setBase(Math.min(MOST_FRET - MOST_SPAN + 1, base + 1)) },
              ]}
            />
            <TapBoard frets={frets ?? NONE} base={base} names={stringNames} onString={(s) => change(tapString(frets ?? NONE, s))} onFret={(s, f) => change(tapFret(frets ?? NONE, s, f))} />
            <Text style={{ color: c.inkFaint, fontSize: size.small }}>Tap a spot to put a finger there, and tap it again to lift it. Tap above a string to switch it between open and not played.</Text>
          </View>
        )}
        {problem ? <Text style={{ color: c.danger, fontSize: size.small }}>{problem}</Text> : null}
        {shown ? (
          <View style={{ alignItems: 'center', gap: space.xs }}>
            <Diagram diagram={diagramOf(shown)} label={`${name || 'Chord'}: ${shown.map((f) => (f === null ? 'not played' : f === 0 ? 'open' : `fret ${f}`)).join(', ')}, lowest string first`} />
            <Text style={{ color: c.inkSoft, fontSize: size.small }}>Sounds {soundedText(shown, open, capo)}</Text>
            {capo > 0 ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>Frets count from the capo.</Text> : null}
          </View>
        ) : null}
        <View style={{ gap: space.xs }}>
          <Button title={`Standard shape${name.trim() ? ` for ${chordNameOf(name)}` : ''}`} onPress={fill} />
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>Fills in the fingering the app draws for this chord in this tuning and capo, where it has one.</Text>
        </View>
        {refused ? <Text style={{ color: c.danger, fontSize: size.small }}>{refused}</Text> : null}
        {onDelete ? <Button title="Delete chord" icon="trash" kind="danger" onPress={onDelete} /> : null}
      </ScrollView>
    </SheetModal>
  );
}

/** Six strings, lowest on the left, and `MOST_SPAN` frets from `base`: a tap puts a finger on a fret, a tap above a string opens or mutes it. */
function TapBoard({ frets, base, names, onString, onFret }: { frets: Frets; base: number; names: string[]; onString: (string: number) => void; onFret: (string: number, fret: number) => void }) {
  const c = useColors();
  return (
    <View style={{ alignSelf: 'center', gap: space.xs }}>
      <View style={{ flexDirection: 'row' }}>
        {frets.map((f, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={`String ${STRING_COUNT - i}, ${names[i]}: ${f === null ? 'not played' : f === 0 ? 'open' : `fret ${f}`}`}
            onPress={() => {
              tap();
              onString(i);
            }}
            style={{ width: CELL, height: 32, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: c.inkSoft, fontSize: size.body, fontWeight: weight.bold }}>{f === null ? '×' : f === 0 ? '○' : ''}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ borderTopWidth: base === 1 ? NUT : 1, borderTopColor: c.ink }}>
        {Array.from({ length: MOST_SPAN }, (_, r) => (
          <View key={r} style={{ flexDirection: 'row' }}>
            {frets.map((f, i) => (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`String ${STRING_COUNT - i}, fret ${base + r}`}
                accessibilityState={{ selected: f === base + r }}
                onPress={() => {
                  tap();
                  onFret(i, base + r);
                }}
                style={{ width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: c.border }}
              >
                <View style={{ position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: c.inkFaint }} />
                {f === base + r ? <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: c.accent }} /> : null}
              </Pressable>
            ))}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {names.map((n, i) => (
          <Text key={i} style={{ width: CELL, textAlign: 'center', color: c.inkFaint, fontSize: size.small }}>
            {n}
          </Text>
        ))}
      </View>
    </View>
  );
}
