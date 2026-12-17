import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { addGroup, canJoinGroup, groupOf, groupSpans, groupsOf, setGroup } from '../../core/groups';
import type { Song, Track } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Chips, Icon } from '../kit';
import { radius, size, space, trackColors, useColors, weight } from '../theme';

/**
 * Group tracks on Layers (src/core/groups.ts): which group a track plays through, in its panel; which
 * tracks are in a group, in the group's; and the lane of a group, which shows where its tracks play.
 * The group's own row and panel are a track's (src/ui/song/LayersPane.tsx).
 */

/** Stands for "New group" among the chips: an id never starts with "+". */
const NEW = '+new';

/** A track's group, in its panel: None, each group, or a new one with this track in it. */
export function TrackGroupPicker({ song, track, change, running }: { song: Song; track: Track; change: Change; running: boolean }) {
  const c = useColors();
  if (!canJoinGroup(track)) return null;
  const group = groupOf(song.tracks, track);
  const pick = (id: string) => {
    const now = new Date();
    if (id === NEW) change((s) => addGroup(s, track.id, now).song, { now: true });
    else change((s) => setGroup(s, track.id, id || null, now), { now: true });
  };
  return (
    <View style={{ gap: space.xsm }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Group</Text>
      <Chips
        // Moving into a group that exists is heard while playing; a new group is only wired in at the next Play, so it isn't offered then.
        options={[{ value: '', title: 'None' }, ...groupsOf(song.tracks).map((g) => ({ value: g.id, title: g.name })), ...(running ? [] : [{ value: NEW, title: 'New group' }])]}
        value={group?.id ?? ''}
        onPick={pick}
        label={(name) => (name === 'None' ? 'In no group' : name === 'New group' ? 'Put in a new group' : `Put in ${name}`)}
      />
      <Body soft>{group ? `Plays through ${group.name}: its volume and effects act on this track too.` : 'Plays straight into the mix.'}</Body>
    </View>
  );
}

/** The tracks in a group, in the group's panel: a box for each track that can be in one. */
export function GroupTracks({ song, group, change }: { song: Song; group: Track; change: Change }) {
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
            accessibilityState={{ checked: on }}
            accessibilityLabel={t.name}
            onPress={() => change((s) => setGroup(s, t.id, on ? null : group.id, new Date()), { now: true })}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, opacity: pressed ? 0.6 : 1 })}
          >
            <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkFaint} size={22} fallback={on ? '☑' : '☐'} />
            <View style={{ width: 10, height: 10, borderRadius: radius.xxs, backgroundColor: trackColors[song.tracks.indexOf(t) % trackColors.length] }} />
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

/**
 * A group's lane: since it has no clips of its own, one block over each stretch where its tracks have sound,
 * with a strip along the bottom in each of those tracks' colors. With the group folded (its tracks hidden)
 * this is all of the group that shows.
 */
export function GroupLane({ song, group, pps }: { song: Song; group: Track; pps: number }) {
  const c = useColors();
  return (
    <>
      {groupSpans(song.tracks, group.id).map((span) => (
        <View
          key={span.start}
          pointerEvents="none"
          style={{ position: 'absolute', left: span.start * pps, width: Math.max(2, (span.end - span.start) * pps), top: 4, bottom: 4, borderRadius: radius.xs, borderWidth: 1, borderColor: c.inkFaint, backgroundColor: c.fill, overflow: 'hidden' }}
        >
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny, paddingHorizontal: 6, paddingTop: 2 }}>
            {group.name}
          </Text>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, flexDirection: 'row' }}>
            {span.members.map((id) => (
              <View key={id} style={{ flex: 1, backgroundColor: trackColors[song.tracks.findIndex((t) => t.id === id) % trackColors.length] }} />
            ))}
          </View>
        </View>
      ))}
    </>
  );
}
