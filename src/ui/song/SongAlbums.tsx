import { useIsFocused, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { albumsWith } from '../../core/album';
import { useApp } from '../../state/AppState';
import { useAlbums } from '../../state/useAlbums';
import { Icon } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * "Track 1 on Kitchen Tapes" for each album the song is on, at the top of the Lyrics tab; each opens its
 * album. Not while the song plays or records (`disabled`): the album's own player would take the engine.
 */
export function SongAlbums({ songId, disabled }: { songId: string; disabled: boolean }) {
  const c = useColors();
  const router = useRouter();
  const { songs } = useApp();
  const { albums, reload } = useAlbums();
  const focused = useIsFocused();

  // Coming back from an album shows a change to its tracks.
  useEffect(() => {
    if (focused) void reload();
  }, [focused, reload]);

  const on = albums ? albumsWith(albums, songId, songs) : [];
  if (on.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {on.map(({ album, track }) => (
        <Pressable
          key={album.id}
          accessibilityRole="button"
          accessibilityLabel={`Track ${track} on ${album.name}. Opens the album.`}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() => router.push({ pathname: '/album/[id]', params: { id: album.id } })}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.xs + 2,
            minHeight: 32,
            paddingHorizontal: space.md,
            borderRadius: radius.pill,
            backgroundColor: c.accentSoft,
            opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
          })}
        >
          <Icon name="square.stack" color={c.accent} size={14} fallback="▣" />
          <Text numberOfLines={1} style={{ flexShrink: 1, color: c.accent, fontSize: size.small, fontWeight: weight.semibold }}>
            Track {track} on {album.name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
