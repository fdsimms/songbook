import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { addGroup, canJoinGroup, groupOf, groupsOf, membersOf, setGroup } from '../../core/groups';
import type { Song, Track } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Chips, Icon } from '../kit';
import { size, space, trackColors, useColors, weight } from '../theme';

/**
 * Group tracks on Layers (src/core/groups.ts): which group a track plays through, in its panel; which
 * tracks are in a group, in the group's; and the lane of a group, which shows where its tracks play.
 * The group's own row and panel are a track's (src/ui/song/LayersPane.tsx).
 */

/** Stands for "New group" among the chips: an id never starts with "+". */
const NEW = '+new';

/** A track's group, in its panel: None, each group, or a new one with this track in it. */
export function TrackGroupPicker({ song, track, change, disabled }: { song: Song; track: Track; change: Change; disabled: boolean }) {
  const c = useColors();
  if (!canJoinGroup(track)) return null;
  const group = groupOf(song.tracks, track);
  const pick = (id: string) => {
    const now = new Date();
    if (id === NEW) change((s) => addGroup(s, track.id, now).song, { now: true });
    else change((s) => setGroup(s, track.id, id || null, now), { now: true });
  };
  return (
    <View style={{ gap: space.xs + 2 }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Group</Text>
      <Chips
        options={[{ value: '', title: 'None' }, ...groupsOf(song.tracks).map((g) => ({ value: g.id, title: g.name })), { value: NEW, title: 'New group' }]}
        value={group?.id ?? ''}
        onPick={pick}
        label={(name) => (name === 'None' ? 'In no group' : name === 'New group' ? 'Put in a new group' : `Put in ${name}`)}
        // Not while playing: a new group is only wired in at the next Play.
        disabled={disabled}
      />
      <Body soft>{group ? `Plays through ${group.name}: its volume and effects act on this track too.` : 'Plays straight into the mix.'}</Body>
    </View>
  );
}

/** The tracks in a group, in the group's panel: a box for each track that can be in one. */
export function GroupTracks({ song, group, change, disabled }: { song: Song; group: Track; change: Change; disabled: boolean }) {
  const c = useColors();
  const choices = song.tracks.filter(canJoinGroup);
  return (
    <View style={{ gap: space.xs }}>
      <Body soft>The tracks in it play through its volume and effects, as one sound.</Body>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Tracks in this group</Text>
      {choices.length === 0 ? <Body soft>Add a track first.</Body> : null}
      {choices.map((t) => {
        const own = groupOf(song.tracks, t);
        const on = own?.id === group.id;
        return (
          <Pressable
            key={t.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={t.name}
            disabled={disabled}
            onPress={() => change((s) => setGroup(s, t.id, on ? null : group.id, new Date()), { now: true })}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, opacity: disabled ? 0.4 : pressed ? 0.6 : 1 })}
          >
            <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkFaint} size={22} fallback={on ? '☑' : '☐'} />
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: trackColors[song.tracks.indexOf(t) % trackColors.length] }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.ink, fontSize: size.body }}>{t.name}</Text>
              {own && !on ? <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>In {own.name}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A group's lane: an outline wherever one of its tracks has a clip, since it has none of its own. */
export function GroupLane({ song, group, pps, height }: { song: Song; group: Track; pps: number; height: number }) {
  const c = useColors();
  const clips = membersOf(song.tracks, group.id).flatMap((t) => t.clips);
  return (
    <>
      {clips.map((clip) => (
        <View
          key={clip.id}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: clip.start * pps,
            width: Math.max(2, clip.length * pps),
            top: height * 0.35,
            height: height * 0.3,
            borderRadius: 4,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: c.inkFaint,
          }}
        />
      ))}
    </>
  );
}
