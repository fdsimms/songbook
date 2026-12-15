import React from 'react';
import { View } from 'react-native';
import { editSong, editTrack } from '../../core/song';
import { sendOf, songReverbLevelOf, songReverbOf, songReverbWithLevel, songReverbWithSpace } from '../../core/songReverb';
import { ReturnVolume } from './ReturnVolume';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Card, Label, PanelHeader } from '../kit';
import { useTermHelp } from '../TermHelp';
import { space } from '../theme';
import { Level } from './EffectParts';
import { lineIsOn, sendLabel } from '../../core/lines';
import { ReverbSpaceControls } from './Effects';

/**
 * The song reverb's panel (src/core/songReverb.ts), opened from its strip in the mixer (Mixer.tsx): its
 * space, its volume, and how much of each track goes to it.
 */

export function SongReverbPanel({ song, change, onDone }: { song: Song; change: Change; onDone: () => void }) {
  const room = songReverbOf(song);
  // A reference (a cover's original recording) never goes into a mix, so it has nothing to send.
  const tracks = song.tracks.filter((t) => !t.reference);
  const help = useTermHelp('songReverb');
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Song reverb" mark={help.button} onClose={onDone} />
      {help.panel}
      {/* The panel's controls give a bare space: the level is kept (`songReverbWithSpace`). */}
      <ReverbSpaceControls space={room} onChange={(space) => change((s) => editSong(s, { songReverb: songReverbWithSpace(s, space) }, new Date()))} />
      <ReturnVolume level={songReverbLevelOf(song)} onDone={(level) => change((s) => editSong(s, { songReverb: songReverbWithLevel(s, level) }, new Date()))} />
      <View style={{ gap: space.md }}>
        <Label>How much of each track</Label>
        {tracks.map((t) => (
          <Level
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
    </Card>
  );
}
