import React from 'react';
import { View } from 'react-native';
import { reverbSpaceControls } from '../../core/effectControls';
import { effectPicture } from '../../core/effectPictures';
import { DEFAULT_EFFECTS } from '../../core/effects';
import { editSong, editTrack } from '../../core/song';
import { sendOf, songReverbLevelOf, songReverbOf, songReverbWithLevel } from '../../core/songReverb';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Label, PanelBody, PanelHeader } from '../kit';
import { useTermHelp } from '../TermHelp';
import { space, useColors } from '../theme';
import { ControlsCard } from './EffectCard';
import { Level, typedPercent } from './EffectParts';
import { ReturnVolume } from './ReturnVolume';
import { lineIsOn, sendLabel } from '../../core/lines';

/**
 * The song reverb's panel (src/core/songReverb.ts), opened from its strip in the mixer (Mixer.tsx): its
 * switch, and under it while it's on its space, its volume and how much of each track goes to it. Off
 * keeps them all.
 */

export function SongReverbPanel({ song, change, onDone }: { song: Song; change: Change; onDone: () => void }) {
  const c = useColors();
  const room = songReverbOf(song);
  // A reference (a cover's original recording) never goes into a mix, so it has nothing to send.
  const tracks = song.tracks.filter((t) => !t.reference);
  const help = useTermHelp('songReverb');
  return (
    <PanelBody>
      <PanelHeader kind="Song reverb" mark={help.button} onClose={onDone} />
      {help.panel}
      <ControlsCard
        title="Song reverb"
        on={room.on}
        onToggle={(on) => change((s) => editSong(s, { songReverb: { ...songReverbOf(s), on } }, new Date()))}
        saved={{ kind: room.kind, length: room.length, wait: room.wait, tone: room.tone }}
        controlsOf={reverbSpaceControls}
        onChange={(space) => change((s) => editSong(s, { songReverb: { ...songReverbOf(s), ...space } }, new Date()))}
        // How much of it is heard is up to each track, so the picture is of a full one.
        picture={(space, w, h) => effectPicture({ ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.7, ...space } }, 'reverb', w, h)}
        place={{ shape: 'sheet', tone: c.reverb }}
      />
      {room.on ? (
        <>
        <ReturnVolume level={songReverbLevelOf(song)} onDone={(level) => change((s) => editSong(s, { songReverb: songReverbWithLevel(s, level) }, new Date()))} />
        <View style={{ gap: space.md }}>
          <Label>How much of each track</Label>
          {tracks.map((t) => (
            <Level
              typed={typedPercent}
              key={t.id}
              label={t.name}
              value={sendOf(t)}
              // While its send line is on, the line sets it (src/core/lines.ts).
              shown={(v) => (lineIsOn(t, 'send') ? 'Follows the line' : sendLabel(v))}
              disabled={lineIsOn(t, 'send')}
              resetTo={0}
              onDone={(v) => change((s) => editTrack(s, t.id, { songReverbSend: v < 0.005 ? 0 : Math.round(v * 100) / 100 }, new Date()))}
            />
          ))}
        </View>
        </>
      ) : null}
    </PanelBody>
  );
}
