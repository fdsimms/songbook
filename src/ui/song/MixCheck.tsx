import React from 'react';
import { Text, View } from 'react-native';
import { shortDateTime } from '../../core/dates';
import { flaggedLabel, mixCheckKey, type MixCheckResult, type MixFix } from '../../core/mixCheck';
import type { Settings, Song } from '../../core/types';
import { startMixCheck, stopMixCheck, useMixCheck, type MixCheckState } from '../../state/mixCheck';
import type { Storage } from '../../state/storage';
import { Body, Button, Card, Icon, PanelHeader } from '../kit';
import { checkTerm } from '../../core/termHelp';
import { useTermHelp } from '../TermHelp';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * Check the mix (src/core/mixCheck.ts, src/state/mixCheck.ts): a button above the mixer's strips beside
 * Compare and Mix versions (Mixer.tsx). Its panel lists six checks, each passed or flagged, and a flagged one's
 * button goes to the fix (`onFix`, which LayersPane carries out).
 */

/** What the mixer's Check the mix button says about the last check. */
export function mixCheckSummary(state: MixCheckState, song: Song): string {
  if (state.kind === 'checking') return state.step;
  if (state.kind === 'failed') return "Couldn't check";
  if (state.kind === 'done') return state.key === mixCheckKey(song) ? flaggedLabel(state.results) : 'Mix changed since the check';
  return 'Not checked yet';
}

export function MixCheckPanel({
  song,
  storage,
  settings,
  disabled,
  onFix,
  onDone,
}: {
  song: Song;
  storage: Storage | null;
  settings: Settings;
  /** While the song plays or records: the engine can't render then. */
  disabled: boolean;
  onFix: (fix: MixFix) => void;
  onDone: () => void;
}) {
  const c = useColors();
  const state = useMixCheck(song.id);
  const start = () => storage && void startMixCheck(song, storage, settings);
  const checking = state.kind === 'checking';
  const changed = state.kind === 'done' && state.key !== mixCheckKey(song);
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Check the mix" onClose={onDone} />
      {state.kind === 'idle' ? (
        <Body soft>Plays each track and the whole mix through once without sound, then goes through six checks.</Body>
      ) : null}
      {checking ? null : disabled ? (
        <Body soft style={{ fontSize: size.small }}>Stop playback to check the mix.</Body>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <Button
            title={state.kind === 'idle' ? 'Check the mix' : 'Check again'}
            kind={state.kind === 'idle' || changed ? 'primary' : 'secondary'}
            small
            disabled={!storage}
            onPress={start}
          />
        </View>
      )}
      {checking ? (
        <View style={{ gap: space.sm }}>
          <Body soft>{state.step}</Body>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: c.fill, overflow: 'hidden' }}>
            <View style={{ height: 6, width: `${Math.round((state.done / state.of) * 100)}%`, backgroundColor: c.switchOn }} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: space.sm }}>
            <Button title="Stop" small onPress={() => stopMixCheck(song.id)} />
          </View>
        </View>
      ) : null}
      {state.kind === 'failed' ? <Body soft>{state.reason}</Body> : null}
      {state.kind === 'done' ? <Results state={state} onFix={onFix} canFix={!disabled && !changed} changed={changed} /> : null}
    </Card>
  );
}

/** `canFix` is false while the song plays or the mix has changed since the check: a fix is only offered when it matches the mix as it is. */
function Results({ state, onFix, canFix, changed }: { state: Extract<MixCheckState, { kind: 'done' }>; onFix: (fix: MixFix) => void; canFix: boolean; changed: boolean }) {
  const c = useColors();
  const flagged = state.results.filter((r) => r.flagged).length;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <Body soft style={{ fontSize: size.small }}>{`Checked ${shortDateTime(state.at.toISOString()) ?? ''}`.trim()}</Body>
        {changed ? <Body soft style={{ fontSize: size.small }}>The mix has changed since. Check again to see it as it is now.</Body> : null}
        <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{flagged === 0 ? 'Nothing to look at' : `${flagged} of ${state.results.length} to look at`}</Text>
      </View>
      <View>
        {state.results.map((r, i) => (
          <Row key={r.kind} result={r} first={i === 0} onFix={onFix} canFix={canFix} />
        ))}
      </View>
    </View>
  );
}

function Row({ result, first, onFix, canFix }: { result: MixCheckResult; first: boolean; onFix: (fix: MixFix) => void; canFix: boolean }) {
  const c = useColors();
  const note = useTermHelp(checkTerm(result.kind));
  return (
    <View
      accessible={false}
      style={{ flexDirection: 'row', gap: space.sm, paddingVertical: space.md, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}
    >
      <View
        accessibilityLabel={result.flagged ? 'To look at' : 'Passed'}
        style={{ width: 20, height: 20, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}
      >
        <Icon
          name={result.flagged ? 'exclamationmark.circle.fill' : 'checkmark.circle.fill'}
          size={18}
          color={result.flagged ? c.danger : c.inkFaint}
          fallback={result.flagged ? '!' : '✓'}
        />
      </View>
      <View style={{ flex: 1, gap: space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold, flexShrink: 1 }}>{result.name}</Text>
          {note.button}
        </View>
        {note.panel}
        <Body soft style={{ fontSize: size.small }}>{result.text}</Body>
        {canFix && result.fix && result.items ? (
          <View style={{ flexDirection: 'row', marginTop: space.xs }}>
            <Button title={result.fix.label} kind="primary" small onPress={() => onFix(result.fix!)} />
          </View>
        ) : null}
        {result.items?.map((item, i) => (
          <View key={i} style={{ gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
            <Body style={{ fontSize: size.small }}>{item.text}</Body>
            {canFix && item.fix ? (
              <View style={{ flexDirection: 'row' }}>
                <Button title={item.fix.label} small onPress={() => onFix(item.fix!)} />
              </View>
            ) : null}
          </View>
        ))}
        {canFix && result.fix && !result.items ? (
          <View style={{ flexDirection: 'row', marginTop: space.xs }}>
            <Button title={result.fix.label} small onPress={() => onFix(result.fix!)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
