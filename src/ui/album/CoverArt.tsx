import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { useApp } from '../../state/AppState';
import { albumSongs } from '../../core/album';
import { fileUrlOf } from '../../core/library';
import type { Album } from '../../core/types';
import { Icon } from '../kit';
import { GhostBlock, Skeleton } from '../Skeleton';
import { songTileColor } from '../SongTile';
import { useColors } from '../theme';

/**
 * An album's cover art as a square. With none, or one that can't be read, its first songs' colors in a grid, the
 * way a playlist with no picture is drawn, or a stack icon on a plain square while it has no songs. A cover iCloud
 * hasn't downloaded to this device yet is fetched first, gray until it's here.
 */
export function CoverArt({ album, side }: { album: Album; side: number }) {
  const c = useColors();
  const { storage, songs } = useApp();
  const file = album.cover;
  const [uri, setUri] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setUri(null);
    setBroken(false);
    if (!storage || !file) return;
    let gone = false;
    const path = storage.library.coverPath(file);
    void (async () => {
      try {
        await storage.ensureDownloaded(path);
      } catch {
        // Shown as it is; a picture that still can't be read falls back to the icon.
      }
      if (!gone) setUri(fileUrlOf(path));
    })();
    return () => {
      gone = true;
    };
  }, [storage, file]);

  // Rounded in proportion, like a song's tile (SongTile).
  const box = { width: side, height: side, borderRadius: Math.round(side * 0.16), backgroundColor: c.fill };
  if (uri && !broken) {
    return <Image source={{ uri }} onError={() => setBroken(true)} accessibilityLabel="Cover art" accessibilityIgnoresInvertColors style={box} />;
  }
  // A cover still coming from iCloud is gray, not the colors of an album with none.
  if (file && !broken) {
    return (
      <Skeleton>
        <GhostBlock style={box} />
      </Skeleton>
    );
  }
  const colors = albumSongs(album, songs)
    .slice(0, 4)
    .map(({ song }) => songTileColor(song.color));
  if (colors.length === 0) {
    return (
      <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
        <Icon name="square.stack" color={c.inkFaint} size={Math.round(side * 0.4)} fallback="▣" />
      </View>
    );
  }
  // One song fills it, two split it down the middle, three or four make a grid (the first again for the fourth with three).
  const cells = colors.length === 1 ? colors : colors.length === 2 ? colors : [colors[0], colors[1], colors[2], colors[3] ?? colors[0]];
  const half = colors.length > 2;
  return (
    <View accessibilityLabel="Cover art" style={[box, { overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap' }]}>
      {cells.map((color, i) => (
        <View key={i} style={{ width: colors.length === 1 ? '100%' : '50%', height: half ? '50%' : '100%', backgroundColor: color }} />
      ))}
    </View>
  );
}
