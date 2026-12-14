import React, { useState } from 'react';
import type { Song } from '../../core/types';
import { formatTime, songLength } from '../../core/timeline';
import type { Transport } from '../../state/useTransport';
import { Slider } from '../kit';

/**
 * The transport bar's scrubber: where the playhead is along the song, and a drag or a tap moves it. While
 * the song plays it jumps there and goes on playing; while stopped it moves where playback will start.
 * Not offered while recording, over a looping section or during the count-in, where moving the playhead
 * would cut the take or the loop short.
 */
export function Scrubber({ song, transport }: { song: Song; transport: Transport }) {
  const length = songLength(song);
  // Where the finger is while it's down. The song is only moved when it's let go, so dragging doesn't
  // restart playback at every point it passes.
  const [dragging, setDragging] = useState<number | null>(null);
  const disabled = transport.mode === 'recording' || !!transport.looping || transport.countingIn || length <= 0;
  const shown = Math.min(length, Math.max(0, dragging ?? transport.position));
  return (
    <Slider
      value={shown}
      min={0}
      max={Math.max(length, 1)}
      label={`Position in the song, ${formatTime(shown)} of ${formatTime(length)}`}
      disabled={disabled}
      onChange={setDragging}
      onDone={(t) => {
        setDragging(null);
        if (transport.mode === 'playing') void transport.playSong(t);
        else transport.setPosition(t);
      }}
    />
  );
}
