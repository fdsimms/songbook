import React, { useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { loopAfterMove } from '../../core/loop';
import { barBeat, formatTenths, stepPlayhead } from '../../core/timeline';
import type { Section, Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { IconButton, Stepper } from '../kit';
import { fitDigits, tightTransport } from '../../core/layout';
import { NoTextScale, useTextScale } from '../AppFont';
import { size, space, tabular, useColors, useSongLayout, weight } from '../theme';
import { ABButton } from './ComparePanel';
import { useMixMeter } from '../../state/meters';
import type { KeysRecorder } from '../../state/useRecordKeys';
import type { Change } from '../../state/useSong';
import { OtherPlayingLine } from '../OtherPlayingLine';
import { MeterBar, OverNotice } from './LayerMeters';
import { ListeningMark } from './HeardClip';
import { MarkPad } from './MarkPad';
import { Scrubber } from './Scrubber';
import { Meter } from './Meter';
import { useMetronomeButton } from './useMetronomeButton';
import { PlayStopButton, RecordButton } from './TransportButtons';

/** The clock's second line comes and goes with play and stop, so it keeps this height and the bar stays put. */
const BAR_SUBLINE = 16;
/** The scrubber's height (`Slider`), which the level meter takes over while recording so the bar doesn't change size. */
const SCRUBBER_H = 32;
/** What the Lyrics tab's bar (no scrubber) keeps for the mix's level while the song plays. */
const COMPACT_LEVEL_H = 8;
/** The mix's level bar under the scrubber while the song plays, and the room the bar keeps for it (with a gap) so nothing moves when it appears. */
const LEVEL_H = 6;
const LEVEL_GAP = 4;
/** The clock's width in the one-row bar, where it no longer takes the room left over: "Count-in" fits at 22 points. */
const ROW_CLOCK_W = 96;

/** What the song is doing that Back to the start can act on: playing the song itself (not a take on its own or the click). */
export function songIsPlaying(transport: Transport): boolean {
  return transport.mode === 'playing' && transport.playingTakeId === null && !transport.clicking;
}

/** Whether the playhead can be moved now: while stopped, or while the song plays, where it goes on from there. */
export function canMovePlayhead(transport: Transport): boolean {
  return transport.mode === 'stopped' || songIsPlaying(transport);
}

/**
 * Puts the playhead at `to`, playing on from there while the song plays. Going round a loop it goes on round it
 * from inside, and outside it plays straight on (`loopAfterMove`), which turns Loop off (useLoopRange.ts).
 */
export function movePlayhead(transport: Transport, to: number): Promise<void> {
  if (songIsPlaying(transport)) return transport.playSong(to, loopAfterMove(transport.looping, to), undefined, transport.playingAlone, true);
  if (transport.mode === 'stopped') transport.setPosition(to);
  return Promise.resolve();
}

/** Moves the playhead a beat or a bar along the grid (`movePlayhead`). */
export function stepPlayheadBy(transport: Transport, song: Song, direction: 1 | -1, unit: 'beat' | 'bar'): void {
  void movePlayhead(transport, stepPlayhead(transport.position, song, direction, unit));
}

/**
 * The buttons that move the playhead a bar or a beat (`stepPlayheadBy`), for the toolbar above the timeline on
 * Layers (a phone's is in the ruler's corner) and a roomy window's status bar. Nothing without a tempo or while `canMovePlayhead` is false.
 */
export function PlayheadSteps({ song, transport, ruler, beatsOnly }: { song: Song; transport: Transport; /** Short buttons that fit the ruler's corner on a phone, where the toolbar has no room for them. */ ruler?: boolean; /** Leaves out the bar steps, for the corner over a column that doesn't show every control. */ beatsOnly?: boolean }) {
  if (!song.bpm || !canMovePlayhead(transport)) return null;
  const stepBy = (direction: 1 | -1, unit: 'beat' | 'bar') => stepPlayheadBy(transport, song, direction, unit);
  return (
    <Stepper
      compact
      tight={ruler}
      short={ruler}
      buttons={[
        ...(beatsOnly ? [] : [{ title: '«', label: 'Playhead back a bar', onPress: () => stepBy(-1, 'bar') }]),
        { title: '‹', label: 'Playhead back a beat', onPress: () => stepBy(-1, 'beat') },
        { title: '›', label: 'Playhead forward a beat', onPress: () => stepBy(1, 'beat') },
        ...(beatsOnly ? [] : [{ title: '»', label: 'Playhead forward a bar', onPress: () => stepBy(1, 'bar') }]),
      ]}
    />
  );
}

/**
 * Switches what the song goes round (a section, the whole mix, or nothing) while it plays, carrying on from the
 * playhead. Stopped, there is nothing to restart: the next Play uses whatever loop is chosen.
 */
export function carryOnWithLoop(transport: Transport, loop: Section | null): void {
  if (songIsPlaying(transport)) void transport.playSong(transport.position, loop, undefined, transport.playingAlone, true);
}

/**
 * Whether Back to the start has nothing left to do: stopped with the playhead at 0 and the timeline already scrolled
 * to its start (`atStart`; it also scrolls the timeline back, so a scrolled-away timeline keeps it useful). Anything
 * running that isn't the song locks it as well. The bars and the Return key all ask this, so they dim together.
 */
export function backToStartDisabled(transport: Transport, atStart: boolean): boolean {
  if (transport.mode !== 'stopped') return !songIsPlaying(transport);
  return transport.position <= 0 && atStart;
}

/** Puts the playhead at 0, and starts the song again from there if it is playing. Anything else running leaves it alone. */
export function backToStart(transport: Transport, loop: Section | null): void {
  if (songIsPlaying(transport)) void transport.playSong(0, loop);
  else transport.setPosition(0);
}

/**
 * The transport: the clock, then back to the start, the metronome, Play and Record together. On Layers it also has the
 * scrubber, which the level meter takes the place of while recording (and a thin one runs along while the
 * song plays); on the Lyrics tab (`compact`) it's the same bar without it, so a song can be played and
 * recorded from the words. While a Keys track's keyboard is open, Record records that (`keys`). What a recording goes onto is on the record button's label and the armed track;
 * the playhead steps are above the timeline (`PlayheadSteps`). On a phone turned
 * sideways (`slimBand`) it's one row, the scrubber between the clock and the buttons, so the timeline keeps the height.
 */
export function LayerTransport({
  song,
  transport,
  bottom,
  armedName,
  loop,
  onBackToStart,
  timelineAtStart,
  metronome,
  onMetronome,
  onRecord,
  keys,
  compact,
  waiting,
  change,
}: {
  song: Song;
  transport: Transport;
  bottom: number;
  armedName: string;
  loop: Section | null;
  /** Called when Back to the start is tapped, to bring the screen's own scroll back to the start too. */
  onBackToStart: () => void;
  /** The timeline is scrolled to its start (always true where there is none), so Back to the start has nothing to do while the playhead is at 0. */
  timelineAtStart: boolean;
  metronome: boolean;
  onMetronome: () => void;
  onRecord: () => void;
  /** A Keys track's keyboard open over this bar (PlayKeys.tsx): Record records what's played on it, until it's closed. */
  keys: KeysRecorder | null;
  /** Leaves out the scrubber, for the Lyrics tab. */
  compact?: boolean;
  /** The song is still being read (src/ui/skeletons/SongPage.tsx): nothing to play or record onto yet. */
  waiting?: boolean;
  /** What the notice under the buttons changes in the song when the mix goes over full volume. */
  change: Change;
}) {
  const c = useColors();
  const click = useMetronomeButton(song, metronome, onMetronome);
  const running = transport.mode !== 'stopped';
  const recording = transport.mode === 'recording';
  // The microphone's own recording is always Record's to stop, whatever has been opened since.
  const byKeys = recording ? null : keys;
  const keying = !!byKeys?.recording;
  const counting = transport.countingIn;
  // A take playing on its own (from the Takes tab) has its own clock.
  const position = transport.playingTakeId ? transport.takePosition : transport.position;
  const bb = transport.playingTakeId ? null : barBeat(position, song);
  const mix = useMixMeter();
  const mixLevel = running && !recording ? mix : null;
  const oneRow = useSongLayout().slimBand;
  const tight = tightTransport(useWindowDimensions().width);
  const big = oneRow ? 40 : tight ? 44 : 48;
  // The clock is drawn as large as the text size asks, or as the room between the buttons allows, so a time is never cut short.
  const textScale = useTextScale();
  const [clockW, setClockW] = useState(0);
  const time = counting ? 'Count-in' : formatTenths(Math.max(0, position));
  const beat = bb && !counting ? `Bar ${bb.replace('.', ', beat ')}` : null;
  // The scrubber's line: the mic's level while recording, and the mix's as a thin bar along its foot while the song plays.
  const scrubLine = (
    <View style={{ minHeight: compact ? COMPACT_LEVEL_H : SCRUBBER_H, justifyContent: 'center', ...(oneRow ? { flex: 1 } : null), ...(compact || oneRow ? null : { paddingBottom: LEVEL_H + LEVEL_GAP }) }}>
      {recording ? (
        <Meter level={transport.level} tooLoud={transport.tooLoud} inputs={transport.inputMeters} />
      ) : compact ? null : (
        <Scrubber song={song} transport={transport} />
      )}
      {mixLevel ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: compact || oneRow ? 0 : 2, height: LEVEL_H, borderRadius: LEVEL_H / 2, backgroundColor: c.fill, overflow: 'hidden' }} accessibilityLabel="Mix level">
          <MeterBar meter={mixLevel.meter} color={c.level} />
        </View>
      ) : null}
    </View>
  );
  return (
    <>
    <OtherPlayingLine background={c.player} />
    <View style={{ borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.player, paddingHorizontal: tight ? space.md : space.lg, paddingTop: oneRow ? space.xs : space.sm, paddingBottom: Math.max(bottom, oneRow ? space.xs : space.sm), gap: space.xs }}>
      {recording ? <MarkPad transport={transport} /> : null}
      {/* `space.sm` between the buttons, and a clock that shrinks to fit, so the time stays on one line on a 375-point phone with A/B beside it. A narrower one sets them closer still (`tightTransport`). */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tight ? space.xs : space.sm }}>
        <View onLayout={(e) => setClockW(Math.round(e.nativeEvent.layout.width))} style={oneRow ? { width: ROW_CLOCK_W } : { flex: 1 }}>
          <NoTextScale>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: recording || keying ? c.record : c.ink, fontSize: fitDigits(clockW, time.length, (tight ? size.lead : size.clock) * textScale), fontWeight: weight.semibold, ...tabular }}>
            {time}
          </Text>
          {/* A fixed height, so the bar doesn't change size when this line comes and goes with play and stop. */}
          <View style={{ minHeight: BAR_SUBLINE, flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            {transport.looping && transport.pass > 0 ? (
              <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny * textScale, ...tabular }}>Loop {transport.pass}</Text>
            ) : beat ? (
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: c.inkSoft, fontSize: fitDigits(clockW, beat.length, (tight ? size.micro : size.tiny) * textScale), ...tabular }}>{beat}</Text>
            ) : null}
            <ListeningMark transport={transport} scale={textScale} />
          </View>
          </NoTextScale>
        </View>
        {oneRow ? scrubLine : null}
        {/* First of the buttons: it goes while recording, and only the room beside it (the clock, or the one-row bar's scrubber) takes its space, so no button moves. */}
        {recording ? null : (
          <IconButton icon="backward.end.fill" label="Back to the start"
            disabled={backToStartDisabled(transport, timelineAtStart)}
            onPress={() => {
              onBackToStart();
              backToStart(transport, loop);
            }}
            fallback="⏮"
          />
        )}
        <ABButton song={song} transport={transport} />
        <IconButton
          icon="metronome"
          label={click.label}
          // Gray like the transport's other round buttons, its symbol in the accent while it's on (IconButton's `on`), so it never reads as Record.
          on={click.on}
          color={c.inkSoft}
          background={c.fill}
          disabled={waiting}
          onPress={click.onPress}
          fallback="♩"
        />
        <PlayStopButton
          playing={(running && !recording && !keying) || transport.stream.playing}
          starting={transport.starting === 'song'}
          label={(running && !recording && !keying) || transport.stream.playing ? 'Stop' : 'Play'}
          diameter={big}
          disabled={waiting || recording || keying}
          onPress={() => (running || transport.stream.playing ? void transport.stop() : void transport.playSong(undefined, loop))}
        />
        <RecordButton
          recording={recording || keying}
          starting={transport.starting === 'recording'}
          saving={transport.saving}
          label={recording || keying ? 'Stop recording' : byKeys ? 'Record what you play as notes' : `Record on ${armedName}`}
          diameter={big}
          disabled={waiting || (!!byKeys && !keying && !transport.available)}
          onPress={() => (recording ? void transport.stop() : byKeys && keying ? byKeys.stop() : onRecord())}
        />
      </View>
      {oneRow ? null : scrubLine}
      {mixLevel?.wentOver ? <OverNotice song={song} change={change} loudestId={mixLevel.loudestId} /> : null}
    </View>
    </>
  );
}
