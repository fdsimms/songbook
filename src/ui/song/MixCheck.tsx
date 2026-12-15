import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { shortDateTime } from '../../core/dates';
import { flaggedLabel, mixCheckKey, type MixCheckResult, type MixFix } from '../../core/mixCheck';
import type { Settings, Song } from '../../core/types';
import { startMixCheck, stopMixCheck, useMixCheck, type MixCheckState } from '../../state/mixCheck';
import type { Storage } from '../../state/storage';
import { Body, Button, Card, Icon, PanelHeader } from '../kit';
import { checkTerm } from '../../core/termHelp';
import { useTermHelp } from '../TermHelp';
import { radius, size, space, useColors, weight } from '../theme';
import { SONG_REVERB_H } from './SongReverbPanel';
import { MixLaneCell } from './MixLaneCell';

/**
 * Check the mix (src/core/mixCheck.ts, src/state/mixCheck.ts): a row on the Layers tab beside Whole
 * mix, Compare and Mix versions. Its panel lists six checks, each passed or flagged, and a flagged one's
 * button goes to the fix (`onFix`, which LayersPane carries out).
 */

/** Its row beside the track headers. */
export function MixCheckHeader({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Check the mix"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        height: SONG_REVERB_H,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        paddingHorizontal: space.sm,
        backgroundColor: selected ? c.fill : c.accentSoft,
      }}
    >
      <Icon name="checklist" size={14} color={c.accent} fallback="✓" />
      <Text numberOfLines={2} style={{ flex: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
        Check the mix
      </Text>
    </Pressable>
  );
}

/** What the row's lane says about the last check. */
function laneText(state: MixCheckState, song: Song): string {
  if (state.kind === 'checking') return state.step;
  if (state.kind === 'failed') return "Couldn't check";
  if (state.kind === 'done') return state.key === mixCheckKey(song) ? flaggedLabel(state.results) : 'Mix changed since the check';
  return 'Not checked yet';
}

/** Its lane on the timeline: what the last check found; a tap opens the panel too. */
export function MixCheckLane({ song, width, selected, onPress }: { song: Song; width: number; selected: boolean; onPress: () => void }) {
  const c = useColors();
  const state = useMixCheck(song.id);
  return (
    <MixLaneCell label="Check the mix" width={width} selected={selected} onPress={onPress}>
      <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
        {laneText(state, song)}
      </Text>
    </MixLaneCell>
  );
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
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Check the mix" onClose={onDone} />
      {state.kind === 'idle' ? (
        <Body soft>Plays each track and the whole mix through once without sound, then goes through six checks.</Body>
      ) : null}
      {checking ? (
        <View style={{ gap: space.sm }}>
          <Body soft>{state.step}</Body>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: c.fill, overflow: 'hidden' }}>
            <View style={{ height: 6, width: `${Math.round((state.done / state.of) * 100)}%`, backgroundColor: c.switchOn }} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            <Button title="Stop" small onPress={() => stopMixCheck(song.id)} />
          </View>
        </View>
      ) : null}
      {state.kind === 'failed' ? <Body soft>{state.reason}</Body> : null}
      {state.kind === 'done' ? <Results song={song} state={state} onFix={onFix} disabled={disabled} /> : null}
      {checking ? null : (
        <View style={{ flexDirection: 'row' }}>
          <Button
            title={state.kind === 'idle' ? 'Check the mix' : 'Check again'}
            kind={state.kind === 'idle' ? 'primary' : 'secondary'}
            small
            disabled={disabled || !storage}
            onPress={start}
          />
        </View>
      )}
      {disabled && !checking ? <Body soft style={{ fontSize: size.small }}>Stop playback to check the mix.</Body> : null}
    </Card>
  );
}

function Results({ song, state, onFix, disabled }: { song: Song; state: Extract<MixCheckState, { kind: 'done' }>; onFix: (fix: MixFix) => void; disabled: boolean }) {
  const c = useColors();
  const changed = state.key !== mixCheckKey(song);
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
          <Row key={r.kind} result={r} first={i === 0} onFix={onFix} disabled={disabled || changed} />
        ))}
      </View>
    </View>
  );
}

function Row({ result, first, onFix, disabled }: { result: MixCheckResult; first: boolean; onFix: (fix: MixFix) => void; disabled: boolean }) {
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
        {result.fix && result.items ? (
          <View style={{ flexDirection: 'row', marginTop: space.xs }}>
            <Button title={result.fix.label} kind="primary" small disabled={disabled} onPress={() => onFix(result.fix!)} />
          </View>
        ) : null}
        {result.items?.map((item, i) => (
          <View key={i} style={{ gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
            <Body style={{ fontSize: size.small }}>{item.text}</Body>
            {item.fix ? (
              <View style={{ flexDirection: 'row' }}>
                <Button title={item.fix.label} small disabled={disabled} onPress={() => onFix(item.fix!)} />
              </View>
            ) : null}
          </View>
        ))}
        {result.fix && !result.items ? (
          <View style={{ flexDirection: 'row', marginTop: space.xs }}>
            <Button title={result.fix.label} small disabled={disabled} onPress={() => onFix(result.fix!)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
