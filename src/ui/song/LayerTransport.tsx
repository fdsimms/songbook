import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { barBeat, formatTenths, stepPlayhead } from '../../core/timeline';
import type { Section, Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { Icon, IconButton, Stepper } from '../kit';
import { radius, size, space, tabular, useColors, useSongLayout, weight } from '../theme';
import { ABButton } from './ComparePanel';
import { useMixMeter } from '../../state/meters';
import type { Change } from '../../state/useSong';
import { MeterBar, OverNotice } from './LayerMeters';
import { Scrubber } from './Scrubber';
import { Meter } from './TakesPane';

/** The clock's second line comes and goes with play and stop, so it keeps this height and the bar stays put. */
const BAR_SUBLINE = 16;
/** The scrubber's height (`Slider`), which the level meter takes over while recording so the bar doesn't change size. */
const SCRUBBER_H = 32;
/** What the Lyrics tab's bar (no scrubber) keeps for the mix's level while the song plays. */
const COMPACT_LEVEL_H = 8;
/** The clock's width in the one-row bar, where it no longer takes the room left over: "Count-in" fits at 22 points. */
const ROW_CLOCK_W = 96;

/** What the song is doing that Back to the start can act on: playing the song itself (not a take on its own or the click). */
export function songIsPlaying(transport: Transport): boolean {
  return transport.mode === 'playing' && transport.playingTakeId === null && !transport.clicking;
}

/**
 * Whether the playhead can be stepped a beat or a bar now: while stopped, or while the song plays (not round
 * a loop, which a jump would let go), where it goes on from there. The bar here and a roomy window's status bar both ask.
 */
export function canStepPlayhead(transport: Transport): boolean {
  return transport.mode === 'stopped' || (songIsPlaying(transport) && !transport.looping);
}

/** Moves the playhead a beat or a bar along the grid, playing on from there while the song plays (`canStepPlayhead`). */
export function stepPlayheadBy(transport: Transport, song: Song, direction: 1 | -1, unit: 'beat' | 'bar'): void {
  const to = stepPlayhead(transport.position, song.bpm, song.beatsPerBar, direction, unit);
  if (songIsPlaying(transport) && !transport.looping) void transport.playSong(to);
  else if (transport.mode === 'stopped') transport.setPosition(to);
}

/**
 * The buttons that move the playhead a bar or a beat (`stepPlayheadBy`), for the toolbar above the timeline on
 * Layers (a phone's is in the ruler's corner) and a roomy window's status bar. Nothing without a tempo or while `canStepPlayhead` is false.
 */
export function PlayheadSteps({ song, transport, ruler, beatsOnly }: { song: Song; transport: Transport; /** Short buttons that fit the ruler's corner on a phone, where the toolbar has no room for them. */ ruler?: boolean; /** Leaves out the bar steps, for the corner of Narrow track controls. */ beatsOnly?: boolean }) {
  if (!song.bpm || !canStepPlayhead(transport)) return null;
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

/** The chip that says a section is looping, and ends the loop when tapped. */
export function LoopChip({ loop, onEnd }: { loop: Section; onEnd: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Looping ${loop.name}. Tap to stop looping.`}
      onPress={onEnd}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: c.accentSoft }}
    >
      <Icon name="repeat" color={c.accent} size={12} fallback="↻" />
      <Text style={{ color: c.accent, fontSize: size.tiny, fontWeight: weight.medium }}>Looping {loop.name}</Text>
      <Icon name="xmark" color={c.inkFaint} size={10} fallback="×" />
    </Pressable>
  );
}

/**
 * Switches what the song goes round (a section, the whole mix, or nothing) while it plays, carrying on from the
 * playhead. Stopped, there is nothing to restart: the next Play uses whatever loop is chosen.
 */
export function carryOnWithLoop(transport: Transport, loop: Section | null): void {
  if (songIsPlaying(transport)) void transport.playSong(transport.position, loop, undefined, transport.playingAlone, true);
}

/** Puts the playhead at 0, and starts the song again from there if it is playing. Anything else running leaves it alone. */
export function backToStart(transport: Transport, loop: Section | null): void {
  if (songIsPlaying(transport)) void transport.playSong(0, loop);
  else transport.setPosition(0);
}

/**
 * The transport: back to the start, the clock, the metronome, Play and Record. On Layers it also has the
 * scrubber, which the level meter takes the place of while recording (and a thin one runs along while the
 * song plays); on the Lyrics tab (`compact`) it's the same bar without it, so a song can be played and
 * recorded from the words. What a recording goes onto is on the record button's label and the armed track;
 * the loop chip and the playhead steps are above the timeline (`LoopChip`, `PlayheadSteps`). On a phone turned
 * sideways (`slimBand`) it's one row, the scrubber between the clock and the buttons, so the timeline keeps the height.
 */
export function LayerTransport({
  song,
  transport,
  bottom,
  armedName,
  loop,
  onBackToStart,
  metronome,
  onMetronome,
  onRecord,
  compact,
  change,
}: {
  song: Song;
  transport: Transport;
  bottom: number;
  armedName: string;
  loop: Section | null;
  /** Called when Back to the start is tapped, to bring the screen's own scroll back to the start too. */
  onBackToStart: () => void;
  metronome: boolean;
  onMetronome: () => void;
  onRecord: () => void;
  /** Leaves out the scrubber, for the Lyrics tab. */
  compact?: boolean;
  /** What the notice under the buttons changes in the song when the mix goes over full volume. */
  change: Change;
}) {
  const c = useColors();
  const running = transport.mode !== 'stopped';
  const recording = transport.mode === 'recording';
  const counting = transport.countingIn;
  // A take playing on its own (from the Takes tab) has its own clock.
  const position = transport.playingTakeId ? transport.takePosition : transport.position;
  const bb = transport.playingTakeId ? null : barBeat(position, song.bpm, song.beatsPerBar);
  const mix = useMixMeter();
  const mixLevel = running && !recording ? mix : null;
  const oneRow = useSongLayout().slimBand;
  const big = oneRow ? 40 : 48;
  // The scrubber's line: the mic's level while recording, and the mix's as a thin bar along its foot while the song plays.
  const scrubLine = (
    <View style={{ minHeight: compact ? COMPACT_LEVEL_H : SCRUBBER_H, justifyContent: 'center', ...(oneRow ? { flex: 1 } : null) }}>
      {recording ? (
        <Meter level={transport.level} tooLoud={transport.tooLoud} inputs={transport.inputMeters} />
      ) : compact ? null : (
        <Scrubber song={song} transport={transport} />
      )}
      {mixLevel ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: compact ? 0 : 2, height: 3, borderRadius: 2, backgroundColor: c.fill, overflow: 'hidden' }} accessibilityLabel="Mix level">
          <MeterBar meter={mixLevel.meter} color={c.accent} />
        </View>
      ) : null}
    </View>
  );
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface, paddingHorizontal: space.lg, paddingTop: oneRow ? space.xs : space.sm, paddingBottom: Math.max(bottom, oneRow ? space.xs : space.sm), gap: space.xs }}>
      {/* `space.sm` between the buttons, and a clock that shrinks to fit, so the time stays on one line on a 375-point phone with A/B beside it. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {recording ? (
          <IconButton
            icon={transport.marksMade > 0 ? 'flag.fill' : 'flag'}
            label={transport.marksMade > 0 ? `Mark this moment. ${transport.marksMade} marked so far.` : 'Mark this moment'}
            color={c.accent}
            onPress={transport.mark}
            fallback="⚑"
          />
        ) : (
          <IconButton icon="backward.end.fill" label="Back to the start"
            disabled={running && !songIsPlaying(transport)}
            onPress={() => {
              onBackToStart();
              backToStart(transport, loop);
            }}
            fallback="⏮"
          />
        )}
        <View style={oneRow ? { width: ROW_CLOCK_W } : { flex: 1 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: recording ? c.record : c.ink, fontSize: 22, fontWeight: weight.semibold, ...tabular }}>
            {counting ? 'Count-in' : formatTenths(Math.max(0, position))}
          </Text>
          {/* A fixed height, so the bar doesn't change size when this line comes and goes with play and stop. */}
          <View style={{ minHeight: BAR_SUBLINE }}>
            {transport.looping && transport.pass > 0 ? (
              <Text style={{ color: c.inkSoft, fontSize: size.tiny, ...tabular }}>Pass {transport.pass}</Text>
            ) : bb && !counting ? (
              <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny, ...tabular }}>Bar {bb.replace('.', ', beat ')}</Text>
            ) : null}
          </View>
        </View>
        {oneRow ? scrubLine : null}
        <ABButton song={song} transport={transport} />
        <IconButton
          icon="metronome"
          label={metronome ? 'Turn the metronome off' : 'Turn the metronome on'}
          color={metronome && song.bpm ? c.accent : c.inkFaint}
          background={metronome && song.bpm ? c.accentSoft : undefined}
          onPress={onMetronome}
          fallback="♩"
        />
        <IconButton
          icon={(running && !recording) || transport.stream.playing ? 'stop.fill' : 'play.fill'}
          label={(running && !recording) || transport.stream.playing ? 'Stop' : 'Play'}
          color={c.onAccent}
          background={c.accent}
          diameter={big}
          disabled={recording}
          onPress={() => (running || transport.stream.playing ? void transport.stop() : void transport.playSong(undefined, loop))}
          fallback={running || transport.stream.playing ? '■' : '▶'}
        />
        <IconButton
          icon={recording ? 'stop.fill' : 'record.circle.fill'}
          label={recording ? 'Stop recording' : `Record on ${armedName}`}
          color={recording ? c.onRecord : c.record}
          background={recording ? c.record : c.recordSoft}
          diameter={big}
          disabled={running && !recording}
          onPress={() => (recording ? void transport.stop() : onRecord())}
          fallback={recording ? '■' : '●'}
        />
      </View>
      {oneRow ? null : scrubLine}
      {mixLevel?.wentOver ? <OverNotice song={song} change={change} loudestId={mixLevel.loudestId} /> : null}
    </View>
  );
}
