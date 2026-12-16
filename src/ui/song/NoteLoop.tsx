import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { failureText } from '../../core/failure';
import { NOTE_LOOP_SIDES, noteTone } from '../../core/notes';
import type { Section } from '../../core/types';
import { playSound } from '../../state/earAudio';
import { trace, useTrace } from '../../state/stopTrace';
import { Body, Button, Chips, Segmented } from '../kit';
import { size, space, useColors } from '../theme';
import type { PluginPlayback } from './Plugins';

/**
 * Hearing the picked note in the Notes editor (NotesEditor.tsx): going round it on a loop, alone or with
 * the other tracks and with as much of the song on each side as the song's `noteLoop` asks
 * (src/core/notes.ts `noteLoop`), and a plain tone at the pitch it's tuned to. A note changed while it
 * loops is tuned again (useTune.ts) and swapped in at the top of the next pass (`swapMadeTakes`).
 */

/** The id of the section the transport goes round for a note's loop, so the editor knows the loop is its own. */
export const NOTE_LOOP_ID = 'notes-editor-note';

/** What the loop says about a change made while it runs: being tuned, then heard from the next pass. */
export type LoopChange = 'tuning' | 'ready' | null;

/**
 * Keeps a running note loop on `wanted`: started again when the note, its timing, how much goes round it
 * or who's heard changes, and stopped when there's no note to loop or the editor closes.
 */
export function useNoteLoop({ open, playback, wanted, alone, tuning }: { open: boolean; playback: PluginPlayback; wanted: Section | null; alone: string | null; tuning: boolean }) {
  const now = useRef(playback);
  now.current = playback;
  const running = playback.looping?.section.id === NOTE_LOOP_ID ? playback.looping : null;
  const looping = running !== null;

  // Every track mounts its own closed editor, and they all share NOTE_LOOP_ID: a closed one that never
  // opened must not stop a loop another editor started.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!running) return;
    if (!open && !wasOpen.current) return;
    wasOpen.current = open;
    if (!open || !wanted) {
      trace(`editor stops the loop: open=${open} wanted=${!!wanted}`);
      return now.current.stop();
    }
    const same = Math.abs(running.section.start - wanted.start) < 1e-3 && Math.abs(running.section.end - wanted.end) < 1e-3 && running.alone === alone;
    if (!same) {
      trace(`editor restarts the loop: ${running.section.start}-${running.section.end} vs ${wanted.start}-${wanted.end}, ${running.alone} vs ${alone}`);
      now.current.loop(wanted, alone);
    }
    // Only where the loop is and who's heard, not every render of the editor.
  }, [open, looping, wanted?.start, wanted?.end, alone]);

  // A change tuned while the loop goes round: "tuning" while it's made, "ready" once it's placed, until the loop stops.
  const [change, setChange] = useState<LoopChange>(null);
  useEffect(() => {
    if (!looping) return setChange(null);
    if (tuning) setChange('tuning');
    else setChange((c) => (c === 'tuning' ? 'ready' : c));
  }, [looping, tuning]);

  return {
    looping,
    change,
    start: () => wanted && now.current.loop(wanted, alone),
    stop: () => now.current.stop(),
    /** For a new change: what was said about the last one no longer holds. */
    changed: () => setChange((c) => (c === 'ready' ? null : c)),
  };
}

const SIDE_LABEL = (side: number) => (side === 0 ? 'Just the note' : `${side} s`);

/** Loop and Hear for the picked note, how much of the song goes round it, and who's heard. */
export function NoteLoopControls({
  looping,
  canLoop,
  onLoop,
  onStop,
  target,
  name,
  side,
  onSide,
  alone,
  onAlone,
  trackName,
  change,
}: {
  looping: boolean;
  /** Whether a clip plays the note, so there's something to loop. */
  canLoop: boolean;
  onLoop: () => void;
  onStop: () => void;
  /** The pitch the note is tuned to, as a MIDI note. */
  target: number;
  name: (midi: number) => string;
  side: number;
  onSide: (side: number) => void;
  alone: boolean;
  onAlone: (alone: boolean) => void;
  trackName: string;
  change: LoopChange;
}) {
  const c = useColors();
  const stops = useTrace();
  // The note being heard, as it was named when tapped: a move while it plays doesn't change what plays.
  const [hearing, setHearing] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const hearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (hearTimer.current && clearTimeout(hearTimer.current)), []);
  const tone = noteTone(target);
  const hear = async () => {
    setFailed(null);
    setHearing(name(target));
    if (hearTimer.current) clearTimeout(hearTimer.current);
    try {
      // Playing the tone takes the engine, so a loop going round stops first.
      await playSound(tone);
      hearTimer.current = setTimeout(() => setHearing(null), tone.duration * 1000);
    } catch (e) {
      setHearing(null);
      setFailed(failureText(`Couldn't play ${name(target)}.`, e));
    }
  };
  const onSideLabel = side === 0 ? 'Just the note' : `${side} s each side`;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          title={looping ? 'Stop' : 'Loop'}
          icon={looping ? 'stop.fill' : 'repeat'}
          kind={looping ? 'primary' : 'secondary'}
          disabled={!looping && !canLoop}
          accessibilityLabel={looping ? 'Stop looping the note' : 'Loop the note'}
          onPress={looping ? onStop : onLoop}
        />
        <Button
          title={hearing ? `Playing ${hearing}` : `Hear ${name(target)}`}
          icon="speaker.wave.2.fill"
          kind={hearing !== null ? 'primary' : 'secondary'}
          accessibilityLabel={`Hear ${name(target)} as a plain tone`}
          onPress={() => void hear()}
        />
      </View>
      {failed ? <Body soft>{failed}</Body> : null}
      {stops.map((t, i) => (
        <Body key={i} soft style={{ fontSize: size.tiny }}>{t}</Body>
      ))}
      {looping && change === 'tuning' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <ActivityIndicator size="small" color={c.inkSoft} />
          <Body soft style={{ flex: 1, fontSize: size.small }}>Tuning the change. The loop plays it from the next time around.</Body>
        </View>
      ) : looping && change === 'ready' ? (
        <Body soft style={{ fontSize: size.small }}>The loop plays your change from the next time around.</Body>
      ) : null}
      <View style={{ gap: space.xs + 2 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Body soft style={{ fontSize: size.small }}>Before and after the note</Body>
          <Body style={{ fontSize: size.small }}>{onSideLabel}</Body>
        </View>
        <Segmented options={NOTE_LOOP_SIDES.map((s) => ({ value: String(s), label: SIDE_LABEL(s) }))} value={String(side)} onChange={(v) => onSide(Number(v))} />
        <Body soft style={{ fontSize: size.small }}>How much of the song the loop plays on each side of the note. Kept for this song.</Body>
      </View>
      <View style={{ gap: space.xs + 2 }}>
        <Body soft style={{ fontSize: size.small }}>The loop plays</Body>
        <Chips
          options={[
            { value: 1, title: `Only ${trackName}` },
            { value: 0, title: 'With the other tracks' },
          ]}
          value={alone ? 1 : 0}
          onPick={(v) => onAlone(v === 1)}
          label={(t) => `The loop plays ${t === 'With the other tracks' ? 'with the other tracks' : `only ${trackName}`}`}
        />
      </View>
    </View>
  );
}
