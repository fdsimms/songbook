import React, { useState } from 'react';
import { HARMONY_ONE_KEY, hasKeyChanges } from '../../core/keyChanges';
import { Text, View } from 'react-native';
import { HARMONY_CHOICES, HARMONY_SCALES, harmonyHint, harmonyKeyLine, harmonyRefusal, songHasKey, type HarmonySettings } from '../../core/harmony';
import { TUNE_KEYS, TUNE_SCALE_LABEL } from '../../core/tune';
import type { Song, Take } from '../../core/types';
import { harmonyUnavailable } from '../../state/harmony';
import type { Storage } from '../../state/storage';
import { Body, Button, Chips, Notice } from '../kit';
import { size, space, useColors, weight } from '../theme';

/**
 * Harmony, under Make a new version on an open take (src/core/harmony.ts): which harmony as six chips, and the key it's
 * counted in as one line, its chips folded away behind Change key, since the song's key is nearly always
 * the one. A song with no key opens them, so the key is picked rather than guessed.
 */
export function HarmonyForm({
  song,
  take,
  storage,
  disabled,
  settings: s,
  onChange,
  onMake,
  onCancel,
}: {
  song: Song;
  take: Take;
  storage: Storage | null;
  disabled: boolean;
  settings: HarmonySettings;
  onChange: (s: HarmonySettings) => void;
  onMake: () => void;
  onCancel: () => void;
}) {
  const c = useColors();
  const [keyOpen, setKeyOpen] = useState(!songHasKey(song.key));
  const refusal = harmonyUnavailable() ?? harmonyRefusal(take);
  const picked = `${s.interval}-${s.direction}`;
  return (
    <View style={{ gap: space.md }}>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Harmony</Text>
      <Body soft>Sings {take.name} again a third, a fifth or an octave away, in the song's key, as a new take.</Body>
      <Chips
        wrap
        options={HARMONY_CHOICES.map((h) => ({ value: `${h.interval}-${h.direction}`, title: h.label }))}
        value={picked}
        onPick={(v) => {
          const h = HARMONY_CHOICES.find((x) => `${x.interval}-${x.direction}` === v)!;
          onChange({ ...s, interval: h.interval, direction: h.direction });
        }}
        label={(l) => l}
      />
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
          <Body style={{ flexShrink: 1 }}>{harmonyKeyLine(s, song.key)}</Body>
          <Button title={keyOpen ? 'Done' : 'Change key'} small onPress={() => setKeyOpen(!keyOpen)} />
        </View>
        {!songHasKey(song.key) ? <Body soft>The song has no key set. Pick the key it's in.</Body> : null}
        {hasKeyChanges(song.lyrics) ? <Body soft>{HARMONY_ONE_KEY}</Body> : null}
        {keyOpen ? (
          <>
            <Chips options={TUNE_KEYS.map((k, i) => ({ value: i, title: k }))} value={s.tonic} onPick={(tonic) => onChange({ ...s, tonic })} label={(k) => `Key of ${k}`} />
            <Chips options={HARMONY_SCALES.map((v) => ({ value: v, title: TUNE_SCALE_LABEL[v] }))} value={s.scale} onPick={(scale) => onChange({ ...s, scale })} label={(l) => l} />
          </>
        ) : null}
      </View>
      <Body soft>{harmonyHint(s)}</Body>
      {refusal ? <Notice text={refusal} /> : null}
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button title="Make the harmony" icon="music.quarternote.3" kind="primary" disabled={!!refusal || !storage || disabled} onPress={onMake} />
          <Button title="Cancel" kind="ghost" onPress={onCancel} />
        </View>
        <Body soft>The original take is kept.</Body>
      </View>
    </View>
  );
}
