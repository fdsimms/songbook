import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { lanesOf } from '../../core/comp';
import { applySuggestedComp, suggestedLines } from '../../core/compSuggest';
import { newId } from '../../core/id';
import { jobTitle } from '../../core/jobs';
import type { Song, Track } from '../../core/types';
import { suggestCompOn, suggestingOn } from '../../state/compSuggest';
import { stopJob, useJobs } from '../../state/jobs';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button } from '../kit';
import { useNoteHelp } from '../TermHelp';
import { space, useColors } from '../theme';

/** `clips` is the track's clips once the comp was written: the lines stay only until they change (Undo, a drag). */
type Shown = { kind: 'idle' } | { kind: 'done'; lines: string[]; clips: Track['clips'] | null; changed: boolean } | { kind: 'failed'; reason: string };

/**
 * Suggest a comp, under a track's takes in its panel (src/core/compSuggest.ts decides what): picks the
 * take that plays in each phrase and writes it as a drag across the lanes would, so Undo puts back what
 * played before and any part can be changed on the lanes. Left out for a track with one lane.
 */
export function SuggestComp({ song, track, change, disabled, storage }: { song: Song; track: Track; change: Change; disabled: boolean; storage: Storage | null }) {
  const c = useColors();
  const [shown, setShown] = useState<Shown>({ kind: 'idle' });
  const live = useRef(true);
  const help = useNoteHelp('Suggest a comp', "Picks the take most in tune and in time for each phrase, and leaves out a take where it's too loud. Listen to it as a start, and drag across a lane to change any part.");
  useEffect(
    () => () => {
      // Closing the panel doesn't stop the work: the comp is still written when it's done, to the song as
      // it is then. Only Stop cancels.
      live.current = false;
    },
    [],
  );
  const jobs = useJobs();
  const jobId = suggestingOn(song.id, track.id);
  const running = jobs.find((j) => j.id === jobId && j.state === 'running') ?? null;
  const lanes = lanesOf(song, track);
  if (!storage || lanes.length < 2) return null;

  async function suggest() {
    if (!storage) return;
    setShown({ kind: 'idle' });
    const result = await suggestCompOn(song, track, storage);
    if ('cancelled' in result) return;
    if (!result.ok) {
      if (live.current) setShown({ kind: 'failed', reason: result.reason });
      return;
    }
    const now = new Date();
    let clips: Track['clips'] | null = null;
    let changed = false;
    change(
      (s) => {
        const next = applySuggestedComp(s, track.id, result.phrases, () => newId(now), now);
        clips = next.tracks.find((t) => t.id === track.id)?.clips ?? null;
        changed = next !== s;
        return next;
      },
      { now: true },
    );
    if (live.current) setShown({ kind: 'done', lines: suggestedLines(song, lanes, result.phrases), clips, changed });
  }

  if (running) {
    return (
      <View style={{ gap: space.sm }}>
        <Button title={jobTitle(running)} icon="wand.and.stars" busy disabled onPress={() => undefined} />
        {running.done !== null ? <Body soft>{Math.round(running.done * 100)}% done</Body> : null}
        <Button title="Stop" kind="ghost" onPress={() => stopJob(running.id)} />
      </View>
    );
  }

  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Button title="Suggest a comp" icon="wand.and.stars" disabled={disabled} onPress={() => void suggest()} style={{ alignSelf: 'flex-start' }} />
        {help.button}
      </View>
      {help.panel}
      {shown.kind === 'done' && shown.clips === track.clips ? (
        <>
          {shown.lines.map((line, i) => (
            <Body key={i} soft={i > 0} style={i === 0 ? { color: c.ink } : undefined}>
              {line}
            </Body>
          ))}
          <Body soft>{shown.changed ? 'Undo puts back what played before.' : 'That is what plays now.'}</Body>
        </>
      ) : shown.kind === 'failed' ? (
        <Body soft>{shown.reason}</Body>
      ) : null}
    </View>
  );
}
