import React from 'react';
import { View } from 'react-native';
import { editSong, editTrack } from '../../core/song';
import { beatUnitOf } from '../../core/timeSignature';
import { songEchoControls } from '../../core/effectControls';
import { effectPicture } from '../../core/effectPictures';
import { DEFAULT_EFFECTS } from '../../core/effects';
import { DEFAULT_SONG_ECHO, echoSendOf, songEchoLevelOf, songEchoOf, songEchoWithLevel } from '../../core/songEcho';
import { lineIsOn, sendLabel } from '../../core/lines';
import type { Song, SongEcho } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Label, PanelBody, PanelHeader } from '../kit';
import { useTermHelp } from '../TermHelp';
import { space, useColors } from '../theme';
import { ControlsCard } from './EffectCard';
import { Level, typedPercent } from './EffectParts';
import { ReturnVolume } from './ReturnVolume';

/**
 * The song echo's panel (src/core/songEcho.ts), opened from its strip in the mixer (Mixer.tsx): its
 * switch, and under it while it's on its time, repeats, tone and volume and how much of each track goes
 * to it. Off keeps them all.
 */

export function SongEchoPanel({ song, change, onDone }: { song: Song; change: Change; onDone: () => void }) {
  const c = useColors();
  const echo = songEchoOf(song);
  const set = (changes: Partial<SongEcho>) => change((s) => editSong(s, { songEcho: { ...songEchoOf(s), ...changes } }, new Date()));
  // A reference (a cover's original recording) never goes into a mix, so it has nothing to send.
  const tracks = song.tracks.filter((t) => !t.reference);
  const help = useTermHelp('songEcho');
  return (
    <PanelBody>
      <PanelHeader kind="Song echo" mark={help.button} onClose={onDone} />
      {help.panel}
      <ControlsCard
        title="Song echo"
        on={echo.on}
        onToggle={(on) => set({ on })}
        saved={echo}
        controlsOf={(e) => songEchoControls(e, DEFAULT_SONG_ECHO, { bpm: song.bpm, beatUnit: beatUnitOf(song) })}
        onChange={set}
        // How much of it is heard is up to each track, so the picture is of a full one.
        picture={(e, w, h) => effectPicture({ ...DEFAULT_EFFECTS, echo: { on: true, amount: 0.8, beats: e.beats, repeats: e.repeats } }, 'echo', w, h)}
        place={{ shape: 'sheet', tone: c.echo }}
      />
      {echo.on ? (
        <>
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
        </>
      ) : null}
    </PanelBody>
  );
}
