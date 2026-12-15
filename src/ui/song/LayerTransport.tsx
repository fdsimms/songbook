import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { barBeat, formatTenths, stepPlayhead } from '../../core/timeline';
import type { Section, Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { Icon, IconButton, Stepper } from '../kit';
import { radius, size, space, tabular, useColors, weight } from '../theme';
import { ABButton, HearingReference } from './ComparePanel';
import { MixMeter } from './LayerMeters';
import { Scrubber } from './Scrubber';
import { Meter } from './TakesPane';

/** The transport bar's two lines that change with play and stop keep this height, so the bar stays put. */
const BAR_SUBLINE = 16;
const BAR_STATUS = 22;
/** Taller while the step buttons share that line, still the same whether it plays or stops. */
const BAR_STATUS_STEPS = 34;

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
 * The transport: back to the start, the clock, the metronome, Play and Record, and what a recording
 * goes onto. On Layers it also has the scrubber; on the Lyrics tab (`compact`) it's the same bar without
 * it, so a song can be played and recorded from the words.
 */
export function LayerTransport({
  song,
  transport,
  bottom,
  armedName,
  loop,
  onEndLoop,
  onBackToStart,
  metronome,
  onMetronome,
  onRecord,
  compact,
}: {
  song: Song;
  transport: Transport;
  bottom: number;
  armedName: string;
  loop: Section | null;
  onEndLoop: () => void;
  /** Called when Back to the start is tapped, to bring the screen's own scroll back to the start too. */
  onBackToStart: () => void;
  metronome: boolean;
  onMetronome: () => void;
  onRecord: () => void;
  /** Leaves out the scrubber, for the Lyrics tab. */
  compact?: boolean;
}) {
  const c = useColors();
  const running = transport.mode !== 'stopped';
  const recording = transport.mode === 'recording';
  const counting = transport.countingIn;
  // A take playing on its own (from the Takes tab) has its own clock.
  const position = transport.playingTakeId ? transport.takePosition : transport.position;
  const bb = transport.playingTakeId ? null : barBeat(position, song.bpm, song.beatsPerBar);
  // Buttons to move the playhead a beat or a bar along the grid: on Layers, with a tempo, while stopped or
  // while the song plays (not round a loop, which a jump would let go), where it goes on from there.
  const steps = !compact && !!song.bpm;
  const stepper = steps && canStepPlayhead(transport) ? (
    <Stepper
      compact
      buttons={[
        { title: '«', label: 'Playhead back a bar', onPress: () => stepBy(-1, 'bar') },
        { title: '‹', label: 'Playhead back a beat', onPress: () => stepBy(-1, 'beat') },
        { title: '›', label: 'Playhead forward a beat', onPress: () => stepBy(1, 'beat') },
        { title: '»', label: 'Playhead forward a bar', onPress: () => stepBy(1, 'bar') },
      ]}
    />
  ) : null;
  const stepBy = (direction: 1 | -1, unit: 'beat' | 'bar') => stepPlayheadBy(transport, song, direction, unit);
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(bottom, space.sm), gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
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
        <View style={{ flex: 1 }}>
          <Text style={{ color: recording ? c.record : c.ink, fontSize: 22, fontWeight: weight.semibold, ...tabular }}>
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
          icon={running && !recording ? 'stop.fill' : 'play.fill'}
          label={running && !recording ? 'Stop' : 'Play'}
          color={c.onAccent}
          background={c.accent}
          diameter={48}
          disabled={recording}
          onPress={() => (running ? void transport.stop() : void transport.playSong(undefined, loop))}
          fallback={running ? '■' : '▶'}
        />
        <IconButton
          icon={recording ? 'stop.fill' : 'record.circle.fill'}
          label={recording ? 'Stop recording' : `Record on ${armedName}`}
          color={recording ? c.onRecord : c.record}
          background={recording ? c.record : c.recordSoft}
          diameter={48}
          disabled={running && !recording}
          onPress={() => (recording ? void transport.stop() : onRecord())}
          fallback={recording ? '■' : '●'}
        />
      </View>
      {compact ? null : <Scrubber song={song} transport={transport} />}
      {/* The meter while it plays and the "Records on" line while it's stopped take the same height, so the bar
          doesn't jump when playback starts or stops. */}
      <View style={{ minHeight: steps ? BAR_STATUS_STEPS : BAR_STATUS, justifyContent: 'center' }}>
        {recording ? (
          <Meter level={transport.level} tooLoud={transport.tooLoud} inputs={transport.inputMeters} />
        ) : running ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <MixMeter />
            </View>
            {stepper}
          </View>
        ) : null}
        <HearingReference song={song} transport={transport} />
        {!running ? (
          // Wraps, so a long line, the Looping chip and the stepper never squeeze "Records on a new track" into a narrow
          // column: the chip and stepper drop to a second line instead.
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.xs, rowGap: space.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, flexGrow: 1, flexShrink: 0 }}>
              <Icon name="record.circle" color={c.record} size={12} fallback="●" />
              <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>Records on {armedName}</Text>
            </View>
            {loop ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Looping ${loop.name}. Tap to stop looping.`}
                onPress={onEndLoop}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: c.accentSoft }}
              >
                <Icon name="repeat" color={c.accent} size={12} fallback="↻" />
                <Text style={{ color: c.accent, fontSize: size.tiny, fontWeight: weight.medium }}>Looping {loop.name}</Text>
                <Icon name="xmark" color={c.inkFaint} size={10} fallback="×" />
              </Pressable>
            ) : null}
            {stepper}
          </View>
        ) : null}
      </View>
    </View>
  );
}
