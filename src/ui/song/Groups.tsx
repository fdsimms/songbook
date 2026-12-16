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
    <View style={{ gap: space.xs + 2 }}>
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

/** A group's lane: a bar for each of its tracks, in that track's color, wherever it has a clip. */
export function GroupLane({ song, group, pps, height }: { song: Song; group: Track; pps: number; height: number }) {
  const c = useColors();
  const members = membersOf(song.tracks, group.id);
  const top = height * 0.18;
  const step = (height * 0.64) / Math.max(1, members.length);
  const bar = Math.min(6, step * 0.6);
  return (
    <>
      {members.flatMap((t, i) =>
        t.clips.map((clip) => (
          <View
            key={clip.id}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: clip.start * pps,
              width: Math.max(2, clip.length * pps),
              top: top + i * step + (step - bar) / 2,
              height: bar,
              borderRadius: bar / 2,
              backgroundColor: trackColors[song.tracks.indexOf(t) % trackColors.length],
              opacity: t.muted ? 0.25 : 0.75,
            }}
          />
        )),
      )}
    </>
  );
}

/** What a member's row is set in by, and the lines there tying it to its group's row. `last` stops the line at this row. */
export function FolderLines({ last, narrow }: { last: boolean; narrow: boolean }) {
  const c = useColors();
  // On a phone there's only room beside mute, solo and record for a sliver.
  const width = narrow ? 6 : 20;
  const x = narrow ? 1 : 8;
  return (
    <View pointerEvents="none" style={{ width }}>
      <View style={{ position: 'absolute', left: x, top: 0, height: last ? '42%' : '100%', borderLeftWidth: 2, borderColor: c.inkFaint }} />
      <View style={{ position: 'absolute', left: x, top: '42%', width: width - x - 1, height: 9, borderLeftWidth: 2, borderBottomWidth: 2, borderBottomLeftRadius: 7, borderColor: c.inkFaint, marginTop: -7 }} />
    </View>
  );
}

/** The arrow on a group's row that puts its tracks' rows away and brings them back. */
export function FolderToggle({ name, open, onPress }: { name: string; open: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={open ? `Hide the tracks in ${name}` : `Show the tracks in ${name}`}
      hitSlop={{ top: 14, bottom: 14, left: 10, right: 6 }}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name={open ? 'chevron.down' : 'chevron.right'} size={12} color={c.inkSoft} fallback={open ? '▾' : '▸'} />
    </Pressable>
  );
}
