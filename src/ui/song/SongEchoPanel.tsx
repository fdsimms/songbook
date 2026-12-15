import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { editSong, editTrack } from '../../core/song';
import { beatUnitOf } from '../../core/timeSignature';
import { ECHO_BEATS, echoTimeLabel, reverbToneLabel } from '../../core/effects';
import { DEFAULT_SONG_ECHO, echoSendOf, songEchoOf, songEchoSummary } from '../../core/songEcho';
import { lineIsOn, sendLabel } from '../../core/lines';
import type { Song, SongEcho } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Card, Icon, Label, PanelHeader, Segmented } from '../kit';
import { useTermHelp } from '../TermHelp';
import { size, space, useColors, weight } from '../theme';
import { Level, SubLabel } from './EffectParts';
import { MixLaneCell } from './MixLaneCell';
import { SONG_REVERB_H } from './SongReverbPanel';

/**
 * The song echo on Layers (src/core/songEcho.ts): a row under the song reverb's, beside a lane that
 * says what it is, and the panel the row opens, with its time, repeats and tone and how much of each
 * track goes to it.
 */

/** The row under the track names: tap it for the panel. */
export function SongEchoHeader({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Song echo"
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
      <Icon name="repeat" size={14} color={c.accent} fallback="↻" />
      <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
        Song echo
      </Text>
    </Pressable>
  );
}

/** Its lane on the timeline: the time between echoes (or that nothing goes to it yet); a tap opens the panel too. */
export function SongEchoLane({ song, width, selected, onPress }: { song: Song; width: number; selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <MixLaneCell label="Song echo" width={width} selected={selected} onPress={onPress}>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{songEchoSummary(song)}</Text>
    </MixLaneCell>
  );
}

export function SongEchoPanel({ song, change, onDone }: { song: Song; change: Change; onDone: () => void }) {
  const echo = songEchoOf(song);
  const set = (changes: Partial<SongEcho>) => change((s) => editSong(s, { songEcho: { ...songEchoOf(s), ...changes } }, new Date()));
  // A reference (a cover's original recording) never goes into a mix, so it has nothing to send.
  const tracks = song.tracks.filter((t) => !t.reference);
  const help = useTermHelp('songEcho');
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Song echo" mark={help.button} onClose={onDone} />
      {help.panel}
      <Body soft>One echo the tracks share, so their echoes repeat in time with each other.</Body>
      <View style={{ gap: space.xs }}>
        <SubLabel>Time between echoes</SubLabel>
        <Segmented
          options={ECHO_BEATS.map((b) => ({ value: String(b), label: echoTimeLabel(b, song.bpm, beatUnitOf(song)) }))}
          value={String(echo.beats)}
          onChange={(v) => set({ beats: Number(v) })}
        />
      </View>
      <Level label="Repeats" value={echo.repeats} shown={(v) => (v < 0.15 ? 'One' : v < 0.5 ? 'A few' : 'Many')} resetTo={DEFAULT_SONG_ECHO.repeats} onDone={(repeats) => set({ repeats })} />
      <Level label="Tone" value={echo.tone} shown={reverbToneLabel} resetTo={DEFAULT_SONG_ECHO.tone} onDone={(tone) => set({ tone })} />
      <View style={{ gap: space.md }}>
        <Label>How much of each track</Label>
        {tracks.map((t) => (
          <Level
            key={t.id}
            label={t.name}
            value={echoSendOf(t)}
            // While its echo send line is on, the line sets it (src/core/lines.ts).
            shown={(v) => (lineIsOn(t, 'echoSend') ? 'Follows the line' : sendLabel(v))}
            disabled={lineIsOn(t, 'echoSend')}
            resetTo={0}
            onDone={(v) => change((s) => editTrack(s, t.id, { songEchoSend: v < 0.005 ? 0 : Math.round(v * 100) / 100 }, new Date()))}
          />
        ))}
      </View>
      <Body soft>A track's own Echo still works as well. To push the echo up on one phrase, draw an Echo send line in the track's panel.</Body>
    </Card>
  );
}
