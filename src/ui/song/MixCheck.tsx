import React from 'react';
import { Text, View } from 'react-native';
import { shortDateTime } from '../../core/dates';
import { applyFix, fixLabel, flaggedLabel, mixCheckKey, undoFix, type MixCheckResult, type MixFix } from '../../core/mixCheck';
import type { Settings, Song } from '../../core/types';
import { acceptMixChange, fixId, startMixCheck, stopMixCheck, useMixCheck, type AppliedFixes, type MixCheckState } from '../../state/mixCheck';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, Icon, PanelHeader } from '../kit';
import { checkTerm } from '../../core/termHelp';
import { useTermHelp } from '../TermHelp';
import { radius, size, space, useColors, weight } from '../theme';
import { FixSlot, type OpenFromCheck } from './MixFixes';

/**
 * Check the mix (src/core/mixCheck.ts, src/state/mixCheck.ts): a button above the mixer's strips beside
 * Compare and Mix versions (Mixer.tsx). Its panel lists six checks, each passed or flagged, and a flagged one's
 * button makes the fix right there (MixFixes.tsx), so the panel stays open. A fix made from the panel leaves the
 * check as it was: it describes the mix as it is, and the other rows' buttons stay usable.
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
  recording,
  change,
  onOpen,
  onDone,
}: {
  song: Song;
  storage: Storage | null;
  settings: Settings;
  /** While the song plays or records: the engine can't render then. */
  disabled: boolean;
  /** While the song records: a fix can't be made then, as the EQ and the mixer can't be changed. */
  recording: boolean;
  change: Change;
  /** Open EQ, Open a track or Open Whole mix on a made fix: the one way out of the panel. */
  onOpen: (target: OpenFromCheck) => void;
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
          <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
            <View style={{ height: 6, width: `${Math.round((state.done / state.of) * 100)}%`, backgroundColor: c.switchOn }} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: space.sm }}>
            <Button title="Stop" small onPress={() => stopMixCheck(song.id)} />
          </View>
        </View>
      ) : null}
      {state.kind === 'failed' ? <Body soft>{state.reason}</Body> : null}
      {state.kind === 'done' ? <Results song={song} state={state} change={change} onOpen={onOpen} disabled={recording} /> : null}
    </Card>
  );
}

function Results({ song, state, change, onOpen, disabled }: { song: Song; state: Extract<MixCheckState, { kind: 'done' }>; change: Change; onOpen: (target: OpenFromCheck) => void; disabled: boolean }) {
  const c = useColors();
  const changed = state.key !== mixCheckKey(song);
  const flagged = state.results.filter((r) => r.flagged).length;
  // A change from a row's own controls leaves the check describing the mix, unless the mix had already changed some other way.
  const edit = (fn: (s: Song) => Song) => {
    change(fn, { now: true });
    if (!changed) acceptMixChange(song.id, mixCheckKey(fn(song)));
  };
  const apply = (fix: MixFix, id: string) => {
    const made = (s: Song) => applyFix(s, fix);
    change(made, { now: true });
    // A pan only shows its slider, so there's nothing to undo. Cutting every track marks each of its findings made too.
    const undo = fix.kind === 'pan' ? null : undoFix(song, fix);
    acceptMixChange(song.id, mixCheckKey(made(song)), (was) => {
      const next = { ...was, [id]: undo };
      if (fix.kind !== 'cuts') return next;
      const items = state.results.find((r) => fixId(r.kind) === id)?.items ?? [];
      items.forEach((_, i) => (next[fixId(id, i)] = null));
      return next;
    });
  };
  const undo = (id: string) => {
    const back = state.applied[id];
    if (!back) return;
    change(back, { now: true });
    acceptMixChange(song.id, mixCheckKey(back(song)), (was) => {
      const next = { ...was };
      delete next[id];
      // Putting every cut back makes each of its findings available again.
      for (const k of Object.keys(next)) if (k.startsWith(`${id}:`)) delete next[k];
      return next;
    });
  };
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <Body soft style={{ fontSize: size.small }}>{`Checked ${shortDateTime(state.at.toISOString()) ?? ''}`.trim()}</Body>
        {changed ? <Body soft style={{ fontSize: size.small }}>The mix has changed since. Check again to see it as it is now.</Body> : null}
        <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{flagged === 0 ? 'Nothing to look at' : `${flagged} of ${state.results.length} to look at`}</Text>
      </View>
      <View>
        {state.results.map((r, i) => (
          <Row key={r.kind} song={song} result={r} first={i === 0} applied={state.applied} disabled={disabled || changed} onApply={apply} onUndo={undo} edit={edit} onOpen={onOpen} />
        ))}
      </View>
    </View>
  );
}

function Row({
  song,
  result,
  first,
  applied,
  disabled,
  onApply,
  onUndo,
  edit,
  onOpen,
}: {
  song: Song;
  result: MixCheckResult;
  first: boolean;
  applied: AppliedFixes;
  disabled: boolean;
  onApply: (fix: MixFix, id: string) => void;
  onUndo: (id: string) => void;
  edit: (fn: (s: Song) => Song) => void;
  onOpen: (target: OpenFromCheck) => void;
}) {
  const c = useColors();
  const note = useTermHelp(checkTerm(result.kind));
  const slot = (fix: MixFix, id: string, primary?: boolean) => (
    <FixSlot fix={{ ...fix, label: fixLabel(fix, song) }} id={id} song={song} applied={applied} disabled={disabled} primary={primary} onApply={onApply} onUndo={onUndo} edit={edit} onOpen={onOpen} />
  );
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
        {result.fix && result.items ? <View style={{ marginTop: space.xs }}>{slot(result.fix, fixId(result.kind), true)}</View> : null}
        {result.items?.map((item, i) => (
          <View key={i} style={{ gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
            <Body style={{ fontSize: size.small }}>{item.text}</Body>
            {item.fix ? slot(item.fix, fixId(result.kind, i)) : null}
          </View>
        ))}
        {result.fix && !result.items ? <View style={{ marginTop: space.xs }}>{slot(result.fix, fixId(result.kind))}</View> : null}
      </View>
    </View>
  );
}
