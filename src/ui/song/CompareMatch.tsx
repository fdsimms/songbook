import React, { useState } from 'react';
import { View } from 'react-native';
import { MATCH_AMOUNT_LABEL, MATCH_AMOUNTS, MATCH_LEAST_SECONDS, matchBands, matchedLabel, withMatch, type MatchAmount } from '../../core/matchEq';
import { editSong } from '../../core/song';
import type { Spectrum } from '../../core/spectrum';
import type { Song } from '../../core/types';
import { wholeMixOf } from '../../core/wholeMix';
import type { Change } from '../../state/useSong';
import { Body, Button, Label, Segmented } from '../kit';
import { HelpLabel } from './EffectParts';
import { space, useColors } from '../theme';

/** What `useMixAverage` starts again on: the whole mix's EQ, which Match changes. */
export function matchKey(song: Pick<Song, 'wholeMix'>): string {
  return JSON.stringify(wholeMixOf(song).eq);
}

/**
 * Match, at the bottom of Compare (src/core/matchEq.ts): how close to go, and a button that adds a
 * gentle EQ to the whole mix toward the reference, in one edit, so Undo takes it back. The mix's
 * average starts again once it does (`matchKey`), so the panel shows the mix as it now sounds, and Match
 * waits until enough of that has been heard.
 */
export function CompareMatch({
  song,
  change,
  mix,
  mixSeconds,
  reference,
  referenceName,
  disabled,
}: {
  song: Song;
  change: Change;
  /** The mix's average since the whole mix's EQ last changed, and how many seconds of it were heard. */
  mix: Spectrum | null;
  mixSeconds: number;
  reference: Spectrum | null;
  referenceName: string;
  disabled: boolean;
}) {
  const c = useColors();
  const [amount, setAmount] = useState<MatchAmount>('half');
  // What the last Match did, and to which EQ, so it's said until the EQ changes again.
  const [done, setDone] = useState<{ key: string; added: number; offered: number } | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const key = matchKey(song);
  const justMatched = done !== null && done.key === key;
  const ready = !!mix && !!reference && mixSeconds >= MATCH_LEAST_SECONDS;

  function match() {
    if (!mix || !reference) return;
    const bands = matchBands(mix, reference, amount);
    const result = withMatch(wholeMixOf(song).eq, bands);
    if (!result.ok) {
      setRefused(result.reason);
      return;
    }
    setRefused(null);
    change((s) => editSong(s, { wholeMix: { ...wholeMixOf(s), eq: result.eq } }, new Date()), { now: true });
    setDone({ key: JSON.stringify(result.eq), added: result.added, offered: bands.length });
  }

  return (
    <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <HelpLabel name="Match" text={`Adds a gentle EQ to the whole mix that moves its balance toward ${referenceName}. Undo takes it back.`}>
        <Label>Match</Label>
      </HelpLabel>
      <Segmented
        options={MATCH_AMOUNTS.map((a) => ({ value: a, label: MATCH_AMOUNT_LABEL[a] }))}
        value={amount}
        onChange={(a) => {
          setAmount(a);
          setRefused(null);
        }}
      />
      <Button title="Match the EQ" icon="wand.and.stars" kind="primary" disabled={disabled || !ready || justMatched} onPress={match} />
      {justMatched ? (
        <>
          <Body>{matchedLabel(done.added, done.offered)}</Body>
          {!ready ? <Body soft>Match is ready again once the mix has played for a few seconds.</Body> : null}
        </>
      ) : refused ? (
        <Body>{refused}</Body>
      ) : null}
      {!justMatched && !ready && mix ? <Body soft>Match is ready once the mix has played for a few seconds.</Body> : null}
    </View>
  );
}
