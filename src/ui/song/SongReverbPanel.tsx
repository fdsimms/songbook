import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { editSong, editTrack } from '../../core/song';
import { reverbLengthLabel } from '../../core/effects';
import { sendOf, songReverbOf, songReverbSummary, songReverbUsed } from '../../core/songReverb';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Card, Icon, Label, PanelHeader } from '../kit';
import { useTermHelp } from '../TermHelp';
import { size, space, useColors, weight } from '../theme';
import { Level } from './EffectParts';
import { MixLaneCell } from './MixLaneCell';
import { lineIsOn, sendLabel } from '../../core/lines';
import { ReverbSpaceControls } from './Effects';

/**
 * The song reverb on Layers (src/core/songReverb.ts): a row under the tracks, beside a lane that says
 * what it is, and the panel the row opens, with its space and how much of each track goes to it.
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
      <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
        Song reverb
      </Text>
    </Pressable>
  );
}

/** Its lane on the timeline: what it is (or that nothing goes to it yet); a tap opens the panel too. */
export function SongReverbLane({ song, width, selected, onPress }: { song: Song; width: number; selected: boolean; onPress: () => void }) {
  const c = useColors();
  const used = songReverbUsed(song);
  return (
    <MixLaneCell label="Song reverb" width={width} selected={selected} onPress={onPress}>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{songReverbSummary(song)}</Text>
      {used ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>{reverbLengthLabel(songReverbOf(song).length)}</Text> : null}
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
      <Body soft>One reverb the tracks share, so they sound like they're in one room.</Body>
      <ReverbSpaceControls space={room} onChange={(songReverb) => change((s) => editSong(s, { songReverb }, new Date()))} />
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
      <Body soft>A track's own Reverb still works as well, for a part that needs a different space.</Body>
    </Card>
  );
}
