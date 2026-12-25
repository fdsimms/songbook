import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, findNodeHandle, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';
import { FileDrop } from '../../modules/file-drop';
import type { PickedFile } from '../core/pickedAudio';
import { radius, stroke, useColors } from './theme';

/** What's done with them. A promise is waited for, with a spinner over the zone. */
export type Dropped = (files: PickedFile[], failed: string[]) => void | Promise<void>;

const watching = new Map<number, { over: (over: boolean) => void; dropped: Dropped }>();
let listening = false;

function listen() {
  if (listening || !FileDrop) return;
  listening = true;
  FileDrop.addListener('onFileOver', ({ tag, over }) => watching.get(tag)?.over(over));
  FileDrop.addListener('onFileDrop', ({ tag, files, failed }) => watching.get(tag)?.dropped(files, failed));
}

/**
 * Somewhere audio files can be dragged onto (the Mac, iPad). It's outlined while files are over it, without
 * anything moving, and has a spinner over it while they're added. With `onFiles` null it takes none, and the web preview never does.
 */
export function DropZone({ onFiles, style, children }: { onFiles: Dropped | null; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const c = useColors();
  const ref = useRef<HostInstance>(null);
  const [over, setOver] = useState(false);
  /** How many drops are still being added. */
  const [adding, setAdding] = useState(0);
  const latest = useRef(onFiles);
  latest.current = onFiles;
  const takes = !!onFiles;

  function dropped(files: PickedFile[], failed: string[]) {
    const work = latest.current?.(files, failed);
    if (!work) return;
    setAdding((n) => n + 1);
    void work.finally(() => setAdding((n) => n - 1));
  }

  useEffect(() => {
    const native = FileDrop;
    if (!native || !takes) return;
    const tag = ref.current ? findNodeHandle(ref.current) : null;
    if (tag == null) return;
    listen();
    watching.set(tag, { over: setOver, dropped });
    native.watch(tag);
    return () => {
      watching.delete(tag);
      native.unwatch(tag);
      setOver(false);
    };
  }, [takes]);

  return (
    // Not flattened away: the native side finds this view by its tag.
    <View ref={ref} collapsable={false} style={style}>
      {children}
      {adding > 0 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator accessibilityLabel="Adding what you dropped" color={c.ink} />
        </View>
      ) : null}
      {over ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderWidth: stroke.ring, borderColor: c.accent, borderRadius: radius.sm }} /> : null}
    </View>
  );
}
