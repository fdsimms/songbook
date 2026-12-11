import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { coverFile, editAlbum } from '../../core/album';
import { failureText } from '../../core/failure';
import type { Album } from '../../core/types';
import { useApp } from '../../state/AppState';
import { Button } from '../kit';
import { size, space, useColors } from '../theme';
import { CoverArt } from './CoverArt';

/**
 * The album's cover art, with buttons to choose a picture from Photos, change it or remove it. The
 * picture is moved into the albums folder under a new name each time; the one it replaces is deleted
 * once the album, as saved, no longer names it (another device may have chosen it meanwhile).
 */
export function CoverEditor({ album, change, flush }: { album: Album; change(fn: (a: Album) => Album): void; flush(): Promise<void> }) {
  const c = useColors();
  const { storage } = useApp();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function retire(old: string | null) {
    if (!storage || !old) return;
    await flush();
    const saved = await storage.library.loadAlbum(album.id);
    if (saved && saved.cover !== old) await storage.library.removeCover(old);
  }

  async function choose() {
    if (!storage) return;
    setFailed(null);
    setBusy(true);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
      const asset = picked.canceled ? null : picked.assets[0];
      if (!asset) return;
      const path = decodeURI(asset.uri.replace(/^file:\/\//, ''));
      const file = coverFile(album.id, new Date(), /\.(\w+)$/.exec(path)?.[1] ?? 'jpg');
      await storage.library.importCover(file, path);
      const old = album.cover;
      change((a) => editAlbum(a, { cover: file }, new Date()));
      await retire(old);
    } catch (e) {
      setFailed(failureText("Couldn't add the cover art.", e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setFailed(null);
    const old = album.cover;
    change((a) => editAlbum(a, { cover: null }, new Date()));
    try {
      await retire(old);
    } catch {
      // The album no longer shows it; the file is left in the albums folder.
    }
  }

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
        <CoverArt file={album.cover} side={120} />
        <View style={{ flex: 1, gap: space.sm, alignItems: 'flex-start' }}>
          <Button title={album.cover ? 'Change cover art' : 'Choose cover art'} icon="photo" busy={busy} disabled={!storage} onPress={() => void choose()} />
          {album.cover ? <Button title="Remove cover art" kind="ghost" onPress={() => void remove()} /> : null}
        </View>
      </View>
      {failed ? <Text style={{ color: c.danger, fontSize: size.small }}>{failed}</Text> : null}
    </View>
  );
}
