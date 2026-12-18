import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canGroupTracks, canJoinGroup, groupOf, groupTracks, nextGroupName } from '../../core/groups';
import { COLUMN } from '../../core/layout';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Button, Field, Icon, tap, pressedRow } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { radius, size, space, trackColors, useColors, useContentMax } from '../theme';
import { SheetModal } from '../SheetModal';

/**
 * Group tracks, on the Tracks tab: check the tracks, name the group, and they're in it in one edit
 * (`groupTracks`, src/core/groups.ts). `useGroupTracks` gives the action for the toolbar and the Add
 * menu, and the sheet to render.
 */
export function useGroupTracks({ song, change }: { song: Song; change: Change }): { offered: boolean; open: () => void; sheet: React.ReactNode } {
  const [shown, setShown] = useState(false);
  return {
    offered: canGroupTracks(song.tracks),
    open: () => setShown(true),
    // Mounted only while open, so every opening starts with nothing checked and no name.
    sheet: shown ? <GroupSheet song={song} change={change} onClose={() => setShown(false)} /> : null,
  };
}

function GroupSheet({ song, change, onClose }: { song: Song; change: Change; onClose: () => void }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const choices = song.tracks.filter(canJoinGroup);
  // Against the tracks there are now, so one deleted on another device meanwhile isn't counted.
  const ids = choices.filter((t) => picked.has(t.id)).map((t) => t.id);
  const toggle = (id: string) => {
    tap();
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  const group = () => {
    change((s) => groupTracks(s, ids, name, new Date()), { now: true });
    onClose();
  };
  return (
    <SheetModal visible onClose={onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>Group tracks</BigTitle>
          </View>
          <HeaderButton icon="xmark" label="Cancel" onPress={onClose} fallback="×" />
        </View>
        <Body soft>The tracks in a group play through its volume and effects, as one sound.</Body>
        <Field label="Name" optional value={name} onChangeText={setName} placeholder={`e.g. ${nextGroupName(song.tracks)}`} />
        <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>
          {choices.map((t, i) => {
            const on = picked.has(t.id);
            const own = groupOf(song.tracks, t);
            return (
              <Pressable
                key={t.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={t.name}
                onPress={() => toggle(t.id)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, padding: space.md, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border, backgroundColor: pressedRow(c, pressed) })}
              >
                <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkFaint} size={22} fallback={on ? '☑' : '☐'} />
                <View style={{ width: 10, height: 10, borderRadius: radius.xxs, backgroundColor: trackColors[song.tracks.indexOf(t) % trackColors.length] }} />
                <View style={{ flex: 1, gap: space.xxs }}>
                  <Text style={{ color: c.ink, fontSize: size.body }}>{t.name}</Text>
                  {own ? <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{on ? `Moves out of ${own.name}` : `In ${own.name}`}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <Button title={ids.length < 2 ? 'Pick at least 2 tracks' : `Group ${ids.length} tracks`} icon="square.stack.3d.up" kind="primary" disabled={ids.length < 2} onPress={group} />
      </ScrollView>
    </SheetModal>
  );
}
