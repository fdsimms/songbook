import React from 'react';
import { View } from 'react-native';
import { editSong, editTrack } from '../../core/song';
import { beatUnitOf } from '../../core/timeSignature';
import { ECHO_BEATS, echoTimeLabel, repeatsReadout, toneReadout } from '../../core/effects';
import { DEFAULT_SONG_ECHO, echoSendOf, songEchoLevelOf, songEchoOf, songEchoWithLevel } from '../../core/songEcho';
import { lineIsOn, sendLabel } from '../../core/lines';
import type { Song, SongEcho } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Card, Label, PanelHeader, Segmented } from '../kit';
import { useTermHelp } from '../TermHelp';
import { space } from '../theme';
import { Effect, Level, SubLabel, typedPercent } from './EffectParts';
import { ReturnVolume } from './ReturnVolume';

/**
 * The song echo's panel (src/core/songEcho.ts), opened from its strip in the mixer (Mixer.tsx): its
 * switch, and under it while it's on its time, repeats, tone and volume and how much of each track goes
 * to it. Off keeps them all.
 */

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
      <Effect title="Song echo" on={echo.on} onToggle={(on) => set({ on })}>
        <View style={{ gap: space.xs }}>
          <SubLabel>Time between echoes</SubLabel>
          <Segmented
            options={ECHO_BEATS.map((b) => ({ value: String(b), label: echoTimeLabel(b, song.bpm, beatUnitOf(song)) }))}
            value={String(echo.beats)}
            onChange={(v) => set({ beats: Number(v) })}
          />
        </View>
        <Level label="Repeats" value={echo.repeats} shown={repeatsReadout} resetTo={DEFAULT_SONG_ECHO.repeats} onDone={(repeats) => set({ repeats })} />
        <Level label="Tone" value={echo.tone} shown={toneReadout} resetTo={DEFAULT_SONG_ECHO.tone} onDone={(tone) => set({ tone })} />
        <ReturnVolume level={songEchoLevelOf(song)} onDone={(level) => change((s) => editSong(s, { songEcho: songEchoWithLevel(s, level) }, new Date()))} />
        <View style={{ gap: space.md }}>
          <Label>How much of each track</Label>
          {tracks.map((t) => (
            <Level
              typed={typedPercent}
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
      </Effect>
    </Card>
  );
}
