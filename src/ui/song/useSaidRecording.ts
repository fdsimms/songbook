import { useEffect, useRef } from 'react';
import { isWithoutSong } from '../../core/speakerTakes';
import type { Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { announce } from '../announce';

/**
 * Says "Saved Take 3" once a recording that just stopped is in the song. The take is put there a moment after the engine
 * stops, so it waits for one that wasn't there when the recording started. A recording's start isn't said (`announce`).
 */
export function useSaidRecording(song: Song | null, mode: Transport['mode']): void {
  // The takes there were as the recording started; null while none has been made since the last one said.
  const before = useRef<Set<string> | null>(null);
  const takes = song?.takes;
  useEffect(() => {
    if (!takes) return;
    if (mode === 'recording') {
      before.current ??= new Set(takes.map((t) => t.id));
      return;
    }
    if (!before.current) return;
    const added = takes.filter((t) => !before.current!.has(t.id) && !t.made && !t.reference && !isWithoutSong(t));
    if (added.length === 0) return;
    before.current = null;
    announce(added.length === 1 ? `Saved ${added[0].name}` : `Saved ${added.length} takes`);
  }, [mode, takes]);
}
