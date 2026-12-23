import React, { useState } from 'react';
import { failureText } from '../core/failure';
import { scrapTakeName, type Scrap } from '../core/scraps';
import { useApp } from '../state/AppState';
import { shareRecording } from '../state/share';
import { IconButton } from './kit';
import { useColors } from './theme';

/** Sends a scrap's recording with the share sheet, under its Play (src/ui/screens/Scraps.tsx): it used to have to be put in a song first. */
export function ShareScrap({ scrap, onError }: { scrap: Scrap; onError: (text: string | null) => void }) {
  const c = useColors();
  const { storage } = useApp();
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    if (!storage || !scrap.audio) return;
    setSharing(true);
    onError(null);
    try {
      await shareRecording(storage.library.scrapPath(scrap.audio), scrapTakeName(scrap), storage);
    } catch (e) {
      onError(failureText("Couldn't share the recording.", e));
    } finally {
      setSharing(false);
    }
  };
  return <IconButton icon="square.and.arrow.up" label="Share the recording" onPress={() => void share()} disabled={!storage || sharing} color={c.accent} background={c.accentSoft} diameter={36} fallback="⇪" />;
}
