import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { useApp } from '../../state/AppState';
import { fileUrlOf } from '../../core/library';
import { Icon } from '../kit';
import { useColors } from '../theme';

/**
 * An album's cover art as a square, or a stack icon on a plain square when it has none or the picture
 * can't be read. A cover iCloud hasn't downloaded to this device yet is fetched first.
 */
export function CoverArt({ file, side }: { file: string | null; side: number }) {
  const c = useColors();
  const { storage } = useApp();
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
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
      <Icon name="square.stack" color={c.inkFaint} size={Math.round(side * 0.4)} fallback="▣" />
    </View>
  );
}
