import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { jobTitle, runningOnTake } from '../../core/jobs';
import { reverseRefusal, sameStretch, playReversed } from '../../core/reverse';
import { addTake } from '../../core/song';
import type { Clip, Song, Take } from '../../core/types';
import { beginJob, stopJob, useJobs } from '../../state/jobs';
import { makeReversedVersion, reverseUnavailable } from '../../state/reverse';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button } from '../kit';
import { space } from '../theme';

type State = { kind: 'idle' } | { kind: 'made'; take: Take; source: Clip; replaced: boolean } | { kind: 'failed'; reason: string };

/**
 * "Make a reversed version" on the open clip in Layers (src/core/reverse.ts): a new take of the clip's own
 * stretch played backward, added to Takes. "Use in place of this clip" then plays it from the same place
 * on the track, with the fades turned round. Like the other makes, closing the clip doesn't stop the work.
 */
export function ReverseClip({ song, clip, take, storage, change, disabled }: { song: Song; clip: Clip; take: Take; storage: Storage | null; change: Change; disabled: boolean }) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  const running = runningOnTake(useJobs(), song.id, take.id, ['reverse']);
  const refusal = reverseUnavailable() ?? reverseRefusal(clip, take);

  async function make() {
    if (!storage) return;
    const job = beginJob({ kind: 'reverse', songId: song.id, songTitle: song.title, takeId: take.id, target: take.name, tab: 'layers', stoppable: true });
    setState({ kind: 'idle' });
    const result = await makeReversedVersion(song, clip, take, storage, { onProgress: job.progress, cancelled: job.stopped });
    if (result.ok) {
      change((s) => addTake(s, result.take, new Date()), { now: true, history: false });
      job.finish();
    } else if ('cancelled' in result) job.cancel();
    else job.fail(result.reason);
    if (!live.current) return;
    if (result.ok) setState({ kind: 'made', take: result.take, source: clip, replaced: false });
    else if ('cancelled' in result) setState({ kind: 'idle' });
    else setState({ kind: 'failed', reason: result.reason });
  }

  if (running) {
    return (
      <View style={{ gap: space.sm }}>
        <Button title={jobTitle(running)} icon="backward.fill" busy disabled onPress={() => undefined} />
        <Button title="Stop" kind="ghost" onPress={() => stopJob(running.id)} />
      </View>
    );
  }

  return (
    <View style={{ gap: space.xs }}>
      <Button title="Make a reversed version" icon="backward.fill" disabled={!storage || disabled || !!refusal} onPress={() => void make()} />
      {state.kind === 'failed' ? <Body soft>Couldn't make the reversed version. {state.reason}</Body> : null}
      {state.kind === 'made' ? <Body soft>Added {state.take.name} to the takes.</Body> : null}
      {state.kind === 'made' && !state.replaced && sameStretch(clip, state.source) ? (
        <Button
          title="Use in place of this clip"
          icon="square.stack.3d.up"
          onPress={() => {
            const { take: made, source } = state;
            change((s) => playReversed(s, source, made, new Date()), { now: true });
            setState({ ...state, replaced: true });
          }}
        />
      ) : null}
      {state.kind === 'made' && state.replaced ? <Body soft>The clip now plays {state.take.name}.</Body> : null}
    </View>
  );
}
