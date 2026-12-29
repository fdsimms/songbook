import { useIsFocused } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { HIGHEST_A4, IN_TUNE, LOWEST_A4, nearestString, stringTargets, type StringTarget } from '../../core/tuner';
import { tuningName, tuningOf } from '../../core/tuning';
import { useApp } from '../../state/AppState';
import { useGuitarOn } from '../../state/guitar';
import { useTuner } from '../../state/useTuner';
import { Body, Card, IconButton, OpenSettingsApp, PanelHeader } from '../kit';
import { radius, size, space, stroke, tabular, useColors, weight } from '../theme';

/**
 * A chromatic tuner, for a guitar or a voice before recording (src/core/tuner.ts). It listens only
 * while open, and stops while the song plays or records unless the guitar is on. Under it are the song's guitar tuning as six
 * strings to tune to, the one being played marked, and the reference pitch (A4), kept for this device.
 */
export function TunerPanel({ busy, tuning, onDone }: { busy: boolean; /** The song's `tuning`, as stored. */ tuning: unknown; onDone: () => void }) {
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const a4 = settings.tunerA4;
  // Not while another screen is over this one: it may use the engine, and the tuner starts again on the way back.
  // With the guitar on it hears that and nothing of the song, so it goes on while the song plays.
  const guitar = useGuitarOn();
  const state = useTuner(useIsFocused(), busy && !guitar, a4);
  const note = state.kind === 'listening' ? state.note : null;
  const targets = stringTargets(tuningOf(tuning), a4);
  const nearest = nearestString(state.kind === 'listening' ? state.frequency : null, targets);
  const inTune = note ? Math.abs(note.cents) <= IN_TUNE : false;
  const color = !note ? c.inkFaint : inTune ? c.accent : c.ink;
  return (
    <Card style={{ padding: space.lg, gap: space.md, marginHorizontal: space.lg, marginBottom: space.sm }}>
      <PanelHeader kind="Tuner" onClose={onDone} closeLabel="Close the tuner" />
      {state.kind === 'off' ? (
        <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <Body soft>{state.reason}</Body>
          <OpenSettingsApp text={state.reason} />
        </View>
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: space.xs }} accessibilityLiveRegion="polite">
            <Text style={{ color, fontSize: size.numeral, fontWeight: weight.bold, ...tabular }} accessibilityLabel={note ? `${note.name.replace('b', ' flat').replace('#', ' sharp')} ${note.octave}` : 'No note'}>
              {note ? note.name : '–'}
              {note ? <Text style={{ fontSize: size.heading, color: c.inkSoft }}>{note.octave}</Text> : null}
            </Text>
            <Text style={{ color: inTune ? c.accent : c.inkSoft, fontSize: size.body, fontWeight: weight.medium }}>
              {!note ? 'Play or sing a note' : inTune ? 'In tune' : note.cents < 0 ? `Flat by ${-note.cents} cents` : `Sharp by ${note.cents} cents`}
            </Text>
          </View>
          <Needle cents={note?.cents ?? null} inTune={inTune} />
          {state.frequency ? <Text style={{ alignSelf: 'center', color: c.inkFaint, fontSize: size.small, ...tabular }}>{state.frequency.toFixed(1)} Hz</Text> : null}
          <Strings name={tuningName(tuning)} targets={targets} nearest={nearest} />
        </>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm }}>
        <IconButton icon="minus" label="Lower the reference pitch" color={c.accent} diameter={36} disabled={a4 <= LOWEST_A4} onPress={() => void updateSettings({ tunerA4: a4 - 1 })} fallback="−" />
        <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }} accessibilityLabel={`Reference pitch, A at ${a4} hertz`}>
          A4 = {a4} Hz
        </Text>
        <IconButton icon="plus" label="Raise the reference pitch" color={c.accent} diameter={36} disabled={a4 >= HIGHEST_A4} onPress={() => void updateSettings({ tunerA4: a4 + 1 })} fallback="+" />
      </View>
    </Card>
  );
}

/** Where the pitch sits between half a semitone flat (left) and sharp (right), with the in-tune band marked. */
export function Needle({ cents, inTune }: { cents: number | null; inTune: boolean }) {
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
            marginLeft: -space.xxs,
            borderRadius: radius.pill,
            backgroundColor: inTune ? c.accent : c.ink,
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * The song's tuning as six notes to tune to, lowest string first, the string nearest the note being
 * played outlined, with which way to turn it when it isn't that string's note yet.
 */
function Strings({ name, targets, nearest }: { name: string; targets: StringTarget[]; nearest: { index: number; cents: number } | null }) {
  const c = useColors();
  const on = nearest ? targets[nearest.index] : null;
  const off = nearest && Math.abs(nearest.cents) > IN_TUNE ? nearest.cents : null;
  return (
    <View style={{ gap: space.xs, alignItems: 'center' }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{name}</Text>
      <View style={{ flexDirection: 'row', gap: space.xs }} accessibilityLabel={`Strings, lowest first: ${targets.map((t) => t.name).join(', ')}`}>
        {targets.map((t, i) => {
          const marked = nearest?.index === i;
          return (
            // Marked by an outline, so nothing moves when the string being played changes.
            <View key={i} style={{ minWidth: 36, alignItems: 'center', paddingVertical: space.xs, borderRadius: radius.pill, borderWidth: stroke.ring, borderColor: marked ? c.accent : 'transparent', backgroundColor: c.fill }}>
              <Text style={{ color: marked ? c.accent : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{t.name}</Text>
            </View>
          );
        })}
      </View>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{on && off !== null ? `${off < 0 ? 'Tune up' : 'Tune down'} to ${on.name}${on.octave}` : ' '}</Text>
    </View>
  );
}
