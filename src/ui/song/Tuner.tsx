import { useIsFocused } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { prettyAccidentals } from '../../core/chords';
import { IN_TUNE } from '../../core/tuner';
import { useTuner } from '../../state/useTuner';
import { Body, Card, PanelHeader } from '../kit';
import { radius, size, space, tabular, useColors, weight } from '../theme';

/**
 * A chromatic tuner, for a guitar or a voice before recording (src/core/tuner.ts). It listens only
 * while open, and stops while the song plays or records.
 */
export function TunerPanel({ busy, onDone }: { busy: boolean; onDone: () => void }) {
  const c = useColors();
  // Not while another screen is over this one: it may use the engine, and the tuner starts again on the way back.
  const state = useTuner(useIsFocused(), busy);
  const note = state.kind === 'listening' ? state.note : null;
  const inTune = note ? Math.abs(note.cents) <= IN_TUNE : false;
  const color = !note ? c.inkFaint : inTune ? c.accent : c.ink;
  return (
    <Card style={{ padding: space.lg, gap: space.md, marginHorizontal: space.lg, marginBottom: space.sm }}>
      <PanelHeader kind="Tuner" onClose={onDone} closeLabel="Close the tuner" />
      {state.kind === 'off' ? (
        <Body soft>{state.reason}</Body>
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: space.xs }} accessibilityLiveRegion="polite">
            <Text style={{ color, fontSize: 56, fontWeight: weight.bold, ...tabular }} accessibilityLabel={note ? `${note.name.replace('b', ' flat').replace('#', ' sharp')} ${note.octave}` : 'No note'}>
              {note ? prettyAccidentals(note.name) : '–'}
              {note ? <Text style={{ fontSize: size.heading, color: c.inkSoft }}>{note.octave}</Text> : null}
            </Text>
            <Text style={{ color: inTune ? c.accent : c.inkSoft, fontSize: size.body, fontWeight: weight.medium }}>
              {!note ? 'Play or sing a note' : inTune ? 'In tune' : note.cents < 0 ? `Flat by ${-note.cents} cents` : `Sharp by ${note.cents} cents`}
            </Text>
          </View>
          <Needle cents={note?.cents ?? null} inTune={inTune} />
          {state.frequency ? <Text style={{ alignSelf: 'center', color: c.inkFaint, fontSize: size.small, ...tabular }}>{state.frequency.toFixed(1)} Hz</Text> : null}
        </>
      )}
    </Card>
  );
}

/** Where the pitch sits between half a semitone flat (left) and sharp (right), with the in-tune band marked. */
function Needle({ cents, inTune }: { cents: number | null; inTune: boolean }) {
  const c = useColors();
  // Cents map onto the width as -50 to 50 percent of it either side of the middle.
  const band = IN_TUNE;
  return (
    <View style={{ height: 28, justifyContent: 'center' }} importantForAccessibility="no-hide-descendants">
      <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: c.fill }} />
      <View style={{ position: 'absolute', left: `${50 - band}%`, width: `${band * 2}%`, height: 6, backgroundColor: c.border }} />
      <View style={{ position: 'absolute', left: '50%', width: 2, height: 16, marginLeft: -1, backgroundColor: c.inkFaint }} />
      {cents !== null ? (
        <View
          style={{
            position: 'absolute',
            left: `${50 + cents}%`,
            width: 6,
            height: 28,
            marginLeft: -3,
            borderRadius: radius.pill,
            backgroundColor: inTune ? c.accent : c.ink,
          }}
        />
      ) : null}
    </View>
  );
}
