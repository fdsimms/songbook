import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { editSong, editTrack } from '../../core/song';
import { reverbLengthLabel } from '../../core/effects';
import { sendOf, songReverbHeard, songReverbOf, songReverbSummary } from '../../core/songReverb';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Card, Icon, Label, PanelHeader } from '../kit';
import { useTermHelp } from '../TermHelp';
import { size, space, useColors, weight } from '../theme';
import { Effect, Level } from './EffectParts';
import { MixLaneCell } from './MixLaneCell';
import { lineIsOn, sendLabel } from '../../core/lines';
import { ReverbSpaceControls } from './Effects';

/**
 * The song reverb on Layers (src/core/songReverb.ts): a row under the tracks, beside a lane that says
 * what it is, and the panel the row opens, with its switch, and under it while it's on its space and
 * how much of each track goes to it. Off keeps them all.
 */

/** The row's height, in the track names and on the timeline alike. */
export const SONG_REVERB_H = 44;

/** The row under the track names: tap it for the panel. */
export function SongReverbHeader({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Song reverb"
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
      <Icon name="dot.radiowaves.left.and.right" size={14} color={c.accent} fallback="~" />
      <Text numberOfLines={2} style={{ flex: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
        Song reverb
      </Text>
    </Pressable>
  );
}

/** Its lane on the timeline: what it is (or that it's off, or that nothing goes to it yet); a tap opens the panel too. */
export function SongReverbLane({ song, width, selected, onPress }: { song: Song; width: number; selected: boolean; onPress: () => void }) {
  const c = useColors();
  const heard = songReverbHeard(song);
  return (
    <MixLaneCell label="Song reverb" width={width} selected={selected} onPress={onPress}>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{songReverbSummary(song)}</Text>
      {heard ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>{reverbLengthLabel(songReverbOf(song).length)}</Text> : null}
    </MixLaneCell>
  );
}

export function SongReverbPanel({ song, change, onDone }: { song: Song; change: Change; onDone: () => void }) {
  const room = songReverbOf(song);
  // A reference (a cover's original recording) never goes into a mix, so it has nothing to send.
  const tracks = song.tracks.filter((t) => !t.reference);
  const help = useTermHelp('songReverb');
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Song reverb" mark={help.button} onClose={onDone} />
      {help.panel}
      <Effect title="Song reverb" on={room.on} onToggle={(on) => change((s) => editSong(s, { songReverb: { ...songReverbOf(s), on } }, new Date()))}>
        <ReverbSpaceControls space={room} onChange={(space) => change((s) => editSong(s, { songReverb: { ...songReverbOf(s), ...space } }, new Date()))} />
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
      </Effect>
    </Card>
  );
}
