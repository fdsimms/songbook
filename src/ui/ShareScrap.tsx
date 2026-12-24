import React, { useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { failureText } from '../core/failure';
import { scrapTakeName, type Scrap } from '../core/scraps';
import { useApp } from '../state/AppState';
import { shareRecording } from '../state/share';
import { shareText } from '../state/textFiles';
import { Button } from './kit';

/** Share on an open scrap: sends its recording with the share sheet, or its words when it has none. `latest` gives the scrap with what's typed in its fields saved. */
export function ShareScrap({ latest, onError, style }: { latest: () => Scrap; onError: (text: string | null) => void; style?: StyleProp<ViewStyle> }) {
  const { storage } = useApp();
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    if (!storage) return;
    const scrap = latest();
    setSharing(true);
    onError(null);
    try {
      if (scrap.audio) await shareRecording(storage.library.scrapPath(scrap.audio), scrapTakeName(scrap), storage);
      else await shareText(scrap.text, scrapTakeName(scrap));
    } catch (e) {
      onError(failureText(scrap.audio ? "Couldn't share the recording." : "Couldn't share the words.", e));
    } finally {
      setSharing(false);
    }
  };
  return <Button title="Share" icon="square.and.arrow.up" onPress={() => void share()} disabled={!storage} busy={sharing} style={style} />;
}
